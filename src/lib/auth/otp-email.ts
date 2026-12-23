/**
 * Email mang mã bước hai của admin, gửi qua Resend.
 *
 * Chưa cấu hình `RESEND_API_KEY` thì máy dev in mã ra terminal, còn production
 * báo lỗi: không bao giờ ghi mã vào log của bản đang chạy thật.
 */

import { escapeHtml } from './admin-2fa'

interface OtpEmail {
  to: string
  code: string
  name: string
}

export async function sendOtpEmail({ to, code, name }: OtpEmail): Promise<{ ok: true } | { ok: false; reason: string }> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    if (process.env.NODE_ENV !== 'development') return { ok: false, reason: 'Chưa đặt RESEND_API_KEY' }
    console.log(`[DEV] Mã bước hai của admin: ${code}`)
    return { ok: true }
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || 'ExamHub <noreply@examhub.com>',
        to: [to],
        subject: 'Mã đăng nhập khu quản trị Minh Math',
        html: otpEmailHtml(code, name),
      }),
      signal: AbortSignal.timeout(15_000),
    })
    return response.ok ? { ok: true } : { ok: false, reason: `Resend trả HTTP ${response.status}` }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'Không gọi được Resend' }
  }
}

function otpEmailHtml(code: string, name: string): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Mã xác thực OTP</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f1f5f9;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
    <tr>
      <td>
        <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #e2e8f0; border-radius: 16px; overflow: hidden;">
          <!-- Header -->
          <tr>
            <td style="background-color: #0d9488; padding: 32px; text-align: center;">
              <h1 style="margin: 0; color: white; font-size: 24px; font-weight: bold;">Minh Math</h1>
              <p style="margin: 8px 0 0 0; color: #99f6e4; font-size: 14px;">Đăng nhập khu quản trị</p>
            </td>
          </tr>
          
          <!-- Content -->
          <tr>
            <td style="padding: 40px 32px;">
              <p style="margin: 0 0 16px 0; color: #334155; font-size: 16px;">
                Xin chào <strong>${escapeHtml(name)}</strong>,
              </p>
              <p style="margin: 0 0 24px 0; color: #64748b; font-size: 14px; line-height: 1.6;">
                Bạn đang đăng nhập vào khu quản trị Minh Math. Vui lòng sử dụng mã bên dưới:
              </p>
              
              <!-- OTP Box -->
              <div style="background-color: #f1f5f9; border: 2px dashed #cbd5e1; border-radius: 12px; padding: 24px; text-align: center; margin: 24px 0;">
                <p style="margin: 0 0 8px 0; color: #64748b; font-size: 12px; text-transform: uppercase; letter-spacing: 1px;">Mã xác thực</p>
                <p style="margin: 0; color: #0f172a; font-size: 36px; font-weight: bold; letter-spacing: 8px;">${code}</p>
              </div>
              
              <p style="margin: 24px 0 0 0; color: #b91c1c; font-size: 13px; text-align: center;">
                Mã hết hạn sau <strong>5 phút</strong>
              </p>
              
              <hr style="border: none; border-top: 1px solid #cbd5e1; margin: 32px 0;">
              
              <p style="margin: 0; color: #64748b; font-size: 12px; text-align: center; line-height: 1.6;">
                Không phải bạn đăng nhập? Có người đang biết mật khẩu của bạn: hãy đổi mật khẩu ngay.<br>
                Không đưa mã này cho bất kỳ ai.
              </p>
            </td>
          </tr>
          
          <!-- Footer -->
          <tr>
            <td style="background-color: #cbd5e1; padding: 20px 32px; text-align: center;">
              <p style="margin: 0; color: #64748b; font-size: 12px;">
                © ${new Date().getFullYear()} Minh Math
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim()
}
