'use client'

/**
 * Nhóm chọn một trong vài mục, nền đang chọn TRƯỢT sang mục mới.
 *
 * Bên dưới là radio thật, nên có sẵn phím mũi tên, Tab chỉ dừng một lần, và
 * trình đọc màn hình đọc "2 trên 4". Nhãn rộng hẹp tuỳ ý: vị trí nền được đo
 * rồi ghi thẳng vào style của khung, không đi qua state nên không render thừa.
 *
 * Không dùng trong màn đang làm bài: ở đó ba nút phần thi là `tablist` có panel
 * riêng (`ExamRunner`), và không thêm chuyển động lúc các em làm bài.
 *
 * Phỏng theo "Sliding Tabs" của Fragma UI (MIT, xem LICENSE.txt cùng thư mục).
 */

import { useEffect, useId, useLayoutEffect, useRef, type ComponentType } from 'react'
import './fragma.css'

export interface SlidingTabOption<T extends string> {
  value: T
  label: string
  icon?: ComponentType<{ className?: string }>
}

interface SlidingTabsProps<T extends string> {
  /** Tên nhóm cho trình đọc màn hình. */
  label: string
  options: readonly SlidingTabOption<T>[]
  value: T
  onChange: (value: T) => void
  /** Ẩn icon dưới `sm` khi hàng thẻ chật trên điện thoại. */
  hideIconsOnMobile?: boolean
  className?: string
}

/** Server không đo được gì; `useLayoutEffect` ở đó chỉ sinh cảnh báo. */
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

function measure(root: HTMLElement) {
  const active = root.querySelector<HTMLElement>('.fg-tab:has(input:checked)')
  if (!active || active.offsetWidth === 0) return
  root.style.setProperty('--fg-x', `${active.offsetLeft}px`)
  root.style.setProperty('--fg-w', `${active.offsetWidth}px`)
  root.dataset.measured = ''
}

/** Đưa mục đang chọn vào khung nhìn của RIÊNG hàng thẻ, không cuộn cả trang. */
function revealActive(root: HTMLElement) {
  const active = root.querySelector<HTMLElement>('.fg-tab:has(input:checked)')
  if (!active || root.scrollWidth <= root.clientWidth) return
  root.scrollLeft = active.offsetLeft - (root.clientWidth - active.offsetWidth) / 2
}

export default function SlidingTabs<T extends string>({
  label,
  options,
  value,
  onChange,
  hideIconsOnMobile = false,
  className = '',
}: SlidingTabsProps<T>) {
  const name = useId()
  const rootRef = useRef<HTMLDivElement>(null)

  useClientLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    measure(root)
    revealActive(root)
  }, [value, options])

  // Bề rộng nhãn đổi khi font tải xong hoặc xoay máy. Hiệu ứng trượt chỉ bật sau
  // lần đo đầu, nếu không nền sẽ chạy từ mép trái vào lúc mở trang.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const observer = new ResizeObserver(() => measure(root))
    observer.observe(root)
    for (const tab of root.querySelectorAll('.fg-tab')) observer.observe(tab)
    const frame = requestAnimationFrame(() => {
      root.dataset.animate = ''
    })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [options])

  return (
    <div
      ref={rootRef}
      role="radiogroup"
      aria-label={label}
      className={`fg-tabs scrollbar-hide relative flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-slate-300 bg-[var(--background-card)] p-1 dark:border-slate-600 ${className}`}
    >
      <span className="fg-tabs-thumb" aria-hidden="true" />
      {options.map((option) => {
        const Icon = option.icon
        return (
          <label
            key={option.value}
            className="fg-tab relative inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-teal-700 dark:text-slate-300 dark:hover:text-teal-300 sm:px-4"
          >
            <input
              type="radio"
              name={name}
              // `useId` trong một ranh giới Suspense có thể ra mã khác giữa server và
              // client khi trang mở ở chế độ tối. Tên chỉ để gom nhóm và cả nhóm luôn
              // giữ chung một tên, nên lệch ở đây không đổi hành vi nào.
              suppressHydrationWarning
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="absolute inset-0 m-0 h-full w-full cursor-pointer appearance-none opacity-0"
            />
            {Icon && (
              <Icon className={`h-4 w-4 shrink-0 ${hideIconsOnMobile ? 'hidden sm:block' : ''}`} aria-hidden="true" />
            )}
            {option.label}
          </label>
        )
      })}
    </div>
  )
}
