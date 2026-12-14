// Module THUẦN, import tương đối `.ts` để `node --experimental-strip-types` chạy được test.
import { NEXT_PARAM } from '../auth/next-path.ts'

/**
 * Thẻ đề ở trang chủ và `/de-thi`, khi người xem CHƯA đăng nhập, trỏ tới
 * `/login?next=/exam/prepare/<id>` (`examEntryHref`). `ExamEntryChooser` bắt cú
 * bấm vào những link đó để hỏi "làm với tư cách khách hay đăng nhập" thay vì
 * đưa thẳng sang trang đăng nhập.
 *
 * Hàm này đọc `href` của link và trả mã đề, hoặc `null` nếu không phải link vào
 * đề. Thuần, không đụng DOM, để test được.
 */
export function examIdFromEntryHref(href: string | null | undefined, origin: string): string | null {
  if (!href) return null
  let url: URL
  try {
    url = new URL(href, origin)
  } catch {
    return null
  }
  if (url.origin !== new URL(origin).origin) return null
  if (url.pathname !== '/login') return null
  const next = url.searchParams.get(NEXT_PARAM)
  if (!next) return null
  const match = /^\/exam\/prepare\/([A-Za-z0-9_-]{1,100})$/.exec(next)
  return match ? match[1] : null
}
