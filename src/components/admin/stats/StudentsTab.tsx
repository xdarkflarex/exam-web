'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronRight, Search } from 'lucide-react'
import SlidingTabs from '@/components/fragma/SlidingTabs'
import { formatScore, formatShare, type Standing, type StudentStatsRow } from '@/lib/analytics/class-stats'
import { studentColumns } from '@/lib/analytics/class-stats-export'
import { downloadTable } from '@/lib/export/table-export'
import { EmptyNote, ExportButtons, Panel, ScoreTrail, StandingBadge, formatDay, standingLabel } from './StatsBits'
import type { StatsView } from './useClassStats'

type StandingFilter = 'all' | Standing
type SortKey = 'priority' | 'score' | 'recent' | 'name'

const SORTS: Record<SortKey, { label: string; compare: (a: StudentStatsRow, b: StudentStatsRow) => number }> = {
  // Thứ tự có sẵn từ `studentRows`: cần hỗ trợ lên đầu.
  priority: { label: 'Cần chú ý trước', compare: () => 0 },
  score: { label: 'Điểm cao xuống thấp', compare: (a, b) => (b.medianScore ?? -1) - (a.medianScore ?? -1) },
  recent: { label: 'Mới làm bài', compare: (a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0) },
  name: { label: 'Tên A–Z', compare: (a, b) => a.student.name.localeCompare(b.student.name, 'vi') },
}

const normalize = (value: string) =>
  value.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/gi, 'd').toLowerCase()

export default function StudentsTab({ view, now }: { view: StatsView; now: number }) {
  const [search, setSearch] = useState('')
  const [standing, setStanding] = useState<StandingFilter>('all')
  const [sort, setSort] = useState<SortKey>('priority')

  const options = useMemo(() => {
    const counts = new Map<Standing, number>()
    for (const row of view.studentRows) counts.set(row.standing, (counts.get(row.standing) ?? 0) + 1)
    const order: Standing[] = ['needs_support', 'inactive', 'unclear', 'stable', 'standout']
    return [
      { value: 'all' as StandingFilter, label: `Tất cả ${view.studentRows.length}` },
      ...order
        .filter((key) => counts.has(key))
        .map((key) => ({ value: key as StandingFilter, label: `${standingLabel(key)} ${counts.get(key)}` })),
    ]
  }, [view.studentRows])
  // Nhóm đang chọn có thể biến mất khi đổi bộ lọc ở trên; khi đó xem tất cả.
  const active = options.some((option) => option.value === standing) ? standing : 'all'

  const rows = useMemo(() => {
    const needle = normalize(search.trim())
    return view.studentRows
      .filter((row) => active === 'all' || row.standing === active)
      .filter((row) => !needle || normalize(`${row.student.name} ${row.student.email ?? ''}`).includes(needle))
      .sort(SORTS[sort].compare)
  }, [active, search, sort, view.studentRows])

  return (
    <Panel
      title="Từng học sinh"
      note="Trung vị dưới 5 hoặc chỉ nộp bài trắng là cần hỗ trợ; từ 8 qua ít nhất hai lượt là nổi bật."
      action={
        <ExportButtons
          disabled={rows.length === 0}
          onExport={(format) =>
            downloadTable({
              format,
              baseName: 'thong-ke-hoc-sinh',
              sheetName: 'Học sinh',
              columns: studentColumns((row) => standingLabel(row.standing)),
              rows,
            })
          }
        />
      }
    >
      <div className="mb-4 flex flex-col gap-3">
        <SlidingTabs label="Lọc theo nhóm" options={options} value={active} onChange={setStanding} className="self-start" />
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="relative flex-1">
            <span className="sr-only">Tìm học sinh</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--foreground-secondary)]" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm theo tên hoặc email, không cần gõ dấu"
              className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--background-raised)] pl-9 pr-3 text-sm text-[var(--foreground)] placeholder:text-[var(--foreground-secondary)]"
            />
          </label>
          <label>
            <span className="sr-only">Sắp xếp</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
              className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--background-raised)] px-3 text-sm text-[var(--foreground)] sm:w-auto"
            >
              {(Object.keys(SORTS) as SortKey[]).map((key) => (
                <option key={key} value={key}>{SORTS[key].label}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyNote title={view.studentRows.length === 0 ? 'Chưa có học sinh trong bộ lọc này' : 'Không tìm thấy em nào'}>
          {view.studentRows.length === 0 ? 'Chọn lớp khác, hoặc thêm học sinh vào lớp.' : 'Thử tên khác hoặc chọn nhóm khác.'}
        </EmptyNote>
      ) : (
        <>
          <ul className="divide-y divide-[var(--border)] lg:hidden">
            {rows.map((row) => (
              <li key={row.student.id}>
                <Link href={`/admin/students/${row.student.id}`} className="block rounded-lg py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--foreground)]">{row.student.name}</p>
                      <p className="mt-0.5 text-sm text-[var(--foreground-secondary)]">{row.student.className ?? 'Chưa xếp lớp'}</p>
                    </div>
                    <StandingBadge standing={row.standing} />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-3 text-sm text-[var(--foreground-secondary)]">
                    <span className="min-w-0">{row.reason}</span>
                    <ScoreTrail scores={row.trail} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-[var(--foreground-secondary)]">
                <tr className="border-b border-[var(--border)]">
                  <th scope="col" className="py-2.5 pr-4 font-medium">Học sinh</th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">Nhóm</th>
                  <th scope="col" className="py-2.5 pr-4 text-right font-medium">Lượt nộp</th>
                  <th scope="col" className="py-2.5 pr-4 text-right font-medium">Trung vị</th>
                  <th scope="col" className="py-2.5 pr-6 text-right font-medium">Câu đúng</th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">Các lượt gần đây</th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">Làm bài gần nhất</th>
                  <th scope="col" className="py-2.5"><span className="sr-only">Mở hồ sơ</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.student.id} className="group border-b border-[var(--border)] last:border-0">
                    <th scope="row" className="py-3 pr-4 font-normal">
                      <Link
                        href={`/admin/students/${row.student.id}`}
                        className="font-medium text-[var(--foreground)] hover:text-[var(--accent)] hover:underline"
                      >
                        {row.student.name}
                      </Link>
                      <span className="block text-xs text-[var(--foreground-secondary)]">{row.student.className ?? 'Chưa xếp lớp'}</span>
                    </th>
                    <td className="py-3 pr-4">
                      <StandingBadge standing={row.standing} />
                      <span className="mt-1 block text-xs text-[var(--foreground-secondary)]">{row.reason}</span>
                    </td>
                    <td className="py-3 pr-4 text-right tabular-nums text-[var(--foreground)]">
                      {row.submissions}
                      {row.blank > 0 && (
                        <span className="block text-xs text-[var(--foreground-secondary)]">{row.blank} bỏ trắng</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-right font-semibold tabular-nums text-[var(--foreground)]">{formatScore(row.medianScore)}</td>
                    <td className="py-3 pr-6 text-right tabular-nums text-[var(--foreground)]">{formatShare(row.accuracy)}</td>
                    <td className="py-3 pr-4"><ScoreTrail scores={row.trail} /></td>
                    <td className="whitespace-nowrap py-3 pr-4 text-[var(--foreground-secondary)]">{formatDay(row.lastAt, now)}</td>
                    <td className="py-3 text-right">
                      <ChevronRight className="inline h-4 w-4 text-[var(--foreground-secondary)] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Panel>
  )
}
