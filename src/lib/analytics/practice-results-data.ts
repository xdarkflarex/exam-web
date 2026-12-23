/**
 * Tải dữ liệu cho `/admin/practice-results`. Phần TÍNH nằm ở
 * `practice-results.ts` (có test); file này chỉ đọc database.
 *
 * PHÂN TRANG LÀ BẮT BUỘC. PostgREST của Supabase trả tối đa 1000 dòng mỗi câu
 * truy vấn và CẮT IM LẶNG phần còn lại — không lỗi, không cảnh báo. Ôn tập cho
 * làm lại tuỳ ý nên số lượt tăng nhanh: một lớp 40 em × 10 đề × vài lượt là đã
 * vượt 1000. Không phân trang thì trang này sẽ báo "chưa làm" cho những em đã
 * làm, đúng lúc người ta bắt đầu tin vào nó.
 *
 * Quyền: đọc bằng session của người đang xem, RLS quyết định thấy gì — admin
 * thấy hết, giáo viên thấy phần RLS cho phép. Giống `/admin/students`.
 */

import { createClient } from '@/lib/supabase/client'
import { fetchAll, mapLimit } from './fetch-all'
import type { PracticeAttemptRow } from './practice-results'

export interface PracticeExam {
  id: string
  title: string
  /** `simulation` = đề thi mà học sinh chọn làm Ôn tập (20261225). */
  exam_mode: string
  grade: number | null
  is_published: boolean | null
  created_at: string | null
}

export interface PracticeStudent {
  id: string
  full_name: string | null
  email: string | null
  class_id: string | null
}

export interface PracticeClass {
  id: string
  name: string
  grade: number | null
}

export interface PracticeResultsData {
  exams: PracticeExam[]
  attempts: PracticeAttemptRow[]
  students: PracticeStudent[]
  classes: PracticeClass[]
  /** attemptId → số câu đã trả lời, chỉ cho lượt đang làm dở. */
  answeredCounts: Map<string, number>
  warnings: string[]
}

export async function fetchPracticeResultsData(): Promise<PracticeResultsData> {
  const supabase = createClient()
  const warnings: string[] = []

  const [allExams, attempts, students, classesRes] = await Promise.all([
    fetchAll<PracticeExam>((from, to) =>
      supabase
        .from('exams')
        .select('id, title, exam_mode, grade, is_published, created_at')
        .in('exam_mode', ['practice', 'simulation'])
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to)
    ),
    // Lọc theo cách làm của LƯỢT, không theo loại đề: từ 20261225 đề thi cũng làm được ở
    // chế độ Ôn tập.
    fetchAll<PracticeAttemptRow>((from, to) =>
      supabase
        .from('exam_attempts')
        .select('id, exam_id, student_id, status, score, total_questions, correct_answers, start_time, submit_time')
        .eq('attempt_mode', 'practice')
        .order('id')
        .range(from, to)
    ),
    fetchAll<PracticeStudent>((from, to) =>
      supabase
        .from('profiles')
        .select('id, full_name, email, class_id')
        .eq('role', 'student')
        .eq('is_guest', false)
        .order('id')
        .range(from, to)
    ),
    supabase.from('classes').select('id, name, grade').order('name'),
  ])

  if (classesRes.error) {
    // Không chặn cả trang vì danh sách lớp: chỉ mất bộ lọc theo lớp.
    warnings.push('Không đọc được danh sách lớp — bộ lọc theo lớp tạm thời không dùng được.')
  }

  // Đề chỉ ôn tập thì luôn liệt kê (kể cả chưa ai làm); đề thi chỉ hiện khi đã có lượt Ôn tập,
  // không thì 30 đề trường chen kín danh sách mà không có số nào.
  const practisedIds = new Set(attempts.map((attempt) => attempt.exam_id))
  const exams = allExams.filter((exam) => exam.exam_mode === 'practice' || practisedIds.has(exam.id))

  // Lượt đang làm dở: đếm số câu đã tự lưu. Đếm bằng `head: true` nên không kéo
  // nội dung bài làm nào về trình duyệt.
  const open = attempts.filter((attempt) => attempt.status === 'in_progress')
  const answeredCounts = new Map<string, number>()
  let countFailed = false
  await mapLimit(open, 8, async (attempt) => {
    const { count, error } = await supabase
      .from('student_answers')
      .select('id', { count: 'exact', head: true })
      .eq('attempt_id', attempt.id)
    if (error) countFailed = true
    else answeredCounts.set(attempt.id, count ?? 0)
  })
  if (countFailed) {
    warnings.push('Không đếm được số câu đã làm của vài lượt đang dở — các lượt đó hiện 0 câu.')
  }

  return {
    exams,
    attempts,
    students,
    classes: (classesRes.data ?? []) as PracticeClass[],
    answeredCounts,
    warnings,
  }
}
