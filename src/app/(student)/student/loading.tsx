import PageSkeleton from '@/components/fragma/PageSkeleton'

/** Hiện ngay khi bấm sang trang khác, trong lúc middleware còn kiểm tra phiên. */
export default function StudentLoading() {
  return <PageSkeleton label="Đang mở trang..." />
}
