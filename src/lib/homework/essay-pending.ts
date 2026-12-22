import type { SupabaseClient } from '@supabase/supabase-js'

/** Trần mỗi lượt của PostgREST: vượt là bị cắt im lặng, nên phải lật trang. */
const PAGE_SIZE = 1000

/**
 * Số câu tự luận chờ chấm của từng lượt làm bài, phía ADMIN (RLS của
 * `homework_answers` chỉ mở cho admin; vai trò khác nhận map rỗng).
 *
 * Dùng để không tính câu chưa chấm là câu sai: `homework_attempts.correct_answers`
 * chưa đếm chúng, còn `answered_questions` thì có.
 *
 * Lỗi đọc trả map rỗng thay vì ném: đây là số liệu phụ, không đáng làm hỏng cả
 * trang thống kê.
 */
export async function fetchPendingEssayCounts(
  supabase: SupabaseClient,
  filter: { assignmentIds?: string[]; studentId?: string } = {},
): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  if (filter.assignmentIds?.length === 0) return counts

  for (let from = 0; ; from += PAGE_SIZE) {
    let query = supabase
      .from('homework_answers')
      .select('id, attempt_id, homework_attempts!inner(assignment_id, student_id)')
      .eq('grading_status', 'pending')
    if (filter.assignmentIds) query = query.in('homework_attempts.assignment_id', filter.assignmentIds)
    if (filter.studentId) query = query.eq('homework_attempts.student_id', filter.studentId)
    const { data, error } = await query.order('id').range(from, from + PAGE_SIZE - 1)
    if (error) {
      console.error('Đếm câu tự luận chờ chấm:', error.message)
      return new Map()
    }
    for (const row of data ?? []) {
      const attemptId = String(row.attempt_id)
      counts.set(attemptId, (counts.get(attemptId) ?? 0) + 1)
    }
    if (!data || data.length < PAGE_SIZE) return counts
  }
}
