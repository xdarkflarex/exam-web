/**
 * CHỐNG BOT Ở ĐĂNG KÝ / ĐĂNG NHẬP — Cloudflare Turnstile qua CAPTCHA của Supabase Auth.
 *
 * Supabase là nơi kiểm token: Dashboard → Authentication → Attack Protection →
 * bật CAPTCHA, chọn Turnstile, dán secret key. Từ lúc bật, mọi `signUp` và
 * `signInWithPassword` thiếu `options.captchaToken` hợp lệ đều bị từ chối. Đăng
 * nhập Google, `updateUser` và API admin (service role) không bị ảnh hưởng.
 *
 * App chỉ lấy token ở trình duyệt (`TurnstileWidget`) rồi gửi kèm. Chưa đặt
 * `NEXT_PUBLIC_TURNSTILE_SITE_KEY` thì không có ô kiểm tra và không có token —
 * đúng cho máy dev và cho lúc Supabase chưa bật CAPTCHA.
 *
 * THỨ TỰ BẬT (RUNBOOK mục 3bis): deploy code → đặt site key và deploy lại →
 * thấy ô kiểm tra ở /login → mới bật CAPTCHA ở Supabase. Bật Supabase trước là
 * khoá cửa mọi người đăng nhập bằng mật khẩu.
 *
 * Token dùng MỘT lần và hết hạn sau 300 giây: sau mỗi lần gửi, đúng hay sai,
 * phải lấy token mới.
 */

/** Độ dài tối đa của token theo tài liệu Cloudflare. */
export const CAPTCHA_TOKEN_MAX_LENGTH = 2048

export const CAPTCHA_ERROR_MESSAGE =
  'Bước kiểm tra chống bot chưa đạt hoặc đã hết hạn. Đợi ô kiểm tra báo thành công rồi bấm lại.'

/** Site key công khai; chuỗi rỗng hoặc chỉ khoảng trắng nghĩa là tắt. */
export function turnstileSiteKey(raw: string | null | undefined): string | null {
  const key = raw?.trim()
  return key ? key : null
}

/**
 * Token nhận từ body của một request (route đăng ký). Thứ không phải chuỗi, chuỗi
 * rỗng hay dài quá trần đều coi như không có token: Supabase sẽ tự từ chối nếu
 * đang bật CAPTCHA, và không có lý do chuyển tiếp rác.
 */
export function readCaptchaToken(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const token = value.trim()
  if (!token || token.length > CAPTCHA_TOKEN_MAX_LENGTH) return null
  return token
}

/**
 * Gắn `captchaToken` vào `options` của supabase-js khi có token; không có thì
 * để nguyên, không gửi chuỗi rỗng.
 */
export function withCaptchaToken<T extends object>(
  options: T,
  token: string | null | undefined
): T & { captchaToken?: string } {
  const value = readCaptchaToken(token)
  return value ? { ...options, captchaToken: value } : options
}

/**
 * Supabase Auth từ chối vì CAPTCHA: mã `captcha_failed`, hoặc thông điệp có chữ
 * "captcha" (bản GoTrue cũ chỉ có thông điệp, ví dụ "captcha protection: request
 * disallowed (timeout-or-duplicate)").
 */
export function isCaptchaError(
  error: { message?: string | null; code?: string | null } | null | undefined
): boolean {
  if (!error) return false
  if (error.code === 'captcha_failed') return true
  return /captcha/i.test(error.message ?? '')
}
