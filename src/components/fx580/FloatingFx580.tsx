'use client'

/**
 * Nút "Máy tính" ở góc màn hình khu học sinh: bấm là rút máy ra dùng ngay khi
 * đang làm đề, kéo đi đâu cũng được, thu nhỏ / phóng to, đóng lại vẫn giữ biến nhớ.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { Calculator, Minus, Plus, X } from 'lucide-react'
import { registerHost, setFx580Open, toggleFx580, useFx580 } from './store'
import './fx580.css'

const Fx580 = dynamic(() => import('./Fx580'), { ssr: false })

const POS_KEY = 'fx580-float-v1'
const SCALES = [0.8, 0.9, 1, 1.15, 1.3]
const BASE_W = 300
const BASE_H = 640

interface Place {
  x: number
  y: number
  scale: number
}

/**
 * Giữ máy nằm GỌN trong màn hình. Vị trí và cỡ được nhớ giữa các lần mở, nên
 * mở trên điện thoại sau khi dùng ở màn hình to thì phải co lại cho vừa —
 * không thì máy lòi ra ngoài mép, không bấm được phím bên phải.
 */
function clamp(p: Place): Place {
  if (typeof window === 'undefined') return p
  const W = window.innerWidth
  // Dưới lg, trang làm bài có thanh đồng hồ cố định ở đáy (~64px): chừa nó ra để
  // nút cất máy và nút nộp bài luôn bấm được.
  const H = window.innerHeight - (W < 1024 ? 64 : 0)
  const fit = Math.min((W - 8) / BASE_W, (H - 8) / BASE_H)
  const scale = Math.max(0.6, Math.min(p.scale, fit))
  const w = BASE_W * scale
  const h = BASE_H * scale
  return {
    scale,
    x: Math.min(Math.max(4, p.x), Math.max(4, W - w - 4)),
    y: Math.min(Math.max(4, p.y), Math.max(4, H - h - 4)),
  }
}

function initialPlace(): Place {
  const fallback = (): Place => {
    const small = window.innerWidth < 640
    const scale = small ? Math.min(1, (window.innerHeight - 140) / BASE_H) : 1
    return { x: window.innerWidth - BASE_W * scale - (small ? 8 : 24), y: small ? 64 : 80, scale: Math.max(0.8, Number(scale.toFixed(2))) }
  }
  try {
    const raw = localStorage.getItem(POS_KEY)
    if (raw) return clamp(JSON.parse(raw) as Place)
  } catch {
    /* vị trí lưu hỏng: dùng mặc định */
  }
  return clamp(fallback())
}

export default function FloatingFx580() {
  const pathname = usePathname()
  const { open, launchers } = useFx580()
  // Chỉ dùng khi máy mở — mà máy chỉ mở sau khi trang đã chạy ở trình duyệt.
  const [place, setPlace] = useState<Place | null>(() => (typeof window === 'undefined' ? null : initialPlace()))
  const drag = useRef<{ dx: number; dy: number; id: number } | null>(null)
  const shown = place ? clamp(place) : null

  useEffect(() => {
    if (!place || !open) return
    try {
      localStorage.setItem(POS_KEY, JSON.stringify(place))
    } catch {
      /* không lưu được vị trí cũng không sao */
    }
  }, [place, open])

  useEffect(() => {
    const onResize = () => setPlace((p) => (p ? clamp(p) : p))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => registerHost(), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault()
        toggleFx580()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const toggle = useCallback(() => toggleFx580(), [])

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button') || !shown) return
    drag.current = { dx: e.clientX - shown.x, dy: e.clientY - shown.y, id: e.pointerId }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    setPlace((p) => (p ? clamp({ ...p, x: e.clientX - d.dx, y: e.clientY - d.dy }) : p))
  }
  const onUp = (e: React.PointerEvent) => {
    if (drag.current?.id === e.pointerId) drag.current = null
  }
  const zoom = (dir: 1 | -1) =>
    setPlace((p) => {
      if (!p) return p
      const cur = clamp(p)
      const i = SCALES.findIndex((s) => s >= cur.scale - 0.001)
      const next = SCALES[Math.min(SCALES.length - 1, Math.max(0, (i < 0 ? 2 : i) + dir))]
      return clamp({ ...cur, scale: next })
    })

  // Trang công cụ đã có máy to ở giữa — không cần nút nổi.
  if (pathname?.startsWith('/student/tools/calculator')) return null

  return (
    <>
      {!open && launchers === 0 && (
        <button
          type="button"
          onClick={toggle}
          className="fixed right-3 z-[65] inline-flex items-center gap-2 rounded-full bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-slate-900/25 transition hover:bg-slate-700 bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 lg:left-6 lg:right-auto"
          aria-label="Mở máy tính cầm tay"
          title="Máy tính cầm tay (bấm như fx-580VN X)"
        >
          <Calculator className="h-4 w-4" aria-hidden />
          Máy tính
        </button>
      )}
      {open && shown && (
        <div className="fx-float" style={{ left: shown.x, top: shown.y, transform: `scale(${shown.scale})` }} role="dialog" aria-label="Máy tính cầm tay">
          <div className="fx-float-bar" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <span>Máy tính · kéo để di chuyển</span>
            <span>
              <button type="button" onClick={() => zoom(-1)} aria-label="Thu nhỏ máy tính" title="Thu nhỏ">
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => zoom(1)} aria-label="Phóng to máy tính" title="Phóng to">
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => setFx580Open(false)} aria-label="Cất máy tính" title="Cất máy tính (biến nhớ vẫn giữ)">
                <X className="h-4 w-4" />
              </button>
            </span>
          </div>
          <Fx580 autoFocus />
        </div>
      )}
    </>
  )
}
