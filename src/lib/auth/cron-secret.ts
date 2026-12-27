import { timingSafeEqual } from 'node:crypto'

/**
 * Kiểm `Authorization: Bearer <CRON_SECRET>` cho các route mà người gọi là lịch
 * chạy, không phải trình duyệt.
 *
 * Các route đó chạy bằng `SUPABASE_SERVICE_KEY` nên tương đương quyền admin. Vì
 * vậy thiếu cấu hình là `not_configured` để route trả 503, không bao giờ cho qua.
 */
export type CronSecretCheck = 'ok' | 'not_configured' | 'mismatch'

export function checkCronSecret(
  authorization: string | null,
  configured: string | undefined
): CronSecretCheck {
  const expected = configured?.trim()
  if (!expected) return 'not_configured'
  const provided = /^Bearer\s+(.+)$/i.exec(authorization?.trim() ?? '')?.[1].trim()
  return provided && sameSecret(provided, expected) ? 'ok' : 'mismatch'
}

/**
 * `===` trên chuỗi thoát ngay ở ký tự khác đầu tiên, nên thời gian phản hồi tiết
 * lộ dần từng ký tự. `timingSafeEqual` đòi hai buffer cùng độ dài; bản thân độ dài
 * vẫn lộ, chấp nhận được với một secret đủ dài.
 */
function sameSecret(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}
