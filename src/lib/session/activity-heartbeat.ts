/**
 * NHỊP HOẠT ĐỘNG Ở TRANG LÀM BÀI — chỉ GHI mốc hoạt động, không bao giờ đăng xuất.
 *
 * LỖI ĐƯỢC SỬA (2026-12-08). Middleware chặn phiên treo máy quá 30 phút ở các
 * trang học sinh bằng cookie `session_last_active_at`, và trước đây chỉ
 * `SessionTimeoutProvider` ghi cookie đó. Provider gắn ở layout `(student)`,
 * `/result` và `/admin`; ba trang làm bài `/exam/<attemptId>`,
 * `/practice/<attemptId>`, `/homework/<attemptId>` nằm NGOÀI các layout ấy. Làm
 * bài 90 phút không ai ghi mốc, nộp xong sang `/result/…` (hay
 * `/student/homework`) thì middleware thấy mốc đã cũ 90 phút -> coi là treo máy
 * -> đăng xuất học sinh ngay sau khi nộp bài.
 *
 * Provider vốn có "chế độ phòng thi" — bỏ kiểm hết hạn nhưng vẫn ghi mốc — song
 * nó nhận diện `/student/exam…`, đường dẫn của trang làm bài cũ. Trang làm bài
 * dời đi thì chế độ đó không còn chạy ở đâu cả. Module này là phần thuần (test
 * được bằng `node:test`); phần gắn sự kiện ở
 * `src/components/SessionActivityHeartbeat.tsx`.
 *
 * KHÔNG LÀM YẾU CỔNG HẾT PHIÊN:
 *   - Phiên ĐÃ quá hạn lúc vào trang thì nhịp đứng im. Không thì mở thẳng một
 *     URL làm bài (nút Back trên máy dùng chung) là hồi sinh được phiên mà
 *     middleware lẽ ra phải chặn ở trang học sinh kế tiếp.
 *   - Phiên còn hạn lúc vào thì được giữ tươi suốt, kể cả khi em ngồi giải trên
 *     giấy 40 phút không chạm máy: học sinh không bao giờ bị đăng xuất vì đang
 *     làm bài.
 *   - Trang VÀO bài (`isAssessmentEntryPath`) chịu cổng hết phiên ở middleware,
 *     nên phiên treo quá hạn phải đăng nhập lại TRƯỚC khi làm bài (rồi `?next=`
 *     đưa về đúng đề), thay vì bị đá ra sau khi nộp.
 */

import { ACTIVITY_THROTTLE_MS, IDLE_TIMEOUT, STORAGE_KEYS } from './constants.ts'

/** Tên cookie middleware đọc (`SESSION_COOKIE_KEYS.LAST_ACTIVE_AT` trong `src/middleware.ts`). */
export const LAST_ACTIVE_COOKIE = STORAGE_KEYS.LAST_ACTIVE_AT

/** Cùng tuổi thọ với cookie `SessionTimeoutProvider` ghi. */
export const LAST_ACTIVE_COOKIE_MAX_AGE_SECONDS = 24 * 60 * 60

/**
 * Trang bắt đầu một lượt làm bài mà nằm ngoài `/student`. Middleware áp cổng hết
 * phiên của học sinh ở đây. Trang ĐANG làm bài (`/exam/<attemptId>`, …) thì
 * không — đừng thêm chúng vào đây.
 */
export function isAssessmentEntryPath(pathname: string): boolean {
  return pathname.startsWith('/exam/prepare/') || pathname.startsWith('/homework/prepare/')
}

/** Chuỗi gán cho `document.cookie`; cùng thuộc tính với `setCookie` trong `SessionTimeoutProvider`. */
export function lastActiveCookieString(timestamp: number): string {
  return `${LAST_ACTIVE_COOKIE}=${timestamp}; path=/; max-age=${LAST_ACTIVE_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`
}

/**
 * Mốc hoạt động trong chuỗi `document.cookie`, đọc như middleware đọc
 * (`parseInt`). Không có hoặc hỏng thì `null`.
 */
export function readLastActiveAt(cookieString: string): number | null {
  for (const part of cookieString.split(';')) {
    const separator = part.indexOf('=')
    if (separator === -1 || part.slice(0, separator).trim() !== LAST_ACTIVE_COOKIE) continue
    const value = Number.parseInt(part.slice(separator + 1).trim(), 10)
    return Number.isFinite(value) ? value : null
  }
  return null
}

/**
 * Phiên đã quá hạn treo máy chưa — cùng phép so với `isSessionExpired` trong
 * middleware. Không có mốc thì chưa (middleware cũng không chặn khi thiếu cookie).
 */
export function isIdleExpiredAt(
  lastActiveAt: number | null,
  now: number,
  role: 'admin' | 'student' = 'student',
): boolean {
  if (lastActiveAt === null) return false
  return now - lastActiveAt > IDLE_TIMEOUT[role]
}

/**
 * Hàm ghi mốc có giới hạn tần suất (`mousemove` bắn hàng trăm lần mỗi giây).
 * Trả `true` nếu lần gọi đó thực sự ghi.
 */
export function createActivityRecorder(
  write: (timestamp: number) => void,
  now: () => number = Date.now,
  throttleMs: number = ACTIVITY_THROTTLE_MS,
): () => boolean {
  let lastWrittenAt = Number.NEGATIVE_INFINITY
  return () => {
    const timestamp = now()
    if (timestamp - lastWrittenAt < throttleMs) return false
    lastWrittenAt = timestamp
    write(timestamp)
    return true
  }
}
