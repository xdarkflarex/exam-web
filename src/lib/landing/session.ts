import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { withNextParam } from '@/lib/auth/next-path'

/**
 * Kiểm tra người dùng hiện tại đã đăng nhập chưa — cho các trang công khai
 * (`/`, `/de-thi`). Tách khỏi `src/app/page.tsx` ngày 2026-12-14.
 *
 * Dùng `createServerClient` (@supabase/ssr) để đọc cookie session — khác với
 * `createPublicSupabaseClient()` vốn luôn ở mức anon. Chỉ cần biết "có session
 * hay không" để chọn đường dẫn của nút; KHÔNG đọc profile/email/lớp của học sinh
 * và không dùng để nới quyền dữ liệu.
 *
 * Trang gọi hàm này phải `force-dynamic` (đọc cookie).
 */
export async function getIsAuthenticated(): Promise<boolean> {
  try {
    const cookieStore = await cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          get(name: string) {
            return cookieStore.get(name)?.value
          },
          // Server Component: không được ghi cookie ở đây. Middleware lo refresh.
          set() {},
          remove() {},
        },
      }
    )
    const { data: { user } } = await supabase.auth.getUser()
    // Phiên khách (anonymous, `20261213_guest_exam_links`) không phải tài khoản:
    // middleware coi như chưa đăng nhập, nên nút ở đây cũng phải dẫn về /login.
    return Boolean(user) && user?.is_anonymous !== true
  } catch {
    return false
  }
}

/**
 * Link của một thẻ đề. Chưa đăng nhập thì đi thẳng tới /login mang `next` (thay
 * vì để middleware chuyển hướng thêm một bước), đăng nhập xong vào đúng đề.
 */
export function examEntryHref(examId: string, isAuthenticated: boolean): string {
  const preparePath = `/exam/prepare/${examId}`
  return isAuthenticated ? preparePath : withNextParam('/login', preparePath)
}
