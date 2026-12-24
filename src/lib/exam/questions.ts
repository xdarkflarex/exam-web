import { createClient } from '@/lib/supabase/client'
import { describeAttemptLoadError } from '@/lib/exam/attempt-errors'
import { readAttemptMode, type AttemptMode } from '@/lib/exam/attempt-mode'
import { displayPartNumber } from '@/lib/exam/parts'
import type { Answer, ExamData, ExamMeta, Question } from '@/types'

interface ExamAttemptQuestionBundleExam {
  id: string
  title: string
  duration: number
  subject: string
  /** LOẠI ĐỀ. Muốn biết lượt này đang làm kiểu gì thì dùng `bundleAttemptMode`. */
  exam_mode: string
}

interface ExamAttemptQuestionBundleAttempt {
  id: string
  /** Cách làm của lượt này (20261225). RPC cũ không có khoá này. */
  attempt_mode?: string | null
  status: string
  grading_status: string
  total_questions: number | null
  correct_answers: number | null
  score: number | null
  pending_grading_count: number
  objective_points: number | null
  essay_points: number | null
  earned_points: number | null
  max_points: number | null
  start_time: string
  submit_time: string | null
  result_released: boolean
  answer_key_revealed: boolean
  /** Đề cho xem đáp án, nhưng người xem chưa có tài khoản (20261227). RPC cũ không có khoá này. */
  answers_need_account?: boolean
}

export interface ExamAttemptStudentAnswerRow {
  id: string
  question_id: string
  selected_answer: string | null
  selected_answers: Record<string, boolean> | null
  text_answer: string | null
  is_correct: boolean | null
  score: number | null
  max_score: number | null
  grading_status: string | null
  grading_feedback: string | null
  grading_confidence: number | null
  grading_rubric_version: number | null
  answer_hash: string | null
}

export interface ExamAttemptQuestionRow {
  id: string
  content: string
  question_type: Question['question_type']
  part_number: number
  order_in_part: number
  tikz_image_url: string | null
  explanation: string | null
  solution: string | null
  /** Hình minh hoạ lời giải (20261215). Chưa được xem lời giải thì null; RPC cũ không có khoá. */
  solution_tikz_image_url?: string | null
  solution_tikz_image_url_2?: string | null
  answers: Answer[]
}

export interface ExamAttemptQuestionBundle {
  exam: ExamAttemptQuestionBundleExam
  attempt: ExamAttemptQuestionBundleAttempt
  questions: ExamAttemptQuestionRow[]
  student_answers: ExamAttemptStudentAnswerRow[]
}

/**
 * Chế độ của lượt làm. Database chưa nạp 20261225 thì mỗi đề chỉ có một chế độ, nên
 * loại đề chính là chế độ của lượt.
 */
export function bundleAttemptMode(bundle: ExamAttemptQuestionBundle): AttemptMode | null {
  return readAttemptMode(bundle.attempt.attempt_mode) ?? readAttemptMode(bundle.exam.exam_mode)
}

export async function getExamAttemptQuestionBundle(attemptId: string): Promise<{
  bundle: ExamAttemptQuestionBundle | null
  error: string | null
}> {
  const supabase = createClient()

  try {
    const { data, error } = await supabase.rpc('get_exam_attempt_questions', {
      p_attempt_id: attemptId,
    })

    if (error) {
      return { bundle: null, error: error.message }
    }

    const bundle = data as unknown as ExamAttemptQuestionBundle | null
    if (
      !bundle?.exam ||
      !bundle.attempt ||
      bundle.attempt.id !== attemptId ||
      !Array.isArray(bundle.questions) ||
      !Array.isArray(bundle.student_answers)
    ) {
      return { bundle: null, error: 'Dữ liệu đề thi không hợp lệ' }
    }

    return { bundle, error: null }
  } catch {
    return { bundle: null, error: 'Lỗi kết nối' }
  }
}

export interface GuestLinkResultBundle extends ExamAttemptQuestionBundle {
  guest: {
    name: string | null
    label: string | null
    kind: 'teacher' | 'self'
  }
}

/**
 * Kết quả xem bằng link của khách (`get_guest_link_result`, 20261213). Ai có
 * token cũng gọi được, kể cả chưa đăng nhập; RPC chỉ trả khi bài đã nộp và áp
 * đúng luật công bố điểm / đáp án như `get_exam_attempt_questions`.
 */
export async function getGuestLinkResultBundle(token: string): Promise<{
  bundle: GuestLinkResultBundle | null
  error: string | null
}> {
  const supabase = createClient()

  try {
    const { data, error } = await supabase.rpc('get_guest_link_result', { p_token: token })

    if (error) {
      return { bundle: null, error: error.message }
    }

    const bundle = data as unknown as GuestLinkResultBundle | null
    if (
      !bundle?.exam ||
      !bundle.attempt ||
      typeof bundle.attempt.id !== 'string' ||
      !Array.isArray(bundle.questions) ||
      !Array.isArray(bundle.student_answers) ||
      !bundle.guest
    ) {
      return { bundle: null, error: 'Dữ liệu kết quả không hợp lệ' }
    }

    return { bundle, error: null }
  } catch {
    return { bundle: null, error: 'Lỗi kết nối' }
  }
}

/**
 * Tải đề theo attempt đã được RPC xác thực.
 * RPC là nơi quyết định có trả đáp án/lời giải hay không theo mode và trạng thái.
 */
export async function getExamQuestionsForStudent(attemptId: string): Promise<{
  examData: ExamData | null
  attemptMode: AttemptMode | null
  error: string | null
}> {
  const { bundle, error } = await getExamAttemptQuestionBundle(attemptId)
  if (error || !bundle) {
    return {
      examData: null,
      attemptMode: null,
      error: error ? describeAttemptLoadError(error) : 'Không thể tải câu hỏi',
    }
  }

  if (bundle.questions.length === 0) {
    return { examData: null, attemptMode: bundleAttemptMode(bundle), error: 'Đề thi chưa có câu hỏi' }
  }

  const examMeta: ExamMeta = {
    title: bundle.exam.title,
    duration: bundle.exam.duration,
    subject: bundle.exam.subject,
  }
  const part1: Question[] = []
  const part2: Question[] = []
  const part3: Question[] = []
  const part4: Question[] = []

  const sortedQuestions = [...bundle.questions].sort((left, right) => {
    const partDifference = left.part_number - right.part_number
    return partDifference !== 0
      ? partDifference
      : left.order_in_part - right.order_in_part
  })

  for (const row of sortedQuestions) {
    const answers = [...(row.answers || [])].sort(
      (left, right) => left.order_index - right.order_index
    )
    const partNumber = displayPartNumber(row.question_type, row.part_number)
    const question: Question = {
      id: row.id,
      content: row.content,
      question_type: row.question_type,
      explanation: row.explanation ?? row.solution ?? undefined,
      part_number: partNumber,
      order_in_part: row.order_in_part,
      tikz_image_url: row.tikz_image_url ?? undefined,
      answers: row.question_type === 'essay' ? undefined : answers,
    }

    if (partNumber === 1) {
      part1.push(question)
    } else if (partNumber === 2) {
      part2.push(question)
    } else if (partNumber === 3) {
      part3.push(question)
    } else if (partNumber === 4) {
      part4.push(question)
    }
  }

  return {
    examData: { part1, part2, part3, part4, examMeta },
    attemptMode: bundleAttemptMode(bundle),
    error: null,
  }
}
