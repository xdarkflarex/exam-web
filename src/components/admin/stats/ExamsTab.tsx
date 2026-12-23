'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ChevronRight, PenLine } from 'lucide-react'
import { formatScore, formatShare, type ExamStatsRow } from '@/lib/analytics/class-stats'
import { examColumns } from '@/lib/analytics/class-stats-export'
import type { StatsScope } from '@/lib/analytics/class-stats-data'
import { downloadTable } from '@/lib/export/table-export'
import { EmptyNote, ExportButtons, ModeTag, Panel, formatDay } from './StatsBits'
import type { StatsView } from './useClassStats'

const PENDING_SHOWN = 6

/** Ôn tập có trang riêng xem từng em từng câu; thi thử có trang kết quả của đề. */
function resultHref(row: ExamStatsRow): string {
  return row.mode === 'practice' ? `/admin/practice-results?exam=${row.exam.id}` : `/admin/exams/${row.exam.id}/results`
}

export default function ExamsTab({ view, scope }: { view: StatsView; scope: StatsScope }) {
  const [allPending, setAllPending] = useState(false)
  const students = new Map(scope.students.map((student) => [student.id, student]))
  const exams = new Map(scope.exams.map((exam) => [exam.id, exam]))
  const pending = allPending ? view.pending : view.pending.slice(0, PENDING_SHOWN)

  return (
    <div className="space-y-6">
      {view.pending.length > 0 && (
        <Panel title="Chờ duyệt tự luận" note="Bài cũ nhất ở trên, tính cả bài ngoài khoảng thời gian đang xem.">
          <ul className="grid gap-3 md:grid-cols-2">
            {pending.map((attempt) => (
              <li key={attempt.id} className="min-w-0">
                <Link
                  href={`/admin/attempts/${attempt.id}`}
                  className="group flex items-center gap-3 rounded-2xl border border-[var(--border)] p-3.5 transition-colors hover:border-[var(--accent)]"
                >
                  <PenLine className="h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-[var(--foreground)]">
                      {students.get(attempt.studentId)?.name ?? 'Học sinh'}
                    </span>
                    <span className="block truncate text-sm text-[var(--foreground-secondary)]">
                      {exams.get(attempt.examId)?.title ?? 'Đề thi'}
                    </span>
                    <span className="block text-xs text-[var(--foreground-secondary)]">
                      {attempt.pendingEssays > 0 ? `${attempt.pendingEssays} câu · ` : ''}
                      nộp {formatDay(attempt.submittedAt ? Date.parse(attempt.submittedAt) : null, scope.loadedAt).toLowerCase()}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--foreground-secondary)] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          {view.pending.length > PENDING_SHOWN && (
            <button
              type="button"
              onClick={() => setAllPending((value) => !value)}
              aria-expanded={allPending}
              className="mt-4 w-fit rounded text-sm font-semibold text-[var(--accent)] hover:underline"
            >
              {allPending ? 'Thu gọn' : `Xem cả ${view.pending.length} bài`}
            </button>
          )}
        </Panel>
      )}

      <Panel
        title="Kết quả theo đề"
        note="Chỉ gồm đề có người làm trong khoảng này, đề vừa làm ở trên. Đề làm cả hai chế độ thì mỗi chế độ một dòng."
        action={
          <ExportButtons
            disabled={view.examRows.length === 0}
            onExport={(format) =>
              downloadTable({
                format,
                baseName: 'thong-ke-de',
                sheetName: 'Theo đề',
                columns: examColumns,
                rows: view.examRows,
              })
            }
          />
        }
      >
        {view.examRows.length === 0 ? (
          <EmptyNote title="Chưa có đề nào được làm trong khoảng này">Chọn khoảng dài hơn hoặc loại đề khác.</EmptyNote>
        ) : (
          <>
            <ul className="divide-y divide-[var(--border)] lg:hidden">
              {view.examRows.map((row) => (
                <li key={`${row.exam.id}:${row.mode}`}>
                  <Link href={resultHref(row)} className="block rounded-lg py-3.5">
                    <p className="font-medium text-[var(--foreground)]">{row.exam.title}</p>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--foreground-secondary)]">
                      <ModeTag mode={row.mode} />
                      <span>{row.students} em, {row.submissions} lượt</span>
                      <span>Trung vị {formatScore(row.medianScore)}</span>
                      {row.blank > 0 && <span>{row.blank} bỏ trắng</span>}
                      {row.pendingAttempts > 0 && <span>{row.pendingAttempts} chờ duyệt</span>}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-[var(--foreground-secondary)]">
                  <tr className="border-b border-[var(--border)]">
                    <th scope="col" className="py-2.5 pr-4 font-medium">Đề</th>
                    <th scope="col" className="py-2.5 pr-4 text-right font-medium">Số em</th>
                    <th scope="col" className="py-2.5 pr-4 text-right font-medium">Lượt nộp</th>
                    <th scope="col" className="py-2.5 pr-4 text-right font-medium">Trung vị</th>
                    <th scope="col" className="py-2.5 pr-4 text-right font-medium">Thấp – cao</th>
                    <th scope="col" className="py-2.5 pr-4 text-right font-medium">Câu đúng</th>
                    <th scope="col" className="py-2.5 pr-4 text-right font-medium">Chờ duyệt</th>
                    <th scope="col" className="py-2.5 font-medium">Gần nhất</th>
                  </tr>
                </thead>
                <tbody>
                  {view.examRows.map((row) => (
                    <tr key={`${row.exam.id}:${row.mode}`} className="border-b border-[var(--border)] last:border-0">
                      <th scope="row" className="max-w-md py-3 pr-4 font-normal">
                        <Link href={resultHref(row)} className="font-medium text-[var(--foreground)] hover:text-[var(--accent)] hover:underline">
                          {row.exam.title}
                        </Link>
                        <span className="mt-1 flex items-center gap-2 text-xs text-[var(--foreground-secondary)]">
                          <ModeTag mode={row.mode} />
                          {row.exam.grade && `Khối ${row.exam.grade}`}
                        </span>
                      </th>
                      <td className="py-3 pr-4 text-right tabular-nums text-[var(--foreground)]">{row.students}</td>
                      <td className="py-3 pr-4 text-right tabular-nums text-[var(--foreground)]">
                        {row.submissions}
                        {row.blank > 0 && <span className="block text-xs text-[var(--foreground-secondary)]">{row.blank} bỏ trắng</span>}
                      </td>
                      <td className="py-3 pr-4 text-right font-semibold tabular-nums text-[var(--foreground)]">{formatScore(row.medianScore)}</td>
                      <td className="whitespace-nowrap py-3 pr-4 text-right tabular-nums text-[var(--foreground-secondary)]">
                        {row.scored > 0 ? `${formatScore(row.lowestScore)} – ${formatScore(row.bestScore)}` : '—'}
                      </td>
                      <td className="py-3 pr-4 text-right tabular-nums text-[var(--foreground)]">{formatShare(row.accuracy)}</td>
                      <td className="py-3 pr-4 text-right tabular-nums text-[var(--foreground)]">{row.pendingAttempts || '—'}</td>
                      <td className="whitespace-nowrap py-3 text-[var(--foreground-secondary)]">{formatDay(row.lastAt, scope.loadedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>
    </div>
  )
}
