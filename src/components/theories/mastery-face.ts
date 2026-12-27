/**
 * Mặt của sáu mức năng lực: mỗi mức một MÀU và một ICON, chữ lấy từ `getMasteryStatusLabel`.
 *
 * Trùng tông với `/student/analytics` và `WeakAreas`: `stable` là xanh dương, chỉ `mastered`
 * mới là xanh lá. Lấy theo `mastery` (làm ĐÚNG bao nhiêu), không theo số câu đã làm.
 */

import { AlertTriangle, CheckCircle2, CircleDashed, Hourglass, TrendingUp, Trophy, type LucideIcon } from 'lucide-react'
import type { MasteryStatus } from '@/lib/analytics/knowledge-mastery'

interface MasteryFace {
  Icon: LucideIcon
  /** Lá trên nền thẻ. */
  leaf: string
  /** Chữ trên nền thẻ. */
  text: string
  /** Lá vẽ bằng phấn trên bảng. `null`: lá rỗng, chỉ có viền. */
  chalk: string | null
}

export const MASTERY_FACE: Record<MasteryStatus, MasteryFace> = {
  no_data: {
    Icon: CircleDashed,
    leaf: 'border-slate-400 bg-[var(--background-card)] text-slate-700 dark:border-slate-500 dark:text-slate-200',
    text: 'text-slate-600 dark:text-slate-300',
    chalk: null,
  },
  collecting: {
    Icon: Hourglass,
    leaf: 'border-violet-500 bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200',
    text: 'text-violet-800 dark:text-violet-300',
    chalk: '#c4b5fd',
  },
  needs_work: {
    Icon: AlertTriangle,
    leaf: 'border-rose-500 bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200',
    text: 'text-rose-800 dark:text-rose-300',
    chalk: '#fda4af',
  },
  building: {
    Icon: TrendingUp,
    leaf: 'border-amber-500 bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
    text: 'text-amber-800 dark:text-amber-300',
    chalk: '#fbbf24',
  },
  stable: {
    Icon: CheckCircle2,
    leaf: 'border-blue-500 bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200',
    text: 'text-blue-800 dark:text-blue-300',
    chalk: '#93c5fd',
  },
  mastered: {
    Icon: Trophy,
    leaf: 'border-emerald-500 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
    text: 'text-emerald-800 dark:text-emerald-300',
    chalk: '#6ee7b7',
  },
}
