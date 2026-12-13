/**
 * KIỂM TOKEN TURNSTILE Ở SERVER CỦA APP — cho những form KHÔNG đi qua Supabase
 * Auth, hiện là form "Đăng ký học" (`POST /api/enrollments`).
 *
 * Đăng ký / đăng nhập tài khoản thì Supabase Auth kiểm token (`captcha.ts`), app
 * không cần secret. Nhưng form đăng ký học ghi thẳng vào
 * `enrollment_registrations` bằng service key, Supabase không thấy token nào cả:
 * trước 2026-12-14 bot gửi bao nhiêu đơn rác cũng được, và mỗi đơn hiện trong
 * hàng chờ duyệt-tạo-tài-khoản của thầy.
 *
 * BẬT bằng `TURNSTILE_SECRET_KEY` (server-only, CÙNG secret đã dán vào Supabase).
 * Chưa đặt thì không kiểm — đúng cho máy dev và cho lúc chưa bật Turnstile, như
 * mọi phần khác của Turnstile trong app. Đặt rồi thì đóng khi lỗi: Cloudflare
 * không trả lời được nghĩa là KHÔNG nhận đơn.
 *
 * Phải đặt secret CÙNG LÚC với `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (RUNBOOK 3bis):
 * có secret mà không có site key thì form không có ô kiểm tra, không có token,
 * và mọi đơn bị từ chối.
 *
 * Module thuần (nhận `fetch` qua tham số) để test không cần mạng.
 */

export const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

/** Secret từ môi trường; rỗng hoặc chỉ khoảng trắng nghĩa là tắt. */
export function turnstileSecret(env: Record<string, string | undefined>): string | null {
  const value = env.TURNSTILE_SECRET_KEY?.trim()
  return value ? value : null
}

export type TurnstileVerdict =
  | { ok: true }
  | { ok: false; reason: 'missing_token' | 'rejected' | 'unreachable' }

type FetchLike = (url: string, init: { method: string; body: URLSearchParams; signal?: AbortSignal }) => Promise<{
  ok: boolean
  json: () => Promise<unknown>
}>

/**
 * Hỏi Cloudflare token có hợp lệ không. Token dùng MỘT lần: gọi hàm này rồi thì
 * không gửi tiếp token đó cho Supabase được nữa.
 *
 * `expectedAction` khớp với `action` của `TurnstileWidget`: token lấy ở form
 * khác (ví dụ trang đăng nhập) không dùng được ở đây.
 */
export async function verifyTurnstileToken(params: {
  token: string | null
  secret: string
  remoteIp?: string | null
  expectedAction?: string
  fetchImpl?: FetchLike
  timeoutMs?: number
}): Promise<TurnstileVerdict> {
  if (!params.token) return { ok: false, reason: 'missing_token' }

  const body = new URLSearchParams()
  body.set('secret', params.secret)
  body.set('response', params.token)
  if (params.remoteIp && params.remoteIp !== 'unknown') body.set('remoteip', params.remoteIp)

  const doFetch = params.fetchImpl ?? (fetch as unknown as FetchLike)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 8000)
  try {
    const response = await doFetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      body,
      signal: controller.signal,
    })
    if (!response.ok) return { ok: false, reason: 'unreachable' }
    const data = (await response.json()) as { success?: unknown; action?: unknown } | null
    if (!data || data.success !== true) return { ok: false, reason: 'rejected' }
    if (params.expectedAction && data.action !== params.expectedAction) {
      return { ok: false, reason: 'rejected' }
    }
    return { ok: true }
  } catch {
    return { ok: false, reason: 'unreachable' }
  } finally {
    clearTimeout(timer)
  }
}
