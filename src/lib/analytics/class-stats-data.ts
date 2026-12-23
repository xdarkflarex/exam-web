/**
 * Đọc dữ liệu cho Thống kê, Báo cáo và dải số ở trang Tổng quan. Phần TÍNH nằm
 * ở `class-stats.ts` (có test).
 *
 * - Đọc bằng session của người đang xem, RLS quyết định thấy gì: admin thấy hết,
 *   giáo viên chỉ thấy lớp mình (`classes.teacher_id`).
 * - Mọi bảng tăng theo thời gian đều đọc qua `fetchAll` (xem lý do ở đó).
 * - Khách dùng thử (`is_guest`) và tài khoản không phải học sinh bị loại từ danh
 *   sách học sinh, nên lượt làm của họ tự rơi ra khỏi mọi con số.
 * - KHÔNG tải nội dung bài làm: chỉ cần biết câu đó có được trả lời hay không.
 */

import { createClient } from '@/lib/supabase/client'
import { chunk, fetchAll, mapLimit } from './fetch-all'
import type {
  HomeworkAssignment,
  HomeworkAttempt,
  HomeworkRecipient,
  StatsAnswer,
  StatsAttempt,
  StatsExam,
  StatsMode,
  StatsStudent,
} from './class-stats'

export interface StatsClass {
  id: string
  name: string
  grade: number | null
}

export interface StatsScope {
  isSystemAdmin: boolean
  classes: StatsClass[]
  students: StatsStudent[]
  exams: StatsExam[]
  attempts: StatsAttempt[]
  homework: {
    assignments: HomeworkAssignment[]
    recipients: HomeworkRecipient[]
    attempts: HomeworkAttempt[]
  } | null
  warnings: string[]
  loadedAt: number
}

const MODES: StatsMode[] = ['simulation', 'practice']
/** Khoảng 40 lượt × 22–40 câu là vừa một trang 1000 dòng, và URL chưa dài quá. */
const ATTEMPTS_PER_REQUEST = 40
const IDS_PER_REQUEST = 100

interface ProfileRow {
  id: string
  full_name: string | null
  email: string | null
  class_id: string | null
}

interface ExamRow {
  id: string
  title: string | null
  exam_mode: string
  grade: number | null
  duration: number | null
  passing_score: number | null
  is_published: boolean | null
  created_at: string | null
}

interface AttemptRow {
  id: string
  exam_id: string
  student_id: string
  attempt_mode: string
  status: string
  score: number | null
  grading_status: string | null
  pending_grading_count: number | null
  total_questions: number | null
  correct_answers: number | null
  start_time: string | null
  submit_time: string | null
}

export async function fetchStatsScope(options: { homework?: boolean } = {}): Promise<StatsScope> {
  const supabase = createClient()
  const warnings: string[] = []

  const { data: authData } = await supabase.auth.getUser()
  const userId = authData.user?.id
  if (!userId) throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.')

  const { data: actor, error: actorError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .single()
  if (actorError) throw new Error('Không đọc được quyền của tài khoản.')
  if (actor.role !== 'admin' && actor.role !== 'teacher') {
    throw new Error('Tài khoản này không có quyền xem thống kê.')
  }
  const isSystemAdmin = actor.role === 'admin'

  let classQuery = supabase.from('classes').select('id, name, grade').order('name')
  if (!isSystemAdmin) classQuery = classQuery.eq('teacher_id', userId)
  const classRes = await classQuery
  if (classRes.error) throw new Error('Không đọc được danh sách lớp.')
  const classes = (classRes.data ?? []) as StatsClass[]
  const classIds = classes.map((item) => item.id)
  const className = new Map(classes.map((item) => [item.id, item.name]))

  const [profiles, exams, attemptRows] = await Promise.all([
    !isSystemAdmin && classIds.length === 0
      ? Promise.resolve([] as ProfileRow[])
      : fetchAll<ProfileRow>((from, to) => {
          let query = supabase
            .from('profiles')
            .select('id, full_name, email, class_id')
            .eq('role', 'student')
            .eq('is_guest', false)
          if (!isSystemAdmin) query = query.in('class_id', classIds)
          return query.order('id').range(from, to)
        }),
    fetchAll<ExamRow>((from, to) =>
      supabase
        .from('exams')
        .select('id, title, exam_mode, grade, duration, passing_score, is_published, created_at')
        .in('exam_mode', MODES)
        .order('id')
        .range(from, to)
    ),
    fetchAll<AttemptRow>((from, to) =>
      supabase
        .from('exam_attempts')
        .select(
          'id, exam_id, student_id, attempt_mode, status, score, grading_status, pending_grading_count, total_questions, correct_answers, start_time, submit_time'
        )
        .order('id')
        .range(from, to)
    ),
  ])

  const students: StatsStudent[] = profiles.map((row) => ({
    id: row.id,
    name: row.full_name?.trim() || row.email || 'Học sinh chưa đặt tên',
    email: row.email,
    classId: row.class_id,
    className: row.class_id ? (className.get(row.class_id) ?? null) : null,
  }))
  const studentIds = new Set(students.map((student) => student.id))

  const examById = new Map<string, StatsExam>(
    exams.map((row) => [
      row.id,
      {
        id: row.id,
        title: row.title?.trim() || 'Đề chưa đặt tên',
        mode: row.exam_mode as StatsMode,
        grade: row.grade,
        durationMinutes: row.duration,
        passingScore: row.passing_score,
        isPublished: Boolean(row.is_published),
        createdAt: row.created_at,
      },
    ])
  )

  const attempts: StatsAttempt[] = []
  for (const row of attemptRows) {
    const exam = examById.get(row.exam_id)
    if (!exam || !studentIds.has(row.student_id)) continue
    attempts.push({
      id: row.id,
      examId: row.exam_id,
      studentId: row.student_id,
      mode: row.attempt_mode === 'practice' ? 'practice' : 'simulation',
      status: row.status,
      score: row.score === null ? null : Number(row.score),
      gradingStatus: row.grading_status,
      pendingEssays: row.pending_grading_count ?? 0,
      totalQuestions: row.total_questions ?? 0,
      correctAnswers: row.correct_answers ?? 0,
      startedAt: row.start_time,
      submittedAt: row.submit_time,
    })
  }

  return {
    isSystemAdmin,
    classes,
    students,
    exams: [...examById.values()],
    attempts,
    homework: options.homework ? await fetchHomework(warnings) : null,
    warnings,
    loadedAt: Date.now(),
  }
}

/** Hỏng phần này thì các tab của đề vẫn dùng được, nên chỉ cảnh báo chứ không ném lỗi. */
async function fetchHomework(warnings: string[]): Promise<StatsScope['homework']> {
  const supabase = createClient()
  try {
    const [assignments, recipients, attempts] = await Promise.all([
      fetchAll<{ id: string; homework_id: string; title: string | null; deadline: string | null; created_at: string | null }>(
        (from, to) =>
          supabase
            .from('homework_assignments')
            .select('id, homework_id, title, deadline, created_at')
            .neq('status', 'draft')
            .order('id')
            .range(from, to)
      ),
      fetchAll<{ assignment_id: string; class_id: string | null; student_id: string | null }>((from, to) =>
        supabase
          .from('homework_assignment_recipients')
          .select('assignment_id, class_id, student_id')
          .order('id')
          .range(from, to)
      ),
      fetchAll<{
        assignment_id: string
        student_id: string
        status: string
        score: number | null
        submitted_at: string | null
      }>((from, to) =>
        supabase
          .from('homework_attempts')
          .select('assignment_id, student_id, status, score, submitted_at')
          .order('id')
          .range(from, to)
      ),
    ])
    return {
      assignments: assignments.map((row) => ({
        id: row.id,
        homeworkId: row.homework_id,
        title: row.title?.trim() || 'Bài tập chưa đặt tên',
        deadline: row.deadline,
        createdAt: row.created_at,
      })),
      recipients: recipients.map((row) => ({
        assignmentId: row.assignment_id,
        classId: row.class_id,
        studentId: row.student_id,
      })),
      attempts: attempts.map((row) => ({
        assignmentId: row.assignment_id,
        studentId: row.student_id,
        status: row.status,
        score: row.score === null ? null : Number(row.score),
        submittedAt: row.submitted_at,
      })),
    }
  } catch {
    warnings.push('Không đọc được dữ liệu bài tập về nhà. Các tab còn lại không bị ảnh hưởng.')
    return null
  }
}

interface AnswerRow {
  attempt_id: string
  question_id: string
  question_type: string
  is_correct: boolean | null
  score: number | null
  max_score: number | null
  grading_status: string | null
  selected_answer: string | null
  selected_answers: unknown
}

function hasChoices(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0
  if (value && typeof value === 'object') return Object.keys(value).length > 0
  return false
}

function creditOf(row: AnswerRow): number | null {
  if (row.grading_status === 'pending_review' || row.grading_status === 'failed') return null
  if (row.is_correct === true) return 1
  const max = row.max_score === null ? 0 : Number(row.max_score)
  if (row.score !== null && max > 0) return Math.min(1, Math.max(0, Number(row.score) / max))
  return row.is_correct === false ? 0 : null
}

/**
 * Câu trả lời của các lượt chỉ định, đã rút gọn.
 *
 * Bài làm dạng chữ (tự luận, trả lời ngắn) KHÔNG tải về: truy vấn thứ hai chỉ
 * hỏi "câu nào có chữ" và nhận lại mã câu.
 */
export async function fetchAnswers(attemptIds: readonly string[]): Promise<StatsAnswer[]> {
  if (attemptIds.length === 0) return []
  const supabase = createClient()
  const pages = await mapLimit(chunk(attemptIds, ATTEMPTS_PER_REQUEST), 4, async (ids) => {
    const [rows, written] = await Promise.all([
      fetchAll<AnswerRow>((from, to) =>
        supabase
          .from('student_answers')
          .select(
            'attempt_id, question_id, question_type, is_correct, score, max_score, grading_status, selected_answer, selected_answers'
          )
          .in('attempt_id', ids)
          .order('id')
          .range(from, to)
      ),
      fetchAll<{ attempt_id: string; question_id: string }>((from, to) =>
        supabase
          .from('student_answers')
          .select('attempt_id, question_id')
          .in('attempt_id', ids)
          .not('text_answer', 'is', null)
          .neq('text_answer', '')
          .order('id')
          .range(from, to)
      ),
    ])
    const hasText = new Set(written.map((row) => `${row.attempt_id}:${row.question_id}`))
    return rows.map<StatsAnswer>((row) => ({
      attemptId: row.attempt_id,
      questionId: row.question_id,
      type: row.question_type,
      credit: creditOf(row),
      answered:
        Boolean(row.selected_answer) ||
        hasChoices(row.selected_answers) ||
        hasText.has(`${row.attempt_id}:${row.question_id}`),
    }))
  })
  return pages.flat()
}

/**
 * Câu hỏi → chương, theo CÂY CŨ (`question_taxonomy`).
 *
 * Không dùng `question_knowledge_links`: bảng đó mới nối được một câu nên phần
 * "kiến thức cần củng cố" trước đây luôn trống. Bỏ các chương `sgk-*` vì đó là
 * cây của trang Lý thuyết, không phải của ngân hàng câu hỏi.
 */
export async function fetchQuestionTopics(
  questionIds: readonly string[]
): Promise<Map<string, { id: string; name: string }>> {
  const result = new Map<string, { id: string; name: string }>()
  if (questionIds.length === 0) return result
  const supabase = createClient()

  const categories = await fetchAll<{ id: string; topic_id: string; name: string }>((from, to) =>
    supabase.from('categories').select('id, topic_id, name').order('id').range(from, to)
  )
  const nameOf = new Map(
    categories
      .filter((row) => !row.id.startsWith('sgk-') && !row.topic_id.startsWith('sgk-'))
      .map((row) => [row.id, row.name])
  )

  const pages = await mapLimit(chunk(questionIds, IDS_PER_REQUEST), 4, (ids) =>
    fetchAll<{ question_id: string; category_id: string | null }>((from, to) =>
      supabase
        .from('question_taxonomy')
        .select('question_id, category_id')
        .in('question_id', ids)
        .order('question_id')
        .range(from, to)
    )
  )
  for (const row of pages.flat()) {
    const name = row.category_id ? nameOf.get(row.category_id) : undefined
    if (row.category_id && name) result.set(row.question_id, { id: row.category_id, name })
  }
  return result
}

/** Nội dung vài câu để hiện đề bài; chỉ gọi cho danh sách ngắn. */
export async function fetchQuestionContents(questionIds: readonly string[]): Promise<Map<string, string>> {
  if (questionIds.length === 0) return new Map()
  const { data, error } = await createClient()
    .from('questions')
    .select('id, content')
    .in('id', [...questionIds])
  if (error) throw new Error(error.message)
  return new Map(((data ?? []) as Array<{ id: string; content: string }>).map((row) => [row.id, row.content]))
}
