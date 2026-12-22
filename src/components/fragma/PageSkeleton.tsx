/**
 * Khung chờ của các trang có đầu trang + danh sách: Hôm nay, Bài tập, Ôn tập,
 * Thi thử, Lịch sử, Phân tích.
 *
 * Trước đây các trang này hiện một vòng xoay giữa màn hình rồi cả trang bật ra
 * cùng lúc. Khung chờ giữ đúng chỗ của đầu trang và các thẻ, nên lúc dữ liệu về
 * mắt không phải tìm lại từ đầu (NT8: không xê dịch bố cục).
 *
 * Khối giả KHÔNG mang số liệu, kể cả số 0: số chưa tải là chưa biết, không phải
 * bằng không. Cả khung là `aria-hidden`; trình đọc màn hình chỉ nghe `label`.
 *
 * Phỏng theo "Story Skeleton" của Fragma UI (MIT, xem LICENSE.txt cùng thư mục).
 */

import './fragma.css'

interface PageSkeletonProps {
  label: string
  /** Cột phải của đầu trang: hàng chip, hoặc vòng tiến độ. */
  aside?: 'chips' | 'ring' | 'none'
  /** Có hàng tìm kiếm / thẻ chuyển ở dưới đầu trang hay không. */
  toolbar?: boolean
  rows?: number
  /** Trùng bề rộng của trang thật, nếu không nội dung sẽ nhảy ngang. */
  width?: 'max-w-4xl' | 'max-w-5xl' | 'max-w-6xl'
}

function Bone({ className }: { className: string }) {
  return <span className={`fg-bone ${className}`} />
}

export default function PageSkeleton({
  label,
  aside = 'chips',
  toolbar = false,
  rows = 3,
  width = 'max-w-4xl',
}: PageSkeletonProps) {
  return (
    <main className="min-h-screen p-4 lg:p-6">
      <p role="status" aria-live="polite" className="sr-only">
        {label}
      </p>
      <div aria-hidden="true" className={`fg-wait mx-auto ${width}`}>
        <div className="fg-skeleton bento-tile-lead paper-grid ruler-edge mb-6">
          <div className="flex flex-col gap-5 p-5 pt-8 sm:p-6 sm:pt-9 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 flex-1">
              <Bone className="h-3 w-24" />
              <Bone className="mt-3 h-9 w-56 max-w-full" />
              <Bone className="mt-4 h-4 w-80 max-w-full" />
            </div>
            {aside === 'chips' && (
              <div className="flex flex-wrap gap-2">
                <Bone className="h-10 w-20 rounded-xl" />
                <Bone className="h-10 w-28 rounded-xl" />
                <Bone className="h-10 w-28 rounded-xl" />
              </div>
            )}
            {aside === 'ring' && (
              <span className="block h-24 w-24 shrink-0 self-center rounded-full border-8 border-slate-300/70 dark:border-slate-600/60" />
            )}
          </div>
        </div>

        {toolbar && (
          <div className="mb-6 flex flex-col gap-3 sm:flex-row">
            <Bone className="h-11 flex-1 rounded-xl" />
            <Bone className="h-11 w-full rounded-2xl sm:w-72" />
          </div>
        )}

        <div className="space-y-3">
          {Array.from({ length: rows }, (_, index) => (
            <div key={index} className="fg-skeleton bento-tile p-4 sm:p-5">
              <div className="flex items-center gap-5">
                <div className="min-w-0 flex-1">
                  <Bone className="h-5 w-3/5" />
                  <Bone className="mt-3 h-3.5 w-11/12" />
                  <div className="mt-4 flex gap-2">
                    <Bone className="h-6 w-20 rounded-md" />
                    <Bone className="h-6 w-16 rounded-md" />
                  </div>
                </div>
                <div className="hidden w-32 shrink-0 flex-col items-center gap-3 sm:flex">
                  <span className="block h-14 w-14 rounded-full border-[6px] border-slate-300/70 dark:border-slate-600/60" />
                  <Bone className="h-9 w-full rounded-xl" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  )
}
