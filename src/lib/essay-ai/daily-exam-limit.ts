/**
 * MỖI ĐỀ CHỈ ĐƯỢC AI CHẤM TỐI ĐA N LƯỢT LÀM MỖI NGÀY CHO MỘT NGƯỜI.
 *
 * Thầy chốt 2026-12-14: "kể cả có tài khoản hay không thì 1 đề được chấm tối đa
 * 1 ngày", để token DeepSeek đủ dùng cho mọi người. Đề Công khai mở cho mọi tài
 * khoản (và sau này cho khách), mà mỗi lượt nộp có tự luận là một lời gọi
 * DeepSeek cho từng câu.
 *
 * ĐƠN VỊ ĐẾM LÀ LƯỢT LÀM (attempt), không phải lời gọi: một lượt có ba câu tự
 * luận vẫn là MỘT lượt. Một người, một đề, một ngày: lượt đầu được chấm ngay;
 * lượt sau trong cùng ngày giữ nguyên `pending_review` và được chấm vào NGÀY HÔM
 * SAU (cron lấy lại vì bài vẫn nằm trong hàng chờ). Không bài nào bị đánh 0 hay
 * mất, chỉ chậm lại.
 *
 * "Ngày" là ngày theo giờ Việt Nam (UTC+7, không có giờ mùa hè), tức là lượt
 * mới mở lúc 0 giờ đêm ở Việt Nam chứ không phải 7 giờ sáng.
 *
 * Khách (phiên ẩn danh, nhánh `feat/link-khach`) cũng là một `student_id`, nên
 * cùng luật áp luôn cho khách mà không cần nhánh riêng.
 *
 * Module THUẦN để test chạy bằng `node --experimental-strip-types`.
 */

/** Giờ Việt Nam lệch UTC đúng 7 giờ quanh năm. */
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000

/** Mặc định của thầy: 1 lượt mỗi đề mỗi ngày. */
export const DEFAULT_MAX_GRADED_ATTEMPTS_PER_EXAM_PER_DAY = 1

/** Trần cho giá trị đọc từ môi trường: gõ nhầm thêm số 0 không mở toang chi phí. */
const MAX_CONFIGURABLE = 50

/**
 * Đọc `ESSAY_AI_MAX_ATTEMPTS_PER_EXAM_PER_DAY`. Thiếu hoặc sai định dạng thì
 * dùng mặc định 1. `0` nghĩa là BỎ giới hạn (cố ý phải gõ ra mới tắt được).
 */
export function readDailyExamLimit(env: Record<string, string | undefined>): number {
  const text = env.ESSAY_AI_MAX_ATTEMPTS_PER_EXAM_PER_DAY?.trim()
  if (!text || !/^\d+$/.test(text)) return DEFAULT_MAX_GRADED_ATTEMPTS_PER_EXAM_PER_DAY
  const value = Number(text)
  if (!Number.isSafeInteger(value)) return DEFAULT_MAX_GRADED_ATTEMPTS_PER_EXAM_PER_DAY
  return Math.min(value, MAX_CONFIGURABLE)
}

/** Thời điểm 0 giờ (giờ Việt Nam) của ngày chứa `now`, trả về dạng Date (UTC). */
export function startOfVietnamDay(now: Date): Date {
  const shifted = now.getTime() + VIETNAM_OFFSET_MS
  const dayStartShifted = shifted - (((shifted % 86_400_000) + 86_400_000) % 86_400_000)
  return new Date(dayStartShifted - VIETNAM_OFFSET_MS)
}

/** 0 giờ ngày mai theo giờ Việt Nam: lúc bài bị hoãn sẽ được chấm. */
export function nextVietnamDay(now: Date): Date {
  return new Date(startOfVietnamDay(now).getTime() + 86_400_000)
}

/**
 * Lượt `attemptId` có được AI chấm hôm nay không.
 *
 * @param attemptsGradedToday id các lượt làm CÙNG người, CÙNG đề đã tốn AI kể từ
 *   0 giờ hôm nay (đọc từ `essay_ai_usage`, có thể chứa chính `attemptId`).
 * @param limit giá trị của `readDailyExamLimit`; 0 = không giới hạn.
 *
 * Chính lượt này đã được chấm một phần hôm nay (ví dụ lần cron trước chấm được
 * câu 1, câu 2 lỗi provider) thì luôn được chấm tiếp: hạn mức đếm LƯỢT, và lượt
 * này đã nằm trong hạn mức rồi.
 */
export function attemptAllowedToday(
  attemptId: string,
  attemptsGradedToday: readonly string[],
  limit: number
): boolean {
  if (limit <= 0) return true
  const distinct = new Set(attemptsGradedToday)
  if (distinct.has(attemptId)) return true
  return distinct.size < limit
}
