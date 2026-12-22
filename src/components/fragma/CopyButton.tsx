'use client'

/**
 * Nút sao chép: bấm xong icon đổi thành dấu tích trong hai giây, trình đọc màn
 * hình nghe "Đã sao chép".
 *
 * Trình duyệt chặn clipboard (mở qua IP trong mạng LAN, không có HTTPS) thì gọi
 * `onError` để chỗ dùng nói cách khác, vì mỗi chỗ có một đường lui riêng.
 *
 * Phỏng theo "Copy Link" của Fragma UI (MIT, xem LICENSE.txt cùng thư mục).
 */

import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import './fragma.css'

interface CopyButtonProps {
  /** Hàm được khi nội dung chỉ dựng được trên trình duyệt (cần `location`). */
  text: string | (() => string)
  label?: string
  copiedLabel?: string
  /** Chỉ hiện icon; nhãn vẫn có trong cây trợ năng. */
  iconOnly?: boolean
  className?: string
  onCopied?: () => void
  onError?: () => void
}

export default function CopyButton({
  text,
  label = 'Sao chép',
  copiedLabel = 'Đã sao chép',
  iconOnly = false,
  className = '',
  onCopied,
  onError,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(typeof text === 'function' ? text() : text)
    } catch {
      onError?.()
      return
    }
    setCopied(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 2000)
    onCopied?.()
  }

  return (
    <button type="button" onClick={copy} title={iconOnly ? label : undefined} className={className}>
      {copied ? (
        <Check className="fg-pop h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      <span className={iconOnly ? 'sr-only' : undefined} aria-live="polite">
        {copied ? copiedLabel : label}
      </span>
    </button>
  )
}
