'use client'

/**
 * Biểu đồ cột soi được từng cột: chọn cột nào thì con số lớn ở trên đổi thành
 * số của cột đó.
 *
 * Con số lớn nằm ngoài biểu đồ, cố định một chỗ, thay cho ô chú thích nổi: trên
 * điện thoại ngón tay che mất ô nổi, còn ở đây vẫn đọc được. Di chuột để xem
 * lướt, bấm để giữ. Cả dãy cột chỉ là MỘT điểm dừng của phím Tab, đi trong dãy
 * bằng phím mũi tên. Mọi số đều có lại ở "Xem dạng bảng".
 *
 * Phỏng theo "Pulse Report" của Fragma UI (MIT, xem LICENSE.txt cùng thư mục).
 */

import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import './fragma.css'

export interface PulseBar {
  key: string
  /** Nhãn ngắn dưới chân cột. */
  shortLabel: string
  /** Nhãn đầy đủ khi cột được chọn. */
  label: string
  value: number
  /** Câu bổ sung khi cột được chọn. */
  detail?: string
}

interface PulseChartProps {
  title: string
  description?: string
  bars: readonly PulseBar[]
  /** Danh từ đi sau con số, ví dụ "lượt nộp". */
  unit: string
  /** Hiện khi chưa chọn cột nào. */
  total: { value: string; caption: string }
  /** `board`: bảng xanh, mỗi trang tối đa một. `card`: ô thường. */
  tone?: 'board' | 'card'
  /** Số nhãn trục ngang nhiều nhất; nhãn cuối cùng luôn được giữ. */
  maxLabels?: number
  aside?: ReactNode
  empty?: ReactNode
  className?: string
}

/** Đỉnh trục chẵn, để vạch giữa cũng là số nguyên. */
function niceMax(value: number): number {
  let scale = 1
  while (value > 10 * scale) scale *= 10
  return ([2, 4, 6, 8, 10].find((step) => step * scale >= value) ?? 10) * scale
}

export default function PulseChart({
  title,
  description,
  bars,
  unit,
  total,
  tone = 'card',
  maxLabels = 6,
  aside,
  empty,
  className = '',
}: PulseChartProps) {
  const titleId = useId()
  const plotRef = useRef<HTMLDivElement>(null)
  const [pinned, setPinned] = useState<string | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)

  const pinnedIndex = bars.findIndex((bar) => bar.key === pinned)
  const active = bars.find((bar) => bar.key === hovered) ?? bars[pinnedIndex] ?? null
  const peak = bars.reduce((max, bar) => Math.max(max, bar.value), 0)
  const top = niceMax(peak)
  const labelStep = Math.max(1, Math.ceil(bars.length / maxLabels))
  const tabStop = pinnedIndex >= 0 ? pinnedIndex : bars.length - 1

  function moveTo(index: number) {
    const next = Math.min(bars.length - 1, Math.max(0, index))
    setPinned(bars[next].key)
    plotRef.current?.querySelectorAll<HTMLButtonElement>('.fg-pulse-col')[next]?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const target =
      event.key === 'ArrowRight' ? index + 1
      : event.key === 'ArrowLeft' ? index - 1
      : event.key === 'Home' ? 0
      : event.key === 'End' ? bars.length - 1
      : null
    if (event.key === 'Escape') setPinned(null)
    if (target === null) return
    event.preventDefault()
    moveTo(target)
  }

  return (
    <section
      aria-labelledby={titleId}
      className={`fg-pulse ${tone === 'board' ? 'fg-pulse-board board rounded-3xl' : 'bento-tile'} flex flex-col p-5 sm:p-6 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id={titleId} className="fg-pulse-ink font-baloo text-lg font-semibold leading-tight">
            {title}
          </h2>
          {description && <p className="fg-pulse-dim mt-1 text-sm">{description}</p>}
        </div>
        {aside}
      </div>

      {peak === 0 ? (
        <div className="fg-pulse-dim flex min-h-52 flex-1 items-center justify-center py-6 text-center text-sm">
          {empty ?? 'Chưa có dữ liệu trong khoảng này.'}
        </div>
      ) : (
        <>
          {/* Cao cố định hai dòng: đổi từ tổng sang một cột không đẩy biểu đồ. */}
          <div className="mt-4 min-h-[5.25rem] sm:min-h-[4.75rem]" aria-live="polite">
            <p className="fg-pulse-ink font-baloo text-4xl font-semibold leading-none">
              {active ? active.value.toLocaleString('vi-VN') : total.value}
              <span className="fg-pulse-dim ml-2 font-sans text-sm font-medium">{unit}</span>
            </p>
            <p className="fg-pulse-dim mt-2 text-sm">
              {active ? (
                <>
                  <span className="fg-pulse-ink font-medium">{active.label}</span>
                  {active.detail && <> · {active.detail}</>}
                </>
              ) : (
                total.caption
              )}
            </p>
          </div>

          <div className="mt-3 flex min-h-50 flex-1 gap-2">
            <div className="fg-pulse-dim mb-5.5 flex flex-col justify-between text-right text-[11px] leading-none tabular-nums" aria-hidden="true">
              <span>{top.toLocaleString('vi-VN')}</span>
              <span>{(top / 2).toLocaleString('vi-VN')}</span>
              <span>0</span>
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              <div
                ref={plotRef}
                role="group"
                aria-label={`${title}, ${bars.length} cột. Dùng phím mũi tên để xem từng cột.`}
                className="fg-pulse-plot flex flex-1"
                onPointerLeave={() => setHovered(null)}
              >
                {bars.map((bar, index) => (
                  <button
                    key={bar.key}
                    type="button"
                    tabIndex={index === tabStop ? 0 : -1}
                    aria-label={`${bar.label}: ${bar.value.toLocaleString('vi-VN')} ${unit}${bar.detail ? `, ${bar.detail}` : ''}`}
                    aria-pressed={bar.key === pinned}
                    data-active={active?.key === bar.key || undefined}
                    className="fg-pulse-col"
                    style={{ '--fg-i': index } as CSSProperties}
                    onPointerEnter={(event) => {
                      if (event.pointerType === 'mouse') setHovered(bar.key)
                    }}
                    onClick={() => setPinned((current) => (current === bar.key ? null : bar.key))}
                    onKeyDown={(event) => onKeyDown(event, index)}
                  >
                    <i style={{ height: `${(bar.value / top) * 100}%` }} />
                  </button>
                ))}
              </div>
              <div className="fg-pulse-dim mt-1.5 flex text-[11px] leading-4 tabular-nums" aria-hidden="true">
                {bars.map((bar, index) => (
                  <span key={bar.key} className="relative h-4 min-w-0 flex-1">
                    {(bars.length - 1 - index) % labelStep === 0 && (
                      <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{bar.shortLabel}</span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <details className="fg-pulse-dim mt-4 text-sm">
            <summary className="fg-pulse-link w-fit cursor-pointer rounded font-medium">Xem dạng bảng</summary>
            <div className="mt-2 max-h-64 overflow-auto">
              <table className="w-full text-left">
                <caption className="sr-only">{title}</caption>
                <thead>
                  <tr className="fg-pulse-rule border-b">
                    <th scope="col" className="py-1.5 pr-3 font-medium">Khoảng</th>
                    <th scope="col" className="py-1.5 pr-3 text-right font-medium first-letter:uppercase">{unit}</th>
                    <th scope="col" className="py-1.5 font-medium">Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {bars.map((bar) => (
                    <tr key={bar.key} className="fg-pulse-rule border-b last:border-0">
                      <th scope="row" className="whitespace-nowrap py-1.5 pr-3 font-normal">{bar.label}</th>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{bar.value.toLocaleString('vi-VN')}</td>
                      <td className="py-1.5">{bar.detail ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  )
}
