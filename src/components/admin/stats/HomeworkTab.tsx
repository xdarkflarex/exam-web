'use client'

import Link from 'next/link'
import { PenLine } from 'lucide-react'
import { formatScore, type HomeworkRow } from '@/lib/analytics/class-stats'
import { homeworkColumns } from '@/lib/analytics/class-stats-export'
import { downloadTable } from '@/lib/export/table-export'
import { EmptyNote, ExportButtons, Panel } from './StatsBits'

const NAMES_SHOWN = 8

function deadlineText(row: HomeworkRow, now: number): string {
  if (!row.assignment.deadline) return 'Không đặt hạn'
  const time = Date.parse(row.assignment.deadline)
  const day = new Date(time).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
  return time < now ? `Đã hết hạn ${day}` : `Hạn ${day}`
}

/** Khác thi thử và ôn tập, bài tập về nhà có danh sách người ĐƯỢC GIAO, nên ở đây mới có tỉ lệ nộp. */
export default function HomeworkTab({
  rows,
  isSystemAdmin,
  now,
}: {
  rows: readonly HomeworkRow[] | null
  isSystemAdmin: boolean
  now: number
}) {
  return (
    <Panel
      title="Bài tập về nhà đã giao"
      note="Tính riêng, không gộp vào điểm thi thử và ôn tập."
      action={
        rows && rows.length > 0 ? (
          <ExportButtons
            onExport={(format) =>
              downloadTable({ format, baseName: 'bai-tap-ve-nha', sheetName: 'Bài tập', columns: homeworkColumns, rows })
            }
          />
        ) : undefined
      }
    >
      {rows === null ? (
        <EmptyNote title="Không đọc được dữ liệu bài tập">Bấm Tải lại ở đầu trang để thử lần nữa.</EmptyNote>
      ) : rows.length === 0 ? (
        <EmptyNote title="Chưa có bài tập nào được giao cho nhóm này">
          {isSystemAdmin
            ? 'Giao bài ở trang Bài tập về nhà, kết quả sẽ hiện ở đây.'
            : 'Hiện chỉ quản trị viên đọc được dữ liệu bài tập về nhà.'}
        </EmptyNote>
      ) : (
        <ul className="divide-y divide-[var(--border)]">
          {rows.map((row) => {
            const share = row.submitted / row.assigned
            return (
              <li key={row.assignment.id} className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:gap-8">
                <div className="min-w-0">
                  <Link
                    href={`/admin/homework/${row.assignment.homeworkId}/results`}
                    className="font-medium text-[var(--foreground)] hover:text-[var(--accent)] hover:underline"
                  >
                    {row.assignment.title}
                  </Link>
                  <p className="mt-1 text-sm text-[var(--foreground-secondary)]">
                    {deadlineText(row, now)}
                    {row.medianScore !== null && ` · trung vị ${formatScore(row.medianScore)}`}
                  </p>
                  {row.awaitingGrading > 0 && (
                    <Link
                      href={`/admin/homework/${row.assignment.homeworkId}/results`}
                      className="mt-1.5 inline-flex items-center gap-1.5 rounded text-sm font-medium text-[var(--accent)] hover:underline"
                    >
                      <PenLine className="h-4 w-4 shrink-0" aria-hidden="true" />
                      Chấm {row.awaitingGrading} bài tự luận
                    </Link>
                  )}
                  {row.missing.length > 0 && (
                    <details className="mt-1.5 text-sm text-[var(--foreground-secondary)]">
                      <summary className="w-fit cursor-pointer rounded font-medium hover:underline">
                        {row.missing.length} em chưa nộp
                      </summary>
                      <p className="mt-1.5">
                        {row.missing.slice(0, NAMES_SHOWN).map((student) => student.name).join(', ')}
                        {row.missing.length > NAMES_SHOWN && ` và ${row.missing.length - NAMES_SHOWN} em khác (có đủ trong tệp xuất)`}
                      </p>
                    </details>
                  )}
                </div>
                <div>
                  <p className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="text-[var(--foreground-secondary)]">
                      Đã nộp <span className="font-semibold text-[var(--foreground)]">{row.submitted}/{row.assigned}</span>
                      {row.started > row.submitted && `, ${row.started - row.submitted} em đang làm`}
                    </span>
                    <span className="font-semibold tabular-nums text-[var(--foreground)]">{Math.round(share * 100)}%</span>
                  </p>
                  <span className="fg-meter mt-2" aria-hidden="true">
                    {share > 0 && <i style={{ width: `${share * 100}%` }} />}
                  </span>
                  {row.overdue > 0 && (
                    <p className="mt-1.5 text-sm font-medium text-rose-800 dark:text-rose-300">{row.overdue} em quá hạn chưa nộp</p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}
