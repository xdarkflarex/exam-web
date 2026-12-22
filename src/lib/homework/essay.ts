/**
 * Phần thuần của tự luận trong bài tập về nhà (migration `20261222_homework_essay`).
 *
 * Không import Supabase hay React: module này chạy được trong `npm test`, ở route
 * server và ở trình duyệt.
 */

/** Trần của `save_homework_essay_answer`. */
export const HOMEWORK_ESSAY_MAX_TEXT = 20000

/** Trần ảnh còn giữ cho một câu, kiểm trong `create_homework_essay_upload`. */
export const HOMEWORK_ESSAY_MAX_PAGES = 12

export type HomeworkEssayGradingStatus = 'pending' | 'graded'

export interface HomeworkEssayError {
  code: string
  status: number
  message: string
}

/**
 * Mã lỗi do RPC raise -> câu cho học sinh đọc và mã HTTP.
 *
 * RPC raise bằng mã tiếng Anh có chủ đích: message gốc của Postgres mang tên bảng,
 * tên ràng buộc, và không được đi ra ngoài.
 */
const ESSAY_ERRORS: Record<string, Omit<HomeworkEssayError, 'code'>> = {
  UNAUTHENTICATED: { status: 401, message: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.' },
  FORBIDDEN: { status: 403, message: 'Bạn không có quyền làm việc này.' },
  HOMEWORK_ATTEMPT_NOT_FOUND: { status: 404, message: 'Không tìm thấy bài làm.' },
  HOMEWORK_ATTEMPT_LOCKED: { status: 409, message: 'Bài đã nộp nên không sửa được nữa.' },
  HOMEWORK_NOT_ACTIVE: { status: 403, message: 'Bài tập đã quá hạn nộp hoặc đã đóng.' },
  HOMEWORK_INCOMPLETE: { status: 409, message: 'Còn câu chưa làm. Hãy làm đủ các câu rồi nộp.' },
  NOT_A_HOMEWORK_ESSAY: { status: 400, message: 'Câu này không nhận bài tự luận.' },
  ESSAY_TEXT_TOO_LONG: { status: 413, message: 'Bài gõ dài quá 20.000 ký tự.' },
  UNSUPPORTED_MIME: { status: 400, message: 'Chỉ nhận ảnh JPEG, PNG hoặc WebP.' },
  IMAGE_TOO_LARGE: { status: 413, message: 'Ảnh vượt quá 3 MB. Hãy chụp lại.' },
  TOO_MANY_PAGES: {
    status: 409,
    message: `Mỗi câu chỉ giữ tối đa ${HOMEWORK_ESSAY_MAX_PAGES} ảnh. Hãy xoá ảnh thừa trước.`,
  },
  TOO_MANY_UPLOADS: {
    status: 409,
    message: 'Câu này đã tải ảnh quá nhiều lần. Bạn gõ phần còn lại vào ô chữ nhé.',
  },
  UPLOAD_NOT_FOUND: { status: 404, message: 'Không tìm thấy ảnh.' },
  UPLOAD_FILE_MISSING: { status: 409, message: 'Ảnh chưa tải lên xong. Hãy thử lại.' },
  HOMEWORK_NOT_SUBMITTED: { status: 409, message: 'Học sinh chưa nộp bài nên chưa chấm được.' },
  INVALID_ESSAY_SCORE: { status: 400, message: 'Điểm phải từ 0 tới điểm tối đa của câu.' },
  ESSAY_ANSWER_NOT_FOUND: { status: 404, message: 'Câu này không có bài làm tự luận.' },
}

/** Dịch lỗi của RPC. Lỗi lạ trả về câu chung, không lộ message gốc. */
export function describeHomeworkEssayError(raw: string | null | undefined): HomeworkEssayError {
  const code = raw?.match(/[A-Z][A-Z_]{4,}/g)?.find((token) => token in ESSAY_ERRORS)
  if (!code) {
    return { code: 'UNKNOWN', status: 500, message: 'Chưa lưu được. Kiểm tra kết nối rồi thử lại.' }
  }
  return { code, ...ESSAY_ERRORS[code] }
}

/**
 * Điểm in sẵn ở đầu đề: "(2 điểm) Tính…", "**(1,5 điểm)** …", "Câu 3 (0,5đ): …".
 *
 * Chỉ nhận khi cụm này nằm ngay đầu câu. Tìm khắp đề sẽ nhặt nhầm "điểm" trong
 * nghĩa hình học ("đi qua 2 điểm A, B").
 */
export function essayScoreFromContent(content: string): number | null {
  // Đề dán từ Word là HTML, đề nhập từ LaTeX là Markdown: bỏ cả thẻ lẫn dấu in đậm.
  const head = content.replace(/<[^>]*>/g, ' ').replace(/[*_\s]+/g, ' ').trim()
  const match = /^(?:(?:Câu|Bài)\s*\d+[.:]?\s*)?[([]\s*(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:điểm|đ)\s*[)\]]/iu.exec(head)
  if (!match) return null
  const value = Number(match[1].replace(',', '.'))
  return value > 0 ? value : null
}

/** 8.75 -> "8,75". */
export function formatPoints(value: number): string {
  return value.toLocaleString('vi-VN', { maximumFractionDigits: 2 })
}

/**
 * Trạng thái một bài CÓ câu tự luận, cho danh sách và trang kết quả.
 *
 * Bài tự luận không dùng "đúng x/y câu": trước khi chấm thì con số đó luôn là 0 và
 * đọc thành "sai hết".
 */
export type EssayHomeworkState =
  | { kind: 'working' }
  | { kind: 'waiting'; pending: number }
  | { kind: 'graded'; score: number | null }

export function essayHomeworkState(attempt: {
  status: string | null
  score: number | null
  essayPending: number
}): EssayHomeworkState {
  if (attempt.status !== 'submitted' && attempt.status !== 'graded') return { kind: 'working' }
  if (attempt.essayPending > 0) return { kind: 'waiting', pending: attempt.essayPending }
  return { kind: 'graded', score: attempt.score }
}

/**
 * Ô nhập điểm khi chấm. Nhận "1,5" lẫn "1.5" và nhận 0, khác `parseScoreInput` của
 * trọng số câu (phải lớn hơn 0). `null` = chưa hợp lệ, chặn lưu.
 */
export function parseEssayScore(raw: string, maxScore: number): number | null {
  const normalized = raw.trim().replace(',', '.')
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null
  const value = Number(normalized)
  return value <= maxScore ? value : null
}
