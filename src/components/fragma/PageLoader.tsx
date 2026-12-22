/**
 * Màn chờ cả trang: một đoạn sáng lướt trên trục số, kèm một câu nói đang chờ gì.
 *
 * Dùng khi CHƯA BIẾT trang sắp hiện ra trông thế nào (vào bài làm, mở đề, chuyển
 * trang quản trị). Trang đã biết trước bố cục (danh sách đề, bài tập, lịch sử)
 * thì dùng `PageSkeleton` để nội dung hiện đúng chỗ, không giật.
 *
 * Phỏng theo "Line Pass" của Fragma UI (MIT, xem LICENSE.txt cùng thư mục).
 */

import './fragma.css'

export function AxisLoader({ className = '' }: { className?: string }) {
  return (
    <span className={`fg-axis block ${className}`} aria-hidden="true">
      <i />
    </span>
  )
}

interface PageLoaderProps {
  label?: string
  /** Chiều cao và nền của khung ngoài. Mặc định chiếm cả màn hình. */
  className?: string
}

export default function PageLoader({
  label = 'Đang tải...',
  className = 'min-h-screen',
}: PageLoaderProps) {
  return (
    <div className={`flex items-center justify-center p-4 ${className}`}>
      <div role="status" aria-live="polite" className="fg-wait flex flex-col items-center gap-4 text-center">
        <AxisLoader />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">{label}</p>
      </div>
    </div>
  )
}
