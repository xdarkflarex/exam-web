/**
 * Tự luyện theo bài (`20261228_lesson_practice`): kiểu dữ liệu và hàm thuần đọc kết quả RPC.
 *
 * Database quyết định ai nhận câu nào và chấm bài. Ở đây chỉ kiểm hình dạng dữ liệu, dựng
 * gói bài nộp và đổi mã lỗi thành câu tiếng Việt.
 */

/** Ít hơn chừng này câu thì không mời luyện: làm vài lần là gặp lại đúng các câu đó. */
export const MIN_PRACTICE_QUESTIONS = 5
/** Trần của RPC `start_lesson_practice`. */
export const PRACTICE_SET_SIZE = 10

export type PracticeQuestionType = 'multiple_choice' | 'true_false' | 'short_answer'

export interface PracticeOption {
  id: string
  content: string
  order_index: number
}

export interface PracticeQuestion {
  id: string
  content: string
  question_type: PracticeQuestionType
  tikz_image_url: string | null
  /** Rỗng với câu trả lời ngắn: nội dung của nó chính là đáp án nên RPC không gửi. */
  answers: PracticeOption[]
}

export interface PracticeDraft {
  selectedAnswer?: string
  /** Khoá là `order_index` của mệnh đề. */
  selectedAnswers?: Record<string, boolean>
  textAnswer?: string
}

export interface PracticeSummary {
  available: number
  last: { correct: number; total: number; finishedAt: string } | null
}

export interface PracticeResult {
  correct: number
  total: number
  byQuestion: Record<string, { isCorrect: boolean; key: (PracticeOption & { is_correct: boolean })[] }>
}

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const TYPES: readonly string[] = ['multiple_choice', 'true_false', 'short_answer']

export function parsePracticeSummary(raw: unknown): PracticeSummary | null {
  if (!isObject(raw) || typeof raw.available !== 'number') return null
  const last = raw.last
  return {
    available: raw.available,
    last:
      isObject(last) && typeof last.correct === 'number' && typeof last.total === 'number' && typeof last.finished_at === 'string'
        ? { correct: last.correct, total: last.total, finishedAt: last.finished_at }
        : null,
  }
}

export function parsePracticeSet(raw: unknown): PracticeQuestion[] | null {
  if (!Array.isArray(raw)) return null
  const ok = raw.every(
    (item) =>
      isObject(item) &&
      typeof item.id === 'string' &&
      typeof item.content === 'string' &&
      TYPES.includes(String(item.question_type)) &&
      Array.isArray(item.answers)
  )
  return ok ? (raw as PracticeQuestion[]) : null
}

export function parsePracticeResult(raw: unknown): PracticeResult | null {
  if (!isObject(raw) || typeof raw.correct !== 'number' || typeof raw.total !== 'number' || !Array.isArray(raw.results)) {
    return null
  }
  const byQuestion: PracticeResult['byQuestion'] = {}
  for (const row of raw.results) {
    if (!isObject(row) || typeof row.question_id !== 'string') return null
    byQuestion[row.question_id] = {
      isCorrect: row.is_correct === true,
      key: Array.isArray(row.key) ? (row.key as PracticeResult['byQuestion'][string]['key']) : [],
    }
  }
  return { correct: raw.correct, total: raw.total, byQuestion }
}

/** Câu Đúng/Sai chỉ coi là đã làm khi đủ mọi mệnh đề: thiếu một ý là máy chấm sai cả câu. */
export function isAnswered(question: PracticeQuestion, draft: PracticeDraft | undefined): boolean {
  if (!draft) return false
  if (question.question_type === 'multiple_choice') return Boolean(draft.selectedAnswer)
  if (question.question_type === 'short_answer') return Boolean(draft.textAnswer?.trim())
  return question.answers.every((option) => typeof draft.selectedAnswers?.[String(option.order_index)] === 'boolean')
}

/** Gửi cả câu bỏ trống, để điểm luôn tính trên đủ bộ câu đã nhận. */
export function toPracticePayload(questions: PracticeQuestion[], drafts: Record<string, PracticeDraft>) {
  return questions.map((question) => {
    const draft = drafts[question.id] ?? {}
    if (question.question_type === 'multiple_choice') {
      return { question_id: question.id, selected_answer: draft.selectedAnswer ?? null }
    }
    if (question.question_type === 'true_false') {
      return { question_id: question.id, selected_answers: draft.selectedAnswers ?? {} }
    }
    return { question_id: question.id, text_answer: draft.textAnswer ?? null }
  })
}

export function describePracticeError(message: string | null | undefined): string {
  if (message?.includes('PRACTICE_SET_CHANGED')) {
    return 'Có câu trong bộ này vừa được thầy dùng cho bài khác. Bấm "Bộ câu khác" để lấy bộ mới.'
  }
  return 'Chưa tải được dữ liệu. Kiểm tra mạng rồi thử lại.'
}
