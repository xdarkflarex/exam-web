/**
 * Hạn mức dùng AI (OCR ảnh + chấm tự luận) cho KHÁCH tự vào đề Công khai.
 *
 * Module THUẦN: không import gì ngoài TypeScript, để test chạy bằng
 * `node --experimental-strip-types` mà không cần `node_modules`.
 *
 * ĐƠN VỊ ĐẾM LÀ BÀI LÀM, không phải lời gọi. Bài đầu tiên chạm tới AI (ảnh đầu
 * tiên được OCR, hoặc lần chấm sau khi nộp) giữ một "lượt"; mọi lời gọi AI sau đó
 * cho cùng bài làm không tốn thêm. Quyết định cấp lượt nằm trong hàm SQL
 * `guest_ai_claim_slot` (có khoá, nên các yêu cầu đồng thời không cùng vượt
 * ngưỡng); module này chỉ đọc ngưỡng, đọc mã trả về và soạn lời báo.
 *
 * Bài làm qua link của GIÁO VIÊN không tính hạn mức (`TEACHER_LINK`): giáo viên
 * chủ động tạo từng link, chi phí đã do giáo viên quyết.
 *
 * Ngưỡng do chủ dự án chốt 2026-12-13: 2 bài mỗi khách, 5 bài mỗi IP mỗi 24 giờ,
 * 100 bài mỗi 24 giờ cho cả site. Đổi bằng biến môi trường, không cần sửa code.
 */

export interface GuestAiLimits {
  /** Số bài một khách (một phiên ẩn danh) được dùng AI, tính trọn đời phiên. */
  perGuest: number
  /** Số bài từ một IP trong 24 giờ gần nhất. */
  perIpPerDay: number
  /** Số bài của mọi khách cộng lại trong 24 giờ gần nhất. */
  sitePerDay: number
}

export const DEFAULT_GUEST_AI_LIMITS: GuestAiLimits = {
  perGuest: 2,
  perIpPerDay: 5,
  sitePerDay: 100,
}

/** Trần cứng cho giá trị đọc từ môi trường: gõ nhầm thêm số 0 không mở toang chi phí. */
export const MAX_GUEST_AI_LIMIT = 10_000

/** Khách được chụp tối đa từng này ảnh cho một câu tự luận (tài khoản thật: 12). */
export const GUEST_MAX_PAGES_PER_ANSWER = 3

/**
 * Tổng số lần khách được xin chỗ lưu ảnh cho một câu, TÍNH CẢ ảnh đã xoá. Ảnh
 * đã xoá không chiếm chỗ trong 3 ảnh, nhưng mỗi ảnh đã được OCR một lần; không
 * có trần này thì "chụp – xoá – chụp lại" là gọi OCR không giới hạn.
 */
export const GUEST_MAX_UPLOADS_PER_ANSWER = 6

function readLimit(raw: string | undefined, fallback: number): number {
  const text = raw?.trim()
  if (!text || !/^\d+$/.test(text)) return fallback
  const value = Number(text)
  if (!Number.isSafeInteger(value)) return fallback
  return Math.min(value, MAX_GUEST_AI_LIMIT)
}

/**
 * Đọc ngưỡng từ môi trường. Thiếu hoặc sai định dạng thì dùng mặc định; 0 là
 * hợp lệ và nghĩa là tắt AI cho khách ở cấp đó.
 */
export function readGuestAiLimits(env: Record<string, string | undefined>): GuestAiLimits {
  return {
    perGuest: readLimit(env.GUEST_AI_MAX_PER_GUEST, DEFAULT_GUEST_AI_LIMITS.perGuest),
    perIpPerDay: readLimit(env.GUEST_AI_MAX_PER_IP_PER_DAY, DEFAULT_GUEST_AI_LIMITS.perIpPerDay),
    sitePerDay: readLimit(env.GUEST_AI_MAX_PER_DAY, DEFAULT_GUEST_AI_LIMITS.sitePerDay),
  }
}

export const GUEST_AI_SLOT_CODES = [
  'GRANTED',
  'ALREADY_GRANTED',
  'NOT_GUEST',
  'TEACHER_LINK',
  'USER_LIMIT',
  'IP_LIMIT',
  'GLOBAL_LIMIT',
  'ATTEMPT_NOT_FOUND',
] as const

export type GuestAiSlotCode = (typeof GUEST_AI_SLOT_CODES)[number]

/** Mã lạ (hàm SQL đổi mà code chưa đổi) trả `null`, và nơi gọi coi như bị từ chối. */
export function parseGuestAiSlotCode(value: unknown): GuestAiSlotCode | null {
  return typeof value === 'string' && (GUEST_AI_SLOT_CODES as readonly string[]).includes(value)
    ? (value as GuestAiSlotCode)
    : null
}

export function guestAiSlotAllows(code: GuestAiSlotCode | null): boolean {
  return (
    code === 'GRANTED' ||
    code === 'ALREADY_GRANTED' ||
    code === 'NOT_GUEST' ||
    code === 'TEACHER_LINK'
  )
}

export type GuestAiPurpose = 'grade' | 'ocr'

/** Lời báo cho khách khi không được dùng AI. Không nói ngưỡng cụ thể. */
export function guestAiDeniedMessage(code: GuestAiSlotCode | null, purpose: GuestAiPurpose): string {
  const fallback =
    purpose === 'ocr'
      ? 'Ảnh đã lưu nhưng không nhận dạng tự động được.'
      : 'Bài tự luận sẽ chờ giáo viên chấm.'

  switch (code) {
    case 'USER_LIMIT':
      return `Bạn đã dùng hết lượt chấm tự động dành cho khách. ${fallback}`
    case 'IP_LIMIT':
    case 'GLOBAL_LIMIT':
      return `Hôm nay đã hết lượt chấm tự động dành cho khách. ${fallback}`
    default:
      return `Chưa dùng được chấm tự động lúc này. ${fallback}`
  }
}

/**
 * IP của người gọi, lấy từ header do Vercel đặt. `x-forwarded-for` có thể là một
 * chuỗi "client, proxy1, proxy2": lấy phần tử ĐẦU. Không có thì dùng một giá trị
 * chung `unknown` — mọi yêu cầu không rõ IP chia nhau một hạn mức, tức là chặt
 * hơn chứ không lỏng hơn.
 *
 * Người dùng giả được `x-forwarded-for` khi gọi thẳng tới origin; trên Vercel
 * header này do edge ghi đè. Hạn mức theo IP chỉ là một lớp; hạn mức cả site mới
 * là trần chi phí thật.
 */
export function clientIpFromHeaders(get: (name: string) => string | null): string {
  const forwarded = get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first.slice(0, 64)
  }
  const real = get('x-real-ip')?.trim()
  if (real) return real.slice(0, 64)
  return 'unknown'
}
