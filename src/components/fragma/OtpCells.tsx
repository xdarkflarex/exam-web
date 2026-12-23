'use client'

/**
 * Ô nhập mã sáu chữ số.
 *
 * Bên dưới là MỘT ô nhập thật phủ lên sáu ô vẽ, không phải sáu ô nhập nối nhau:
 * dán mã, xoá lùi, bàn phím số và gợi ý mã từ tin nhắn (`one-time-code`) đều do
 * trình duyệt lo, và trình đọc màn hình chỉ thấy một ô có tên.
 *
 * Đúng mã thì một lượt sáng chạy qua các ô; sai thì cả hàng lắc một lần. Lời báo
 * bằng chữ do nơi gọi đặt, không dựa vào chuyển động hay màu.
 *
 * Phỏng theo "Cipher OTP" của Fragma UI (MIT, xem LICENSE.txt cùng thư mục).
 */

import type { CSSProperties, Ref } from 'react'
import './fragma.css'

export type OtpPhase = 'idle' | 'busy' | 'error' | 'success'

interface OtpCellsProps {
  id: string
  value: string
  onChange: (value: string) => void
  /** Gọi khi vừa đủ số. */
  onComplete: (value: string) => void
  phase: OtpPhase
  length?: number
  describedBy?: string
  inputRef?: Ref<HTMLInputElement>
}

export default function OtpCells({
  id,
  value,
  onChange,
  onComplete,
  phase,
  length = 6,
  describedBy,
  inputRef,
}: OtpCellsProps) {
  const locked = phase === 'busy' || phase === 'success'

  return (
    <div className="fg-code relative" data-phase={phase}>
      <div className="fg-code-row grid gap-2 sm:gap-2.5" style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }} aria-hidden="true">
        {Array.from({ length }, (_, index) => (
          <span
            key={index}
            className="fg-code-cell"
            data-filled={value[index] ? '' : undefined}
            data-active={!locked && index === Math.min(value.length, length - 1) ? '' : undefined}
            style={{ '--fg-i': index } as CSSProperties}
          >
            {value[index] && <b key={value[index]}>{value[index]}</b>}
          </span>
        ))}
      </div>
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        value={value}
        readOnly={locked}
        aria-invalid={phase === 'error'}
        aria-describedby={describedBy}
        // Con trỏ luôn ở cuối: chèn vào giữa một dãy không nhìn thấy con trỏ là gõ mò.
        onSelect={(event) => {
          const input = event.currentTarget
          if (input.selectionStart !== input.value.length) input.setSelectionRange(input.value.length, input.value.length)
        }}
        onChange={(event) => {
          const next = event.target.value.replace(/\D/g, '').slice(0, length)
          if (next === value) return
          onChange(next)
          if (next.length === length) onComplete(next)
        }}
        className="fg-code-input"
      />
    </div>
  )
}
