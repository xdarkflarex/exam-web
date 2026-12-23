import type { NextRequest } from 'next/server'
import {
  OTP_MAX_PER_HOUR,
  OTP_RESEND_MS,
  OTP_TTL_MS,
  generateOtp,
  maskEmail,
  parseSealedOtp,
  sealOtp,
} from '@/lib/auth/admin-2fa'
import { sendOtpEmail } from '@/lib/auth/otp-email'
import { json, requireAdmin } from '@/lib/questions/audit-server'

/**
 * POST /api/admin/send-otp — gửi mã bước hai tới email của admin đang đăng nhập.
 *
 * Body `{ resend?: boolean }`. Trang gọi không có `resend` lúc mở: mã cũ còn dùng
 * được thì trả lại thời hạn, KHÔNG gửi thêm email, nên tải lại trang không làm mã
 * vừa nhận hỏng. Bấm "Gửi lại mã" mới gửi `resend: true`.
 *
 * Giới hạn đọc từ bảng `admin_otp_codes`, không đếm trong bộ nhớ: trên Vercel mỗi
 * request có thể rơi vào một máy khác.
 */
export async function POST(request: NextRequest) {
  const guard = await requireAdmin()
  if (!guard.ok) return guard.response
  const { userId, email, admin } = guard.ctx

  const secret = process.env.SUPABASE_SERVICE_KEY
  if (!secret || !email) {
    return json({ error: 'Hệ thống chưa sẵn sàng để gửi mã.', code: 'SERVER_CONFIG_ERROR' }, 503)
  }

  const body: unknown = await request.json().catch(() => null)
  const resend = (body as { resend?: unknown } | null)?.resend === true
  const now = Date.now()

  const { data: recent, error: readError } = await admin
    .from('admin_otp_codes')
    .select('otp_code, expires_at, is_used, created_at')
    .eq('user_id', userId)
    .gte('created_at', new Date(now - 60 * 60 * 1000).toISOString())
    .order('created_at', { ascending: false })
    .limit(OTP_MAX_PER_HOUR)
  if (readError) {
    console.error('Đọc mã OTP admin lỗi', readError)
    return json({ error: 'Chưa gửi được mã. Thử lại sau ít phút.', code: 'OTP_READ_FAILED' }, 500)
  }

  const latest = recent[0]
  const seconds = (ms: number) => Math.max(0, Math.ceil(ms / 1000))
  const resendIn = latest ? seconds(Date.parse(latest.created_at) + OTP_RESEND_MS - now) : 0
  const usable =
    latest &&
    !latest.is_used &&
    Date.parse(latest.expires_at) > now &&
    (parseSealedOtp(latest.otp_code)?.attemptsLeft ?? 0) > 0

  if (usable && (!resend || resendIn > 0)) {
    return json({
      status: 'already_sent',
      to: maskEmail(email),
      expiresIn: seconds(Date.parse(latest.expires_at) - now),
      resendIn,
    })
  }
  if (resendIn > 0) {
    return json(
      { error: `Đợi ${resendIn} giây nữa rồi gửi mã mới.`, code: 'OTP_COOLDOWN', to: maskEmail(email), resendIn },
      429
    )
  }
  if (recent.length >= OTP_MAX_PER_HOUR) {
    const oldest = recent[recent.length - 1]
    const wait = seconds(Date.parse(oldest.created_at) + 60 * 60 * 1000 - now)
    return json(
      {
        error: `Đã gửi quá nhiều mã trong một giờ. Thử lại sau ${Math.ceil(wait / 60)} phút.`,
        code: 'OTP_HOURLY_LIMIT',
        to: maskEmail(email),
        resendIn: wait,
      },
      429
    )
  }

  // Mỗi lúc chỉ một mã sống. Không vô hiệu được mã cũ thì không phát mã mới.
  const { error: retireError } = await admin
    .from('admin_otp_codes')
    .update({ is_used: true })
    .eq('user_id', userId)
    .eq('is_used', false)

  const code = generateOtp()
  const expiresAt = new Date(now + OTP_TTL_MS).toISOString()
  const { data: created, error: insertError } = retireError
    ? { data: null, error: retireError }
    : await admin
        .from('admin_otp_codes')
        .insert({
          user_id: userId,
          otp_code: await sealOtp(secret, code, { userId, expiresAt }),
          expires_at: expiresAt,
          is_used: false,
        })
        .select('id')
        .single()
  if (insertError || !created) {
    console.error('Ghi mã OTP admin lỗi', insertError)
    return json({ error: 'Chưa gửi được mã. Thử lại sau ít phút.', code: 'OTP_WRITE_FAILED' }, 500)
  }

  const { data: profile } = await admin.from('profiles').select('full_name').eq('id', userId).maybeSingle()
  const sent = await sendOtpEmail({ to: email, code, name: profile?.full_name || 'Thầy/Cô' })
  if (!sent.ok) {
    console.error('Gửi email OTP lỗi', sent.reason)
    // Mã không tới tay ai: bỏ đi, để lần bấm sau không bị trả lời "đã gửi".
    await admin.from('admin_otp_codes').delete().eq('id', created.id)
    return json(
      { error: 'Không gửi được email chứa mã. Thử lại, hoặc kiểm tra cấu hình gửi email.', code: 'OTP_EMAIL_FAILED' },
      502
    )
  }

  return json({
    status: 'sent',
    to: maskEmail(email),
    expiresIn: seconds(OTP_TTL_MS),
    resendIn: seconds(OTP_RESEND_MS),
  })
}
