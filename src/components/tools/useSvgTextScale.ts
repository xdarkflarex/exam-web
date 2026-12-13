'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * Hệ số phóng chữ cho hình SVG co giãn theo bề ngang.
 *
 * Hình rộng `viewBoxWidth` đơn vị co vào màn điện thoại ~310px thì chữ 13 đơn vị
 * còn ~7px. Đo bề rộng thật và trả k sao cho chữ 13 hiện ra ≥ 11px: k = (11/13)·(W/w),
 * trong khoảng [1; 1,7]. Nhân k vào cỡ chữ và khoảng lệch của nhãn, không nhân vào nét.
 */
export function useSvgTextScale(viewBoxWidth: number) {
  const ref = useRef<SVGSVGElement>(null)
  const [k, setK] = useState(1)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width
      if (w > 0) setK(Math.min(1.7, Math.max(1, (viewBoxWidth / w) * 0.85)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [viewBoxWidth])
  return { ref, k }
}
