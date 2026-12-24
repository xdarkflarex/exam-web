/**
 * Giữ bài của khách qua bước đăng ký hoặc đăng nhập (`20261227`).
 *
 * Khách bấm đăng ký ở trang kết quả thì trình duyệt cất token link và mã nhận bài
 * (`create_guest_claim_code`), đi qua Google hoặc `/login`, rồi quay về trang cố định
 * `/l/tiep-tuc`. Trang đó đọc lại token và mở đúng kết quả.
 *
 * Không gắn token vào `?next=`: token là quyền xem kết quả, chỉ được nằm trong
 * `/l/<token>` (AGENTS.md mục 4).
 *
 * Phần đọc/ghi chuỗi là hàm thuần để test bằng Node.
 */
import { isGuestLinkToken } from './link-state.ts'

export const GUEST_RETURN_PATH = '/l/tiep-tuc'
const STORAGE_KEY = 'minhmath.guest-return'
/** Cùng hạn với xem kết quả bằng link. */
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000

export interface GuestReturn {
  token: string
  /** `null` khi người xem không phải người làm bài: chỉ quay lại xem, không nhận bài. */
  code: string | null
}

export function serializeGuestReturn(value: GuestReturn, now: number): string {
  return JSON.stringify({ token: value.token, code: value.code, savedAt: now })
}

/** Hỏng, lạ hoặc quá hạn đều trả `null`. */
export function parseGuestReturn(raw: string | null, now: number): GuestReturn | null {
  if (!raw) return null
  try {
    const data = JSON.parse(raw) as Record<string, unknown> | null
    if (!data || typeof data !== 'object' || !isGuestLinkToken(data.token)) return null
    if (typeof data.savedAt !== 'number' || now - data.savedAt > MAX_AGE_MS) return null
    // Mã nhận bài có cùng dạng 32 ký tự hex với token.
    return { token: data.token, code: isGuestLinkToken(data.code) ? data.code : null }
  } catch {
    return null
  }
}

/** Trình duyệt chặn localStorage thì chỉ mất bước tự quay lại, không hỏng trang. */
export function saveGuestReturn(value: GuestReturn): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeGuestReturn(value, Date.now()))
  } catch {}
}

export function readGuestReturn(): GuestReturn | null {
  try {
    return parseGuestReturn(window.localStorage.getItem(STORAGE_KEY), Date.now())
  } catch {
    return null
  }
}

export function clearGuestReturn(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {}
}
