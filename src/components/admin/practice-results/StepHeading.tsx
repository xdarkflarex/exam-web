import type { ReactNode } from 'react'

/**
 * Tiêu đề bước có số thứ tự: 1 Chọn lớp → 2 Chọn đề → 3 Kết quả. Số nói luôn
 * thứ tự thao tác, nên người lần đầu mở trang không phải đoán bắt đầu từ đâu.
 */
export default function StepHeading({
  step,
  id,
  children,
  hint,
}: {
  step: number
  id: string
  children: ReactNode
  hint?: ReactNode
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span
        aria-hidden="true"
        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-700 font-baloo text-sm font-bold text-white dark:bg-teal-400 dark:text-teal-950"
      >
        {step}
      </span>
      <div className="min-w-0">
        <h2 id={id} className="font-baloo text-lg font-bold leading-7 text-slate-800 dark:text-slate-100">
          {children}
        </h2>
        {hint && <p className="text-sm text-slate-600 dark:text-slate-400">{hint}</p>}
      </div>
    </div>
  )
}
