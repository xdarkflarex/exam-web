'use client'

/**
 * Khu Thống kê: bộ lọc ở trên cùng áp cho mọi thứ bên dưới, bốn tab.
 *
 * Bộ lọc và tab nằm trên URL: gửi đường dẫn cho nhau, tải lại trang hay bấm
 * quay lại từ hồ sơ một em đều về đúng chỗ đang xem.
 */

import { useCallback } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { AlertTriangle, BookOpenCheck, ChartColumn, FileText, RefreshCw, Users } from 'lucide-react'
import AdminHeader from '@/components/admin/AdminHeader'
import SlidingTabs, { type SlidingTabOption } from '@/components/fragma/SlidingTabs'
import type { ModeFilter, PeriodKey } from '@/lib/analytics/class-stats'
import ExamsTab from './ExamsTab'
import HomeworkTab from './HomeworkTab'
import KpiStrip from './KpiStrip'
import OverviewTab, { type StatsTab } from './OverviewTab'
import StatsSkeleton from './StatsSkeleton'
import StudentsTab from './StudentsTab'
import { useClassStats } from './useClassStats'

const TABS: SlidingTabOption<StatsTab>[] = [
  { value: 'overview', label: 'Tổng quan', icon: ChartColumn },
  { value: 'students', label: 'Học sinh', icon: Users },
  { value: 'exams', label: 'Đề thi', icon: FileText },
  { value: 'homework', label: 'Bài tập', icon: BookOpenCheck },
]
const PERIODS: SlidingTabOption<PeriodKey>[] = [
  { value: '7d', label: '7 ngày' },
  { value: '30d', label: '30 ngày' },
  { value: '12w', label: '12 tuần' },
  { value: 'all', label: 'Tất cả' },
]
const MODES: SlidingTabOption<ModeFilter>[] = [
  { value: 'all', label: 'Mọi loại' },
  { value: 'simulation', label: 'Thi thử' },
  { value: 'practice', label: 'Ôn tập' },
]
const DEFAULTS = { tab: 'overview', class: 'all', mode: 'all', period: '30d' } as const

function pick<T extends string>(value: string | null, options: readonly SlidingTabOption<T>[], fallback: T): T {
  return options.find((option) => option.value === value)?.value ?? fallback
}

export default function StatsWorkspace() {
  const params = useSearchParams()
  const pathname = usePathname()
  const tab = pick(params.get('tab'), TABS, DEFAULTS.tab)
  const mode = pick(params.get('mode'), MODES, DEFAULTS.mode)
  const period = pick(params.get('period'), PERIODS, DEFAULTS.period)
  const classId = params.get('class') || DEFAULTS.class

  const { scope, view, error, stale, loading, reload } = useClassStats({ classId, mode, period })

  const update = useCallback(
    (key: keyof typeof DEFAULTS, value: string) => {
      const next = new URLSearchParams(window.location.search)
      if (value === DEFAULTS[key]) next.delete(key)
      else next.set(key, value)
      const query = next.toString()
      window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname)
    },
    [pathname]
  )
  const setTab = useCallback((value: StatsTab) => update('tab', value), [update])

  const unassigned = scope?.students.some((student) => !student.classId) ?? false

  return (
    <div className="min-h-screen">
      <AdminHeader
        title="Thống kê"
        subtitle={scope && !scope.isSystemAdmin ? 'Các lớp bạn phụ trách' : 'Kết quả thi thử, ôn tập và bài tập'}
        actions={
          <button
            type="button"
            onClick={reload}
            disabled={loading || stale}
            aria-label="Tải lại số liệu"
            title="Tải lại số liệu"
            className="rounded-xl p-2 text-[var(--foreground-secondary)] transition-colors hover:bg-slate-200 hover:text-[var(--accent)] disabled:opacity-60 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-5 w-5 ${loading || stale ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        }
      />

      <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
        <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
          <SlidingTabs label="Phần thống kê" options={TABS} value={tab} onChange={setTab} hideIconsOnMobile className="self-start" />
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <label className="flex-1 lg:flex-none">
              <span className="sr-only">Lớp</span>
              <select
                value={classId}
                onChange={(event) => update('class', event.target.value)}
                className="h-11 w-full rounded-2xl border border-slate-300 bg-[var(--background-card)] px-3 text-sm font-medium text-[var(--foreground)] dark:border-slate-600 lg:w-52"
              >
                <option value="all">Mọi lớp</option>
                {scope?.classes.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
                {unassigned && <option value="none">Chưa xếp lớp</option>}
              </select>
            </label>
            {/* Bài tập về nhà có thang đo và mốc thời gian riêng: hai bộ lọc này không áp cho nó. */}
            {tab !== 'homework' && (
              <>
                <SlidingTabs label="Loại đề" options={MODES} value={mode} onChange={(value) => update('mode', value)} className="self-start" />
                <SlidingTabs label="Khoảng thời gian" options={PERIODS} value={period} onChange={(value) => update('period', value)} className="self-start" />
              </>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong className="font-semibold">Không tải được số liệu.</strong> {error}
                {view && ' Số đang hiện là của lần tải trước.'}
              </span>
            </span>
            <button type="button" onClick={reload} className="w-fit shrink-0 rounded font-semibold underline-offset-4 hover:underline">
              Thử lại
            </button>
          </div>
        )}
        {scope?.warnings.map((warning) => (
          <p key={warning} role="status" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
            {warning}
          </p>
        ))}

        {loading && !view && <StatsSkeleton />}

        {view && scope && (
          <div aria-busy={stale} className={`space-y-6 transition-opacity duration-200 ${stale ? 'opacity-55' : ''}`}>
            {tab !== 'homework' && (
              <KpiStrip summary={view.summary} previous={view.previousSummary} period={view.filters.period} />
            )}
            {tab === 'overview' && <OverviewTab view={view} onTab={setTab} />}
            {tab === 'students' && <StudentsTab view={view} now={scope.loadedAt} />}
            {tab === 'exams' && <ExamsTab view={view} scope={scope} />}
            {tab === 'homework' && (
              <HomeworkTab rows={view.homework} isSystemAdmin={scope.isSystemAdmin} now={scope.loadedAt} />
            )}
          </div>
        )}
      </div>
    </div>
  )
}
