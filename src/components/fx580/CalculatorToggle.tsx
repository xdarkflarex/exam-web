'use client'

/**
 * Nút bật / cất máy tính cầm tay, đặt cạnh đồng hồ trên trang làm bài.
 * `compact`: chỉ biểu tượng (thanh dưới cùng trên điện thoại).
 */

import { useEffect } from 'react'
import { Calculator } from 'lucide-react'
import { registerLauncher, toggleFx580, useFx580 } from './store'

export default function CalculatorToggle({ compact = false, className = '' }: { compact?: boolean; className?: string }) {
  const { open, hosts } = useFx580()
  useEffect(() => registerLauncher(), [])
  if (hosts === 0) return null
  return (
    <button
      type="button"
      onClick={toggleFx580}
      aria-pressed={open}
      aria-label={open ? 'Cất máy tính cầm tay' : 'Mở máy tính cầm tay'}
      title={open ? 'Cất máy tính' : 'Máy tính cầm tay (bấm như fx-580VN X)'}
      className={`touch-target inline-flex flex-shrink-0 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors ${
        open
          ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900'
          : 'bg-slate-300 text-slate-700 hover:bg-slate-400/60 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600'
      } ${compact ? 'h-9 w-9' : 'px-3 py-1.5'} ${className}`}
    >
      <Calculator className="h-4 w-4" aria-hidden="true" />
      {!compact && <span>Máy tính</span>}
    </button>
  )
}
