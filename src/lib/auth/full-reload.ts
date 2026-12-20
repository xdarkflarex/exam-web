/**
 * Điều hướng bằng một lần TẢI LẠI TRANG, không qua router của Next.
 *
 * DÙNG KHI NÀO. Ngay sau mọi thay đổi làm middleware đổi quyết định cho cùng một
 * URL: đăng nhập, đăng xuất, hết phiên, vừa tạo hồ sơ (`/complete-profile`),
 * vừa đổi mật khẩu bắt buộc (`/change-password`). Không dùng cho điều hướng
 * thường: tải lại trang mất trạng thái client và chậm hơn.
 *
 * VÌ SAO (lỗi 2026-12-20). `<Link>` trong vùng nhìn thấy được Next prefetch, và
 * request prefetch cũng đi qua middleware. Ở trang chủ lúc CHƯA đăng nhập, link
 * "Kiến thức" (`/learn`) và các thẻ đề (`/exam/prepare/<id>`) được prefetch,
 * middleware trả 307 về `/login?next=…`, và cache router phía client nhớ "URL
 * này là trang đăng nhập". Đăng nhập xong mà đi tiếp bằng `router.replace`, cache
 * đó vẫn còn: bấm "Cây kỹ năng" trên thanh điều hướng lại ra trang đăng nhập, F5
 * thì vào đúng (request thật, middleware thấy phiên). Tải lại trang là cách chắc
 * chắn duy nhất để bỏ toàn bộ cache đó; `router.refresh()` chỉ làm mới route
 * hiện tại theo tài liệu, không hứa xoá mục prefetch của route khác.
 *
 * Chỉ nhận đường dẫn nội bộ (bắt đầu bằng một `/`). `//host`, `/\host`, URL
 * tuyệt đối hay chuỗi rỗng đều thành `/`: `window.location` khác `router` ở chỗ
 * sẵn sàng đi sang site khác, nên chặn ở đây dù nơi gọi đã lọc `next`.
 */

export interface FullReloadLocation {
  assign(url: string): void
  replace(url: string): void
}

/** Đường dẫn nội bộ an toàn để giao cho `window.location`; không hợp lệ thì `/`. */
export function internalPathOrRoot(path: string): string {
  if (typeof path !== 'string' || !path.startsWith('/')) return '/'
  // Trình duyệt coi `\` như `/`, nên `/\evil.com` cũng là `//evil.com`.
  if (path.startsWith('//') || path.startsWith('/\\')) return '/'
  // Ký tự điều khiển (tab, xuống dòng) bị trình duyệt bỏ khi phân tích URL.
  for (let i = 0; i < path.length; i += 1) {
    const code = path.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return '/'
  }
  return path
}

/**
 * `replace: true` khi thay cho `router.replace` (nút Back không quay lại trang
 * đăng nhập), mặc định là `assign` như `router.push`.
 */
export function navigateWithFullReload(
  path: string,
  options: { replace?: boolean; location?: FullReloadLocation } = {}
): void {
  const target = internalPathOrRoot(path)
  const location = options.location ?? window.location
  if (options.replace) {
    location.replace(target)
  } else {
    location.assign(target)
  }
}
