import { redirect } from 'next/navigation'

/**
 * Trang Ôn tập riêng đã gộp vào danh sách Đề thi (20261225). Giữ đường dẫn cho link cũ và
 * trang đã đánh dấu của học sinh.
 */
export default function PracticeExamsPage() {
  redirect('/student/exams?loai=on-tap')
}
