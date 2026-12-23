/**
 * Danh sách đề thi của học sinh, chung cho Thi thử và Ôn tập (20261225).
 *
 * `?loai=on-tap` mở sẵn bộ lọc "Đề chỉ ôn tập" — đường dẫn `/student/practice` cũ chuyển
 * về đây với tham số đó.
 */

import AssessmentListPage from '@/components/student/AssessmentListPage'

export default async function ExamsPage({
  searchParams,
}: {
  searchParams: Promise<{ loai?: string }>
}) {
  const { loai } = await searchParams
  return <AssessmentListPage initialKind={loai === 'on-tap' ? 'on-tap' : loai === 'thi' ? 'thi' : 'all'} />
}
