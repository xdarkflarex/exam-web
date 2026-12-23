'use client'

/** Những mảnh nhỏ dùng chung của khu Thống kê: thanh mức, vệt điểm, nhãn nhóm, nút xuất. */

import { useState, type ReactNode } from 'react'
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  CircleHelp,
  Download,
  Loader2,
  MoonStar,
  type LucideIcon,
} from 'lucide-react'
import { formatScore, formatShare, type Standing } from '@/lib/analytics/class-stats'
import type { ExportFormat } from '@/lib/export/table-export'
import '@/components/fragma/fragma.css'

export function Panel({
  title,
  note,
  action,
  children,
  className = '',
  id,
}: {
  title: string
  note?: string
  action?: ReactNode
  children: ReactNode
  className?: string
  id?: string
}) {
  return (
    <section id={id} aria-label={title} className={`bento-tile flex min-w-0 flex-col p-5 sm:p-6 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-baloo text-lg font-semibold leading-tight text-[var(--foreground)]">{title}</h2>
          {note && <p className="mt-1 text-sm text-[var(--foreground-secondary)]">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

export function EmptyNote({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center">
      <p className="font-medium text-[var(--foreground)]">{title}</p>
      {children && <p className="mt-1 max-w-md text-sm text-[var(--foreground-secondary)]">{children}</p>}
    </div>
  )
}

export interface MeterItem {
  key: string
  label: ReactNode
  /** 0..1; `null` khi chưa chấm. */
  share: number | null
  meta: string
  weak?: boolean
}

/** Danh sách thanh ngang 0–100%. Phần yếu có nhãn chữ, không chỉ đổi màu. */
export function MeterList({ items, label }: { items: readonly MeterItem[]; label: string }) {
  return (
    <ul aria-label={label} className="space-y-4">
      {items.map((item) => (
        <li key={item.key}>
          <div className="flex items-baseline justify-between gap-4">
            <span className="min-w-0 text-sm font-medium text-[var(--foreground)]">{item.label}</span>
            <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--foreground)]">
              {formatShare(item.share)}
            </span>
          </div>
          <span className="fg-meter mt-1.5" data-weak={item.weak || undefined} aria-hidden="true">
            {item.share !== null && <i style={{ width: `${Math.max(1, item.share * 100)}%` }} />}
          </span>
          <p className="mt-1 text-xs text-[var(--foreground-secondary)]">
            {item.weak && (
              <span className="mr-1.5 inline-flex items-center gap-1 font-semibold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                Cần củng cố ·
              </span>
            )}
            {item.meta}
          </p>
        </li>
      ))}
    </ul>
  )
}

/** Vệt điểm các lượt gần đây trên thang 0–10, vạch đứt là mốc 5. */
export function ScoreTrail({ scores }: { scores: readonly number[] }) {
  const recent = scores.slice(-8)
  if (recent.length === 0) return <span className="text-sm text-[var(--foreground-secondary)]">—</span>
  const width = 92
  const height = 28
  const x = (index: number) => (recent.length === 1 ? width / 2 : 5 + (index * (width - 10)) / (recent.length - 1))
  const y = (score: number) => 4 + (1 - Math.min(10, Math.max(0, score)) / 10) * (height - 8)
  const last = recent.length - 1
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Điểm các lượt, cũ đến mới: ${recent.map(formatScore).join('; ')}`}
      className="overflow-visible"
    >
      <title>{recent.map(formatScore).join(' → ')}</title>
      <line x1="0" x2={width} y1={y(5)} y2={y(5)} stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="2 3" />
      {recent.length > 1 && (
        <polyline
          points={recent.map((score, index) => `${x(index)},${y(score)}`).join(' ')}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
      <circle cx={x(last)} cy={y(recent[last])} r="4" fill="var(--accent)" stroke="var(--background-card)" strokeWidth="2" />
    </svg>
  )
}

const STANDING: Record<Standing, { label: string; icon: LucideIcon; className: string }> = {
  needs_support: {
    label: 'Cần hỗ trợ',
    icon: AlertTriangle,
    className: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200',
  },
  inactive: {
    label: 'Chưa nộp bài',
    icon: MoonStar,
    className: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  },
  unclear: {
    label: 'Chưa rõ',
    icon: CircleHelp,
    className: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-700/50 dark:text-slate-200',
  },
  stable: {
    label: 'Ổn định',
    icon: CheckCircle2,
    className: 'border-teal-300 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200',
  },
  standout: {
    label: 'Nổi bật',
    icon: Award,
    className: 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200',
  },
}

export function standingLabel(standing: Standing): string {
  return STANDING[standing].label
}

export function StandingBadge({ standing }: { standing: Standing }) {
  const { label, icon: Icon, className } = STANDING[standing]
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1 text-xs font-semibold ${className}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </span>
  )
}

export function ModeTag({ mode }: { mode: 'simulation' | 'practice' }) {
  return (
    <span className="inline-flex whitespace-nowrap rounded-md border border-[var(--border)] px-1.5 py-0.5 text-xs font-medium text-[var(--foreground-secondary)]">
      {mode === 'simulation' ? 'Thi thử' : 'Ôn tập'}
    </span>
  )
}

/** Hai nút Excel/CSV; báo lỗi ngay cạnh nút thay vì im lặng. */
export function ExportButtons({
  onExport,
  disabled,
}: {
  onExport: (format: ExportFormat) => Promise<unknown>
  disabled?: boolean
}) {
  const [busy, setBusy] = useState<ExportFormat | null>(null)
  const [failed, setFailed] = useState(false)

  async function run(format: ExportFormat) {
    setBusy(format)
    setFailed(false)
    try {
      await onExport(format)
    } catch {
      setFailed(true)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {failed && (
        <span role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
          Không xuất được tệp. Thử lại.
        </span>
      )}
      {(['xlsx', 'csv'] as const).map((format) => (
        <button
          key={format}
          type="button"
          disabled={disabled || busy !== null}
          onClick={() => void run(format)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--background-card)] px-3 text-sm font-medium text-[var(--foreground)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === format ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-4 w-4" aria-hidden="true" />
          )}
          {format === 'xlsx' ? 'Excel' : 'CSV'}
        </button>
      ))}
    </div>
  )
}

export function formatDay(time: number | null, now: number): string {
  if (time === null) return 'Chưa từng'
  const day = (value: number) => Math.floor((value + 7 * 3_600_000) / 86_400_000)
  const diff = day(now) - day(time)
  if (diff <= 0) return 'Hôm nay'
  if (diff === 1) return 'Hôm qua'
  if (diff < 7) return `${diff} ngày trước`
  return new Date(time).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}
