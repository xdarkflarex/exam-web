/**
 * COOKIE PHIÊN SUPABASE — để middleware đăng xuất thật khi phiên hết hạn.
 *
 * Middleware thấy phiên treo quá hạn thì chuyển sang `/login?expired=true`.
 * Trước 2026-12-10 nó chỉ xoá hai cookie mốc thời gian; cookie phiên Supabase
 * còn nguyên, nên chính middleware ở `/login` thấy "đã đăng nhập" và đẩy thẳng
 * về `next`. Học sinh để máy treo quá 30 phút rồi mở link phát đề vẫn vào thẳng
 * đề, không phải gõ lại mật khẩu. Xoá luôn cookie phiên trên phản hồi chuyển
 * hướng thì `/login` thấy chưa đăng nhập và hiện form.
 *
 * Tên cookie theo `@supabase/ssr`: `sb-<project-ref>-auth-token`; phiên dài bị
 * chia khúc thành `….0`, `….1`…; luồng PKCE (đăng nhập Google) thêm
 * `…-code-verifier`. `supabase.auth.signOut()` dọn đúng ba loại này, ở đây dọn
 * y như vậy và không đụng cookie nào khác.
 *
 * Module này được middleware (Edge runtime) import, nên phải giữ THUẦN — xem
 * đầu `next-path.ts`.
 */

const SUPABASE_AUTH_COOKIE = /^sb-.+-auth-token(?:\.\d+|-code-verifier)?$/

/** Lọc ra các cookie phiên Supabase trong danh sách tên, mỗi tên một lần. */
export function supabaseAuthCookieNames(names: Iterable<string>): string[] {
  const found: string[] = []
  for (const name of names) {
    if (SUPABASE_AUTH_COOKIE.test(name) && !found.includes(name)) {
      found.push(name)
    }
  }
  return found
}
