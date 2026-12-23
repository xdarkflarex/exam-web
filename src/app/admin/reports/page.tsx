'use client'

/**
 * Xuất báo cáo ra Excel/CSV.
 *
 * Bản cũ lọc `status = 'completed'` (giá trị không tồn tại) và đọc những cột
 * không có thật, nên tệp nào cũng rỗng mà trang không báo gì. Trang này dùng
 * CHUNG phần đọc và phần tính với Thống kê, nên số trong tệp và số trên màn
 * hình luôn khớp nhau, và cho xem trước đúng những dòng sẽ được xuất.
 */

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, BookOpenCheck, ClipboardList, FileText, Users, type LucideIcon } from 'lucide-react'
import AdminHeader from '@/components/admin/AdminHeader'
import { EmptyNote, ExportButtons, Panel, standingLabel } from '@/components/admin/stats/StatsBits'
import { studentsOfClass } from '@/components/admin/stats/useClassStats'
import PageLoader from '@/components/fragma/PageLoader'
import {
  attemptTime,
  examRows,
  findBlankAttempts,
  homeworkRows,
  isSubmittedStatus,
  studentRows,
  vnDay,
  type StatsAnswer,
} from '@/lib/analytics/class-stats'
import { fetchAnswers, fetchStatsScope, type StatsScope } from '@/lib/analytics/class-stats-data'
import {
  attemptColumns,
  examColumns,
  homeworkColumns,
  studentColumns,
  type AttemptExportRow,
} from '@/lib/analytics/class-stats-export'
import { downloadTable, type ExportColumn, type ExportFormat } from '@/lib/export/table-export'

type ReportType = 'attempts' | 'students' | 'exams' | 'homework'

const REPORTS: { id: ReportType; label: string; description: string; icon: LucideIcon }[] = [
  { id: 'attempts', label: 'Bảng điểm', description: 'Mỗi dòng là một lượt nộp', icon: ClipboardList },
  { id: 'students', label: 'Theo học sinh', description: 'Mỗi dòng là một em', icon: Users },
  { id: 'exams', label: 'Theo đề', description: 'Mỗi dòng là một đề', icon: FileText },
  { id: 'homework', label: 'Bài tập về nhà', description: 'Đã giao, đã nộp, còn thiếu ai', icon: BookOpenCheck },
]
const PREVIEW_ROWS = 8

interface Prepared {
  count: number
  headers: string[]
  preview: string[][]
  download: (format: ExportFormat) => Promise<string>
}

function prepare<T>(columns: readonly ExportColumn<T>[], rows: readonly T[], baseName: string, sheetName: string): Prepared {
  return {
    count: rows.length,
    headers: columns.map((column) => column.header),
    preview: rows.slice(0, PREVIEW_ROWS).map((row) =>
      columns.map((column) => {
        const value = column.value(row)
        return value === null ? '' : typeof value === 'number' ? value.toLocaleString('vi-VN') : value
      })
    ),
    download: (format) => downloadTable({ format, baseName, sheetName, columns, rows }),
  }
}

/** `2026-12-23` từ ô chọn ngày → số thứ tự ngày, để so sánh theo giờ Việt Nam. */
function dayOf(value: string): number | null {
  const time = value ? Date.parse(`${value}T00:00:00+07:00`) : Number.NaN
  return Number.isFinite(time) ? vnDay(time) : null
}

const fieldClass =
  'mt-1.5 h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--background-raised)] px-3 text-sm text-[var(--foreground)] disabled:opacity-50'

export default function ReportsPage() {
  const [data, setData] = useState<{ scope: StatsScope; answers: StatsAnswer[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [report, setReport] = useState<ReportType>('attempts')
  const [examId, setExamId] = useState('all')
  const [classId, setClassId] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const [loadKey, setLoadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    async function run() {
      const scope = await fetchStatsScope({ homework: true })
      const submitted = scope.attempts.filter((attempt) => isSubmittedStatus(attempt.status))
      const answers = await fetchAnswers(submitted.map((attempt) => attempt.id))
      if (!cancelled) setData({ scope, answers })
    }
    run().catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : 'Không đọc được dữ liệu.')
    })
    return () => {
      cancelled = true
    }
  }, [loadKey])

  function retry() {
    setError(null)
    setData(null)
    setLoadKey((key) => key + 1)
  }

  const fromDay = dayOf(from)
  const toDay = dayOf(to)
  const badRange = fromDay !== null && toDay !== null && fromDay > toDay

  const prepared = useMemo<Prepared | null>(() => {
    if (!data || badRange) return null
    const { scope, answers } = data
    const students = studentsOfClass(scope, classId)

    if (report === 'homework') {
      const { homework } = scope
      return prepare(
        homeworkColumns,
        homework ? homeworkRows(homework.assignments, homework.recipients, homework.attempts, students, scope.loadedAt) : [],
        'bai-tap-ve-nha',
        'Bài tập về nhà'
      )
    }

    const studentById = new Map(students.map((student) => [student.id, student]))
    const examById = new Map(scope.exams.map((exam) => [exam.id, exam]))
    const all = scope.attempts.filter(
      (attempt) => studentById.has(attempt.studentId) && (examId === 'all' || attempt.examId === examId)
    )
    const inRange = all.filter((attempt) => {
      const time = attemptTime(attempt)
      if (time === null) return fromDay === null && toDay === null
      const day = vnDay(time)
      return (fromDay === null || day >= fromDay) && (toDay === null || day <= toDay)
    })
    const blank = findBlankAttempts(inRange, answers)

    if (report === 'students') {
      return prepare(
        studentColumns((row) => standingLabel(row.standing)),
        studentRows(students, inRange, all, blank).sort((a, b) =>
          (a.student.className ?? '').localeCompare(b.student.className ?? '', 'vi') ||
          a.student.name.localeCompare(b.student.name, 'vi')
        ),
        'bao-cao-hoc-sinh',
        'Theo học sinh'
      )
    }
    if (report === 'exams') {
      return prepare(examColumns, examRows(scope.exams, inRange, blank), 'bao-cao-de', 'Theo đề')
    }
    const rows: AttemptExportRow[] = inRange
      .filter((attempt) => isSubmittedStatus(attempt.status))
      .sort((a, b) => (attemptTime(b) ?? 0) - (attemptTime(a) ?? 0))
      .flatMap((attempt) => {
        const student = studentById.get(attempt.studentId)
        const exam = examById.get(attempt.examId)
        return student && exam ? [{ attempt, student, exam, blank: blank.has(attempt.id) }] : []
      })
    return prepare(attemptColumns, rows, 'bang-diem', 'Bảng điểm')
  }, [badRange, classId, data, examId, fromDay, report, toDay])

  const examsWithAttempts = useMemo(() => {
    if (!data) return []
    const used = new Set(data.scope.attempts.map((attempt) => attempt.examId))
    return data.scope.exams.filter((exam) => used.has(exam.id)).sort((a, b) => a.title.localeCompare(b.title, 'vi'))
  }, [data])

  const isHomework = report === 'homework'

  return (
    <div className="min-h-screen">
      <AdminHeader title="Xuất báo cáo" subtitle="Tải bảng điểm và số liệu ra Excel hoặc CSV" />

      {error ? (
        <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
          <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-5 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Không đọc được dữ liệu để xuất. {error}
            </span>
            <button type="button" onClick={retry} className="w-fit rounded font-semibold underline-offset-4 hover:underline">
              Thử lại
            </button>
          </div>
        </div>
      ) : !data ? (
        <PageLoader label="Đang đọc dữ liệu báo cáo..." className="min-h-[60vh]" />
      ) : (
        <div className="mx-auto grid max-w-7xl gap-6 p-4 sm:p-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:p-8">
          <div className="space-y-6">
            <fieldset className="bento-tile p-5">
              <legend className="float-left mb-3 w-full font-baloo text-lg font-semibold text-[var(--foreground)]">Loại báo cáo</legend>
              <div className="clear-both space-y-2">
                {REPORTS.map(({ id, label, description, icon: Icon }) => (
                  <label
                    key={id}
                    className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--border)] p-3 transition-colors hover:border-[var(--accent)] has-[:checked]:border-[var(--accent)] has-[:checked]:bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--accent)]"
                  >
                    <input
                      type="radio"
                      name="report"
                      value={id}
                      checked={report === id}
                      onChange={() => {
                        setReport(id)
                        setSaved(null)
                      }}
                      className="mt-1 accent-[var(--accent)]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-[var(--foreground)]">{label}</span>
                      <span className="block text-sm text-[var(--foreground-secondary)]">{description}</span>
                    </span>
                    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[var(--foreground-secondary)]" aria-hidden="true" />
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="bento-tile space-y-4 p-5 text-sm font-medium text-[var(--foreground)]">
              <label className="block">
                Lớp
                <select value={classId} onChange={(event) => setClassId(event.target.value)} className={fieldClass}>
                  <option value="all">Mọi lớp</option>
                  {data.scope.classes.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                  <option value="none">Chưa xếp lớp</option>
                </select>
              </label>
              <label className="block">
                Đề
                <select value={examId} disabled={isHomework} onChange={(event) => setExamId(event.target.value)} className={fieldClass}>
                  <option value="all">Mọi đề đã có người làm</option>
                  {examsWithAttempts.map((exam) => (
                    <option key={exam.id} value={exam.id}>{exam.title}</option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
                <label className="block">
                  Từ ngày
                  <input type="date" value={from} disabled={isHomework} onChange={(event) => setFrom(event.target.value)} className={fieldClass} />
                </label>
                <label className="block">
                  Đến ngày
                  <input
                    type="date"
                    value={to}
                    disabled={isHomework}
                    onChange={(event) => setTo(event.target.value)}
                    aria-invalid={badRange || undefined}
                    aria-describedby={badRange ? 'report-range-error' : undefined}
                    className={fieldClass}
                  />
                </label>
              </div>
              {badRange && !isHomework && (
                <p id="report-range-error" role="alert" className="text-sm font-medium text-rose-800 dark:text-rose-300">
                  Ngày bắt đầu đang sau ngày kết thúc.
                </p>
              )}
              {isHomework && (
                <p className="text-sm font-normal text-[var(--foreground-secondary)]">Báo cáo bài tập chỉ lọc theo lớp.</p>
              )}
            </div>
          </div>

          <Panel
            title="Xem trước"
            note={
              !prepared ? undefined
              : prepared.count === 0 ? 'Không có dòng nào khớp bộ lọc.'
              : prepared.count > PREVIEW_ROWS ? `${prepared.count.toLocaleString('vi-VN')} dòng, đang hiện ${PREVIEW_ROWS} dòng đầu.`
              : `${prepared.count} dòng.`
            }
            action={
              <ExportButtons
                disabled={!prepared || prepared.count === 0}
                onExport={async (format) => {
                  setSaved(null)
                  if (prepared) setSaved(await prepared.download(format))
                }}
              />
            }
          >
            <p role="status" className={saved ? 'mb-3 text-sm font-medium text-teal-800 dark:text-teal-300' : 'sr-only'}>
              {saved ? `Đã tải xuống ${saved}` : ''}
            </p>
            {!prepared || prepared.count === 0 ? (
              <EmptyNote title="Chưa có gì để xuất">Đổi lớp, đề hoặc khoảng ngày để có dữ liệu.</EmptyNote>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-[var(--border)]" tabIndex={0} role="region" aria-label="Bảng xem trước, cuộn ngang được">
                <table className="w-max min-w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-xs text-[var(--foreground-secondary)]">
                      {prepared.headers.map((header) => (
                        <th key={header} scope="col" className="whitespace-nowrap px-3 py-2.5 font-medium">{header}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {prepared.preview.map((cells, rowIndex) => (
                      <tr key={rowIndex} className="border-b border-[var(--border)] last:border-0">
                        {cells.map((cell, index) => (
                          <td key={prepared.headers[index]} className="max-w-64 truncate px-3 py-2.5 text-[var(--foreground)]" title={cell}>
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  )
}
