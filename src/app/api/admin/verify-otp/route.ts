import type { NextRequest } from 'next/server'
import {
  ADMIN_2FA_COOKIE,
  ADMIN_2FA_TTL_MS,
  otpMatches,
  parseSealedOtp,
  readOtp,
  signTwoFactor,
  spendAttempt,
} from '@/lib/auth/admin-2fa'
import { json, requireAdmin } from '@/lib/questions/audit-server'

/**
 * POST /api/admin/verify-otp — nhập mã bước hai. Body `{ otp: string }`.
 *
 * THỨ TỰ LÀ PHẦN QUAN TRỌNG: trừ một lượt TRƯỚC, so mã SAU. Trừ bằng
 * compare-and-swap trên chính cột `otp_code`: bắn trăm yêu cầu cùng lúc thì mỗi
 * lượt chỉ một yêu cầu được trừ và được so, số còn lại về 409 mà không biết mã
 * mình gửi đúng hay sai.
 */
export async function POST(request: NextRequest) {
  const guard = await requireAdmin()
  if (!guard.ok) return guard.response
  const { userId, sessionId, admin } = guard.ctx

  const secret = process.env.SUPABASE_SERVICE_KEY
  if (!secret || !sessionId) {
    return json({ error: 'Hệ thống chưa sẵn sàng để xác thực.', code: 'SERVER_CONFIG_ERROR' }, 503)
  }

  const body: unknown = await request.json().catch(() => null)
  const code = readOtp((body as { otp?: unknown } | null)?.otp)
  if (!code) return json({ error: 'Mã gồm đúng 6 chữ số.', code: 'OTP_FORMAT' }, 400)

  const { data: record, error: readError } = await admin
    .from('admin_otp_codes')
    .select('id, otp_code, expires_at')
    .eq('user_id', userId)
    .eq('is_used', false)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (readError) {
    console.error('Đọc mã OTP admin lỗi', readError)
    return json({ error: 'Chưa kiểm tra được mã. Thử lại.', code: 'OTP_READ_FAILED' }, 500)
  }

  const sealed = record && parseSealedOtp(record.otp_code)
  if (!record || !sealed || Date.parse(record.expires_at) <= Date.now()) {
    return json({ error: 'Mã đã hết hạn. Bấm "Gửi lại mã" để nhận mã mới.', code: 'OTP_EXPIRED' }, 400)
  }
  if (sealed.attemptsLeft < 1) {
    return json({ error: 'Đã nhập sai quá nhiều lần. Bấm "Gửi lại mã" để nhận mã mới.', code: 'OTP_LOCKED' }, 429)
  }

  const spent = spendAttempt(sealed)
  const { data: claimed, error: claimError } = await admin
    .from('admin_otp_codes')
    .update({ otp_code: spent })
    .eq('id', record.id)
    .eq('otp_code', record.otp_code)
    .eq('is_used', false)
    .select('id')
  if (claimError) {
    console.error('Trừ lượt nhập OTP admin lỗi', claimError)
    return json({ error: 'Chưa kiểm tra được mã. Thử lại.', code: 'OTP_WRITE_FAILED' }, 500)
  }
  if (claimed.length === 0) {
    return json({ error: 'Đang có một lần kiểm tra khác. Thử lại.', code: 'OTP_BUSY' }, 409)
  }

  if (!(await otpMatches(secret, code, sealed, { userId, expiresAt: record.expires_at }))) {
    const attemptsLeft = sealed.attemptsLeft - 1
    return attemptsLeft > 0
      ? json({ error: `Mã chưa đúng. Còn ${attemptsLeft} lần thử.`, code: 'OTP_WRONG', attemptsLeft }, 400)
      : json({ error: 'Đã nhập sai quá nhiều lần. Bấm "Gửi lại mã" để nhận mã mới.', code: 'OTP_LOCKED' }, 429)
  }

  // Dùng một lần: chỉ yêu cầu nào thực sự đổi được cờ mới nhận cookie.
  const { data: used, error: useError } = await admin
    .from('admin_otp_codes')
    .update({ is_used: true })
    .eq('id', record.id)
    .eq('is_used', false)
    .select('id')
  if (useError || used.length === 0) {
    if (useError) console.error('Đánh dấu OTP admin đã dùng lỗi', useError)
    return json({ error: 'Chưa xác thực được. Thử lại.', code: 'OTP_WRITE_FAILED' }, 500)
  }

  const now = Date.now()
  const response = json({ success: true })
  response.cookies.set({
    name: ADMIN_2FA_COOKIE,
    value: await signTwoFactor(secret, { userId, sessionId }, now),
    path: '/',
    expires: new Date(now + ADMIN_2FA_TTL_MS),
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
  })
  return response
}
