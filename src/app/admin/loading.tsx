import PageLoader from '@/components/fragma/PageLoader'

/** Hiện ngay khi bấm sang trang khác, trong lúc middleware còn kiểm tra phiên. */
export default function AdminLoading() {
  return <PageLoader label="Đang mở trang..." className="min-h-[70vh]" />
}
