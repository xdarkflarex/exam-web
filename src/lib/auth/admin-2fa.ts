/**
 * XÁC THỰC HAI BƯỚC CỦA ADMIN: mã OTP qua email và cookie "đã qua bước hai".
 *
 * Bản trước lưu mã ở dạng đọc được, sinh bằng `Math.random`, thử sai bao nhiêu
 * lần cũng được, và cookie sau khi xác thực chỉ là chữ `true`: ai gõ được
 * `admin_2fa_verified=true` vào trình duyệt là qua. Bản này:
 *
 *   - Mã sinh bằng CSPRNG. Database chỉ giữ HMAC của mã, buộc vào đúng người và
 *     đúng giờ hết hạn: đọc được bảng cũng không ra mã, dời hạn thì mã hỏng.
 *   - Mỗi mã thử tối đa `OTP_MAX_ATTEMPTS` lần. Lượt thử bị TRỪ TRƯỚC khi so, nên
 *     bắn hàng loạt yêu cầu cùng lúc cũng không được thêm lượt nào.
 *   - Cookie là chữ ký trên (người, phiên Supabase, giờ hết hạn). Tự gõ, chép sang
 *     tài khoản khác, hay để lại sau khi đăng xuất đều không dùng được.
 *
 * GIỚI HẠN PHẢI BIẾT. Bước này chặn ở GIAO DIỆN quản trị (middleware). Nó không
 * chặn người đã có mật khẩu admin gọi thẳng Supabase bằng phiên của mình: RLS chỉ
 * nhìn vai trò. Muốn chặn cả ở đó phải dùng MFA của Supabase (AAL2) trong policy.
 *
 * Module này được middleware import, nên giữ THUẦN: chỉ Web Crypto, không
 * `node:crypto`, không import gì. Khoá suy ra từ `SUPABASE_SERVICE_KEY` với nhãn
 * riêng; thiếu khoá thì mọi phép kiểm đều trả "chưa xác thực".
 */

export const ADMIN_2FA_COOKIE = 'admin_2fa_verified'
/** Bằng trần 6 giờ của phiên admin. */
export const ADMIN_2FA_TTL_MS = 6 * 60 * 60 * 1000

export const OTP_LENGTH = 6
export const OTP_TTL_MS = 5 * 60 * 1000
export const OTP_MAX_ATTEMPTS = 5
/** Hai lần gửi email cách nhau ít nhất chừng này. */
export const OTP_RESEND_MS = 60 * 1000
/** Trần số mã mỗi giờ: 10 mã x 5 lượt = 50 lần đoán trên một triệu khả năng. */
export const OTP_MAX_PER_HOUR = 10

const encoder = new TextEncoder()

function base64url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function hmac(key: Uint8Array<ArrayBuffer>, message: string): Promise<Uint8Array<ArrayBuffer>> {
  const imported = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', imported, encoder.encode(message)))
}

/** Khoá riêng cho từng việc, để chữ ký của việc này không dùng được cho việc kia. */
async function mac(secret: string, purpose: 'cookie' | 'otp', message: string): Promise<string> {
  const key = await hmac(encoder.encode(secret), `exam-web/admin-2fa/v1/${purpose}`)
  return base64url(await hmac(key, message))
}

/** So hết chiều dài dù đã thấy khác, để thời gian trả lời không lộ đoán trúng tới đâu. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let difference = 0
  for (let index = 0; index < a.length; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index)
  return difference === 0
}

// ---------------------------------------------------------------- Mã OTP

/** Sáu chữ số, phân bố đều: bỏ các giá trị rơi vào phần dư lẻ của 2^32. */
export function generateOtp(): string {
  const space = 10 ** OTP_LENGTH
  const limit = Math.floor(2 ** 32 / space) * space
  const buffer = new Uint32Array(1)
  do crypto.getRandomValues(buffer)
  while (buffer[0] >= limit)
  return String(buffer[0] % space).padStart(OTP_LENGTH, '0')
}

/** Bỏ khoảng trắng người dùng dán kèm ("123 456"); sai dạng thì `null`. */
export function readOtp(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 32) return null
  const digits = value.replace(/\s/g, '')
  return /^\d{6}$/.test(digits) ? digits : null
}

interface OtpBinding {
  userId: string
  /** Mốc hết hạn ĐÃ lưu trong bảng (ISO). */
  expiresAt: string
}

function otpHash(secret: string, code: string, { userId, expiresAt }: OtpBinding): Promise<string> {
  // Postgres trả `+00:00`, JavaScript viết `Z`: so theo giây, không so theo chuỗi.
  return mac(secret, 'otp', `${userId}|${Math.floor(Date.parse(expiresAt) / 1000)}|${code}`)
}

/** Nội dung cột `otp_code`: `v1:<số lượt còn>:<hmac>`. */
export async function sealOtp(secret: string, code: string, binding: OtpBinding): Promise<string> {
  return `v1:${OTP_MAX_ATTEMPTS}:${await otpHash(secret, code, binding)}`
}

export interface SealedOtp {
  attemptsLeft: number
  hash: string
}

/** Mã lưu kiểu cũ (sáu chữ số trần) không khớp dạng này nên không dùng được nữa. */
export function parseSealedOtp(stored: string): SealedOtp | null {
  const match = /^v1:([0-5]):([A-Za-z0-9_-]{43})$/.exec(stored)
  return match ? { attemptsLeft: Number(match[1]), hash: match[2] } : null
}

/** Giá trị mới của cột sau khi trừ một lượt. */
export function spendAttempt({ attemptsLeft, hash }: SealedOtp): string {
  return `v1:${attemptsLeft - 1}:${hash}`
}

export async function otpMatches(
  secret: string,
  code: string,
  sealed: SealedOtp,
  binding: OtpBinding
): Promise<boolean> {
  return sameText(sealed.hash, await otpHash(secret, code, binding))
}

// ------------------------------------------------- Cookie "đã qua bước hai"

interface TwoFactorSubject {
  userId: string
  /** `session_id` trong access token: đổi sau mỗi lần đăng nhập. */
  sessionId: string | null
}

export async function signTwoFactor(
  secret: string,
  { userId, sessionId }: { userId: string; sessionId: string },
  now: number
): Promise<string> {
  const expires = now + ADMIN_2FA_TTL_MS
  return `v1.${expires}.${await mac(secret, 'cookie', `${userId}|${sessionId}|${expires}`)}`
}

/** Mọi điều không chắc (thiếu khoá, thiếu phiên, sai dạng) đều là `false`. */
export async function isTwoFactorValid(
  secret: string | undefined,
  value: string | undefined,
  { userId, sessionId }: TwoFactorSubject,
  now: number
): Promise<boolean> {
  if (!secret || !value || !sessionId) return false
  const match = /^v1\.(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(value)
  if (!match) return false
  const expires = Number(match[1])
  if (expires <= now) return false
  return sameText(match[2], await mac(secret, 'cookie', `${userId}|${sessionId}|${expires}`))
}

/**
 * `session_id` của access token. Hàm này KHÔNG kiểm chữ ký token: chỉ gọi sau khi
 * `auth.getUser()` đã hỏi Supabase và token được nhận.
 */
export function sessionIdFromAccessToken(token: string | null | undefined): string | null {
  const payload = token?.split('.')[1]
  if (!payload) return null
  try {
    const claims: unknown = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    const id = (claims as { session_id?: unknown } | null)?.session_id
    return typeof id === 'string' && id ? id : null
  } catch {
    return null
  }
}

// --------------------------------------------------------------- Hiển thị

/** `minhthu@gmail.com` thành `mi•••@gmail.com`: đủ để nhận ra hộp thư của mình. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@')
  if (at < 1) return 'email của bạn'
  return `${email.slice(0, Math.min(2, at - 1) || 1)}•••${email.slice(at)}`
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
}
