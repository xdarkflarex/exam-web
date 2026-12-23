import { createClient } from '@/lib/supabase/client'

/**
 * Học sinh này có thấy mục Bài tập về nhà không.
 *
 * Bài tập về nhà dành cho các lớp học thêm: em có lớp thì thấy. Em không có lớp vẫn thấy
 * nếu ĐÃ được giao bài riêng — giấu bài đã giao là làm mất bài của em đó.
 *
 * Đây chỉ là ẩn/hiện lối vào, không phải quyền: quyền đọc bài nằm ở RLS và các RPC bài
 * tập. Vì vậy truy vấn lỗi thì cho hiện, không giấu.
 */
export async function canSeeHomework(studentId: string, classId: string | null): Promise<boolean> {
  if (classId) return true
  const supabase = createClient()
  const { count, error } = await supabase
    .from('homework_assignment_recipients')
    .select('assignment_id', { count: 'exact', head: true })
    .eq('student_id', studentId)
  if (error) {
    console.error('Kiểm tra bài tập được giao:', error.message)
    return true
  }
  return (count ?? 0) > 0
}
