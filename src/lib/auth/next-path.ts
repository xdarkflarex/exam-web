/**
 * ĐƯỜNG QUAY LẠI SAU ĐĂNG NHẬP — tham số `?next=`.
 *
 * Thầy phát link một đề (`/exam/prepare/<id>`) cho học sinh. Em chưa đăng nhập
 * thì middleware đưa sang `/login?next=/exam/prepare/<id>`; đăng nhập, đăng ký,
 * đăng nhập Google, hoàn thiện hồ sơ hay đổi mật khẩu bắt buộc xong đều phải
 * quay lại đúng đề đó. Trước đây mọi ngả đều đổ về `/student`, nên link phát đề
 * chỉ dẫn được tới dashboard và học sinh phải tự đi tìm đề.
 *
 * GIÁ TRỊ NÀY ĐẾN TỪ URL, TỨC LÀ TỪ BẤT KỲ AI. Không kiểm thì nó là lỗ chuyển
 * hướng mở: một link `…/login?next=https://trang-gia.vn` mang đúng tên miền của
 * thầy, học sinh đăng nhập xong bị đưa sang trang giả. Vì vậy MỌI chỗ đọc `next`
 * phải đi qua `sanitizeNextPath`, kể cả chỗ chỉ dùng để dựng link:
 *   - chỉ nhận đường dẫn nội bộ bắt đầu bằng đúng một `/`;
 *   - chặn `//host` (protocol-relative) và mọi dấu `\` (trình duyệt đổi `/\host`
 *     thành `//host`);
 *   - chặn ký tự điều khiển: trình phân tích URL lặng lẽ XOÁ tab và xuống dòng,
 *     nên `/\t/host` qua được phép kiểm chuỗi rồi mới biến thành `//host`;
 *   - cuối cùng phân tích bằng `URL` và đòi origin không đổi — lưới an toàn cho
 *     biến thể chưa ai nghĩ tới. Giá trị trả về là bản ĐÃ chuẩn hoá (`/a/../b`
 *     thành `/b`), để phép chặn trang đăng nhập bên dưới không bị lách bằng `..`.
 *
 * Các trang đăng nhập, đăng ký, callback, API, đổi mật khẩu, hoàn thiện hồ sơ và
 * OTP bị loại khỏi đích: quay về chúng sau khi đăng nhập chỉ tạo vòng lặp.
 *
 * Module này được middleware (Edge runtime) import, nên phải giữ THUẦN: không
 * đụng `window`, `document`, `next/headers` hay API riêng của Node.
 */

import { getDefaultRedirectPath, isStudent, type UserRole } from './roles.ts'

export const NEXT_PARAM = 'next'

/**
 * Cookie mang `next` qua vòng đăng nhập Google. Không gắn `next` vào
 * `redirectTo` của OAuth vì Supabase so `redirectTo` với danh sách Redirect URLs
 * của dự án; URL có query lạ không khớp thì Supabase lặng lẽ đưa về Site URL —
 * học sinh vẫn đăng nhập được nhưng mất đề, và không có lỗi nào để thấy.
 */
export const OAUTH_NEXT_COOKIE = 'auth_next'
export const OAUTH_NEXT_COOKIE_MAX_AGE_SECONDS = 10 * 60
/** Chỉ request tới callback OAuth mới mang cookie này; các trang khác không cần thấy nó. */
export const OAUTH_NEXT_COOKIE_PATH = '/auth/callback'

const MAX_NEXT_LENGTH = 512
const INTERNAL_ORIGIN = 'http://next-path.invalid'

/** Đích không bao giờ được quay về; so khớp chính đường dẫn hoặc đường dẫn con. */
const BLOCKED_ROOTS = [
  '/login',
  '/signup',
  '/auth',
  '/api',
  '/change-password',
  '/complete-profile',
  '/admin/verify-otp',
] as const

// Chủ đích: bắt đúng ký tự điều khiển (tab, xuống dòng, NUL, DEL).
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/

function isBlockedPath(pathname: string): boolean {
  const lower = pathname.toLowerCase()
  return BLOCKED_ROOTS.some(root => lower === root || lower.startsWith(`${root}/`))
}

/**
 * Trả đường dẫn nội bộ an toàn để chuyển tới, hoặc `null` nếu giá trị không
 * dùng được. `null` nghĩa là "đi về chỗ mặc định", không bao giờ là lỗi.
 */
export function sanitizeNextPath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  if (raw.length === 0 || raw.length > MAX_NEXT_LENGTH) return null
  if (!raw.startsWith('/') || raw.startsWith('//')) return null
  if (raw.includes('\\')) return null
  if (CONTROL_CHARACTERS.test(raw)) return null

  let url: URL
  try {
    url = new URL(raw, INTERNAL_ORIGIN)
  } catch {
    return null
  }
  if (url.origin !== INTERNAL_ORIGIN) return null
  if (isBlockedPath(url.pathname)) return null

  return `${url.pathname}${url.search}${url.hash}`
}

/**
 * Nơi đưa người dùng tới sau khi đăng nhập xong.
 *
 * Chỉ HỌC SINH được đi theo `next`. Admin còn phải qua OTP và giáo viên vào khu
 * quản trị; link phát đề là link cho học sinh, và để một tham số URL quyết định
 * tài khoản quản trị rơi vào đâu là mở thêm một bề mặt không ai cần.
 */
export function resolvePostLoginPath(
  role: UserRole | null | undefined,
  rawNext: unknown,
): string {
  const fallback = getDefaultRedirectPath(role)
  if (!isStudent(role)) return fallback
  return sanitizeNextPath(rawNext) ?? fallback
}

/**
 * `next` đã lọc từ một query string (`window.location.search`). Cho các trang
 * client chỉ cần `next` lúc chuyển hướng, không cần `useSearchParams` (và cái
 * `<Suspense>` nó đòi).
 */
export function nextPathFromSearch(search: string): string | null {
  return sanitizeNextPath(new URLSearchParams(search).get(NEXT_PARAM))
}

/** Gắn `?next=` (hoặc `&next=`) vào `target` nếu `rawNext` hợp lệ; không thì trả nguyên `target`. */
export function withNextParam(target: string, rawNext: unknown): string {
  const next = sanitizeNextPath(rawNext)
  if (!next) return target
  const separator = target.includes('?') ? '&' : '?'
  return `${target}${separator}${NEXT_PARAM}=${encodeURIComponent(next)}`
}

/**
 * Chuỗi gán cho `document.cookie` ngay trước khi chuyển sang Google.
 *
 * `next` không có hoặc không hợp lệ thì trả chuỗi XOÁ cookie: cookie còn sót từ
 * một lần bấm trước (chưa hết 10 phút) không được kéo em sang trang mà lần này
 * em không mở. Giá trị được `encodeURIComponent` vì query có thể chứa `;`; Next
 * tự giải mã khi callback đọc `cookies()`, nên phía đọc không giải mã lần nữa.
 */
export function oauthNextCookieString(rawNext: unknown, secure: boolean): string {
  const next = sanitizeNextPath(rawNext)
  const attributes = `Path=${OAUTH_NEXT_COOKIE_PATH}; SameSite=Lax${secure ? '; Secure' : ''}`
  return next
    ? `${OAUTH_NEXT_COOKIE}=${encodeURIComponent(next)}; Max-Age=${OAUTH_NEXT_COOKIE_MAX_AGE_SECONDS}; ${attributes}`
    : `${OAUTH_NEXT_COOKIE}=; Max-Age=0; ${attributes}`
}

/**
 * `next` cho một request mà middleware sắp chuyển hướng: chính đường dẫn đang
 * được mở, bỏ `_rsc` — tham số nội bộ Next gắn vào các lần tải RSC khi chuyển
 * trang phía client; giữ nó lại thì sau đăng nhập trình duyệt nhận payload RSC
 * thay vì trang.
 *
 * Nếu chính trang đang mở là một bước đăng nhập (ví dụ phiên hết hạn khi em
 * đang ở `/change-password?next=/exam/…`) thì nó không được làm đích, nhưng
 * `next` nó đang mang vẫn còn giá trị — chuyển tiếp cái đó, để đề không bị mất
 * giữa đường.
 */
export function nextPathFromUrl(url: { pathname: string; search: string }): string | null {
  const params = new URLSearchParams(url.search)
  params.delete('_rsc')
  const query = params.toString()
  return (
    sanitizeNextPath(`${url.pathname}${query ? `?${query}` : ''}`) ??
    sanitizeNextPath(params.get(NEXT_PARAM))
  )
}
