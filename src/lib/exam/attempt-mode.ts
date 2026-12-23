/**
 * Chế độ của MỘT LƯỢT LÀM (`exam_attempts.attempt_mode`, 20261225).
 *
 * HAI KHÁI NIỆM KHÁC NHAU, ĐỪNG TRỘN:
 *   - `exams.exam_mode` là LOẠI ĐỀ. `simulation`: đề có giờ, có giới hạn lượt, tính
 *     điểm theo thang của đề. `practice`: đề chỉ để ôn, không giờ, không giới hạn lượt.
 *   - `exam_attempts.attempt_mode` là CÁCH LÀM của từng lượt. Một đề `simulation` có
 *     thể được làm theo cả hai cách; học sinh chọn ở `/exam/prepare/:id`.
 *
 * Mọi chỗ hỏi "bài này đang làm kiểu gì, mở ở trang nào, có đồng hồ không, có chấm tự
 * luận không" phải hỏi lượt làm. Chỉ hỏi loại đề khi nói về chính cái đề.
 *
 * Chế độ nào được chọn là việc của database (`available_attempt_modes`), client chỉ
 * hiển thị danh sách nhận được.
 */

export type AttemptMode = 'simulation' | 'practice'

export const ATTEMPT_MODE_LABEL: Record<AttemptMode, string> = {
  simulation: 'Thi thử',
  practice: 'Ôn tập',
}

/** Giá trị lạ hoặc thiếu trả `null`, không đoán. */
export function readAttemptMode(value: unknown): AttemptMode | null {
  return value === 'simulation' || value === 'practice' ? value : null
}

/** Trang làm bài của một lượt. */
export function attemptPath(attemptId: string, mode: AttemptMode): string {
  return mode === 'practice' ? `/practice/${attemptId}` : `/exam/${attemptId}`
}

/**
 * Lượt đang mở mà `start_exam_attempt` trả về.
 *
 * `mode` có thể KHÁC chế độ vừa xin: mỗi đề chỉ có một lượt đang mở, xin chế độ khác
 * thì server trả lại lượt cũ. Vì vậy luôn dẫn đường theo `mode` ở đây. Thiếu khoá
 * `attempt_mode` (database chưa nạp 20261225) thì dùng chế độ đã xin.
 */
export function readStartedAttempt(
  value: unknown,
  requested: AttemptMode
): { attemptId: string; mode: AttemptMode } | null {
  if (typeof value !== 'object' || value === null) return null
  const row = value as { attempt_id?: unknown; attempt_mode?: unknown }
  if (typeof row.attempt_id !== 'string' || row.attempt_id.length === 0) return null
  return { attemptId: row.attempt_id, mode: readAttemptMode(row.attempt_mode) ?? requested }
}

/** Danh sách chế độ `get_exam_preparation` trả về, bỏ giá trị lạ và giá trị lặp. */
export function readAvailableModes(value: unknown): AttemptMode[] {
  if (!Array.isArray(value)) return []
  const modes = value.map(readAttemptMode).filter((mode): mode is AttemptMode => mode !== null)
  return [...new Set(modes)]
}

/**
 * Vì sao một đề thi KHÔNG cho làm Ôn tập; `null` = làm được cả hai chế độ.
 *
 * Bản chép của `available_attempt_modes` (20261225), CHỈ để trang cấu hình đề nói trước
 * cho giáo viên. Quyền thật do database quyết. Nộp bài Ôn tập là thấy hết đáp án, nên đề
 * còn giữ kín điều gì (chưa hiện kết quả, không cho xem lại, có khung giờ thi) thì chỉ
 * được Thi thử.
 */
export function practiceBlocker(exam: {
  showResults: boolean
  allowReview: boolean
  hasSchedule: boolean
}): string | null {
  const reasons = [
    exam.showResults ? null : 'chưa bật "Hiện kết quả ngay"',
    exam.allowReview ? null : 'chưa bật "Cho phép xem lại"',
    exam.hasSchedule ? 'có đặt khung giờ thi' : null,
  ].filter((reason): reason is string => reason !== null)
  return reasons.length > 0 ? reasons.join(', ') : null
}

export interface AttemptScoreRow {
  attempt_mode: string | null
  status: string | null
  grading_status: string | null
  score: number | string | null
}

export interface AttemptSummary {
  /** Số lượt đã nộp, cả hai chế độ: đây là con số trừ vào giới hạn lượt của đề. */
  submitted: number
  /** `null` = chưa có điểm Thi thử nào ĐÃ CÔNG BỐ. Khác hẳn 0 điểm. */
  bestSimulation: number | null
  bestPractice: number | null
  /** Có bài Thi thử đã nộp mà chưa có điểm (chờ chấm tự luận, hoặc đề chưa công bố). */
  waiting: boolean
}

/**
 * Tóm tắt các lượt của MỘT học sinh trên MỘT đề.
 *
 * Hai điểm cao nhất tách riêng, không bao giờ lấy max chung: điểm Ôn tập không giới hạn
 * giờ và không tính tự luận, trộn vào điểm Thi thử thì con số không còn nghĩa.
 *
 * `resultsReleased` là `exams.show_results_immediately`; điểm Thi thử của đề chưa công
 * bố kết quả không được hiện. Cùng luật với `get_exam_preparation`.
 */
export function summarizeAttempts(
  rows: readonly AttemptScoreRow[],
  options: { resultsReleased: boolean }
): AttemptSummary {
  let submitted = 0
  let bestSimulation: number | null = null
  let bestPractice: number | null = null
  let waiting = false

  for (const row of rows) {
    if (row.status !== 'submitted' && row.status !== 'graded') continue
    submitted += 1
    const score = row.score === null ? null : Number(row.score)
    const usable = score !== null && Number.isFinite(score) ? score : null

    if (row.attempt_mode === 'practice') {
      if (usable !== null) bestPractice = Math.max(bestPractice ?? usable, usable)
      continue
    }
    if (options.resultsReleased && row.grading_status === 'completed' && usable !== null) {
      bestSimulation = Math.max(bestSimulation ?? usable, usable)
    } else {
      waiting = true
    }
  }

  return { submitted, bestSimulation, bestPractice, waiting }
}

/**
 * Số lượt còn lại của đề. `null` = không giới hạn.
 *
 * PHẢI khớp cổng thật trong `start_exam_attempt`: đề ôn tập không giới hạn; đề thi thử
 * `max_attempts` NULL tính là 1, còn 0 là không giới hạn.
 */
export function attemptsLeft(
  exam: { exam_mode: string | null; max_attempts: number | null },
  submitted: number
): number | null {
  if (exam.exam_mode === 'practice') return null
  const max = exam.max_attempts ?? 1
  if (max <= 0) return null
  return Math.max(0, max - submitted)
}
