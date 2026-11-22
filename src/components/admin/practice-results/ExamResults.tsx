'use client'

/**
 * Bước 3 — kết quả của MỘT lớp với MỘT đề ôn tập.
 *
 * Thứ tự đọc là thứ tự câu hỏi của giáo viên: bao nhiêu em đã làm → lớp được
 * bao nhiêu điểm → điểm phân bố ra sao → từng em. Ba thẻ trên cùng là bộ lọc
 * luôn: bấm một mức điểm là danh sách chỉ còn các em ở mức đó.
 *
 * Mọi số đều tính theo điểm LẦN NỘP GẦN NHẤT của mỗi em (ôn tập cho làm lại
 * tuỳ ý — lần gần nhất là em đang ở đâu). Lần cao nhất hiện thêm ở từng dòng
 * khi nó khác lần gần nhất.
 */

import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { CheckCircle2, ChevronRight, CircleDashed, Clock, ExternalLink, Search, Users, X } from 'lucide-react'
import {
  SCORE_BANDS,
  formatRate,
  formatScore,
  scoreBand,
  sortStudentRows,
  studentStatus,
  type PracticeSort,
  type RosterStats,
  type ScoreBandKey,
  type StudentPracticeSummary,
  type StudentRowInput,
  type StudentStatus,
} from '@/lib/analytics/practice-results'
import ProgressSplit, { ProgressLegend } from './ProgressSplit'
import StepHeading from './StepHeading'
import { formatTime } from './format'

type StatusFilter = 'all' | StudentStatus

const STATUS_FILTERS: { value: StatusFilter; label: string; icon: typeof Users }[] = [
  { value: 'all', label: 'Tất cả', icon: Users },
  { value: 'submitted', label: 'Đã nộp', icon: CheckCircle2 },
  { value: 'in_progress', label: 'Đang làm', icon: Clock },
  { value: 'not_started', label: 'Chưa làm', icon: CircleDashed },
]

const SORT_LABELS: Record<PracticeSort, string> = {
  'score-desc': 'Điểm cao → thấp',
  'score-asc': 'Điểm thấp → cao',
  recent: 'Mới nộp nhất',
  name: 'Tên A–Z',
}

/** Chuỗi các lần quá dài thì chỉ giữ mấy lần cuối — xu hướng gần đây mới đáng xem. */
const MAX_HISTORY = 4

interface ExamResultsProps {
  examId: string
  /** Khoá của phạm vi đang xem (giá trị `?lop=`): đổi lớp hay đổi đề thì bộ lọc mức điểm rơi. */
  scopeKey: string
  title: string
  grade: number | null
  scopeLabel: string
  rows: readonly StudentRowInput[]
  stats: RosterStats
  /** Hiện tên lớp dưới tên em — chỉ cần khi đang xem nhiều lớp một lúc. */
  showClass: boolean
  classLabelOf: (studentId: string) => string
  /** Chữ thêm để ô tìm kiếm khớp (email). */
  searchTextOf: (studentId: string) => string
}

export default function ExamResults({
  examId,
  scopeKey,
  title,
  grade,
  scopeLabel,
  rows,
  stats,
  showClass,
  classLabelOf,
  searchTextOf,
}: ExamResultsProps) {
  const [status, setStatus] = useState<StatusFilter>('all')
  // Bộ lọc mức điểm gắn với đúng lớp + đề nó được chọn: đổi một trong hai là nó
  // tự rơi (số em mỗi mức đã khác), không cần effect.
  const filterKey = `${scopeKey}|${examId}`
  const [band, setBand] = useState<{ filterKey: string; key: ScoreBandKey } | null>(null)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<PracticeSort>('score-desc')

  const activeBand = band?.filterKey === filterKey ? band.key : null
  const activeBandInfo = SCORE_BANDS.find((item) => item.key === activeBand) ?? null

  const visible = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase('vi')
    const filtered = rows.filter((row) => {
      const rowStatus = studentStatus(row.summary)
      if (activeBand) {
        if (rowStatus !== 'submitted' || scoreBand(row.summary?.latest?.score) !== activeBand) return false
      } else if (status !== 'all' && rowStatus !== status) {
        return false
      }
      if (!needle) return true
      return `${row.name} ${searchTextOf(row.id)}`.toLocaleLowerCase('vi').includes(needle)
    })
    return sortStudentRows(filtered, sort)
  }, [rows, status, activeBand, search, sort, searchTextOf])

  const statusCount: Record<StatusFilter, number> = {
    all: stats.roster,
    submitted: stats.submitted,
    in_progress: stats.inProgress,
    not_started: stats.notStarted,
  }

  function chooseStatus(next: StatusFilter) {
    setStatus(next)
    setBand(null)
  }

  function toggleBand(key: ScoreBandKey) {
    if (activeBand === key) {
      setBand(null)
      return
    }
    setBand({ filterKey, key })
    setStatus('submitted')
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <StepHeading step={3} id="buoc-ket-qua" hint={`${scopeLabel} · ${grade ? `đề khối ${grade}` : 'đề cho mọi khối'}`}>
          {title}
        </StepHeading>
        <Link
          href={`/admin/exams/${examId}`}
          className="inline-flex items-center gap-1.5 rounded-lg text-sm font-semibold text-teal-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 dark:text-teal-300 dark:focus-visible:ring-teal-400"
        >
          Mở đề
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Phân bố điểm cần bề ngang để các thanh so được với nhau: chỉ xếp ba
          thẻ một hàng khi màn thật rộng, còn lại nó chiếm trọn một hàng riêng. */}
      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        <Card title="Đã nộp bài">
          <p className="mt-1 font-baloo text-3xl font-bold text-slate-800 dark:text-slate-100">
            {stats.submitted}
            <span className="text-lg font-semibold text-slate-500 dark:text-slate-400">/{stats.roster} em</span>
          </p>
          <div className="mt-3">
            <ProgressSplit submitted={stats.submitted} inProgress={stats.inProgress} notStarted={stats.notStarted} />
          </div>
          <div className="mt-2">
            <ProgressLegend submitted={stats.submitted} inProgress={stats.inProgress} notStarted={stats.notStarted} />
          </div>
        </Card>

        <Card title="Điểm trung bình">
          <p className="mt-1 font-baloo text-3xl font-bold text-slate-800 dark:text-slate-100">
            {stats.averageScore === null ? '–' : formatScore(stats.averageScore)}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {stats.scored > 0 ? `Lần nộp gần nhất của ${stats.scored} em` : 'Chưa em nào có điểm'}
          </p>
          {stats.highestScore !== null && stats.lowestScore !== null && (
            <dl className="mt-3 grid grid-cols-2 gap-2">
              <div>
                <dt className="text-xs text-slate-600 dark:text-slate-400">Cao nhất</dt>
                <dd className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">{formatScore(stats.highestScore)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-600 dark:text-slate-400">Thấp nhất</dt>
                <dd className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">{formatScore(stats.lowestScore)}</dd>
              </div>
            </dl>
          )}
        </Card>

        <Card title="Phân bố điểm" note="Bấm một mức để lọc danh sách" className="sm:col-span-2 2xl:col-span-1">
          <ul className="mt-2 space-y-0.5">
            {SCORE_BANDS.map((item) => {
              const count = stats.bands[item.key]
              const share = stats.scored > 0 ? count / stats.scored : 0
              const pressed = activeBand === item.key
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={() => toggleBand(item.key)}
                    disabled={count === 0 && !pressed}
                    aria-pressed={pressed}
                    className={`grid w-full grid-cols-[6rem_minmax(0,1fr)_1.75rem] items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 disabled:cursor-default dark:focus-visible:ring-teal-400 ${
                      pressed
                        ? 'bg-teal-50 ring-1 ring-teal-700 dark:bg-teal-900/40 dark:ring-teal-400'
                        : 'enabled:hover:bg-slate-100 dark:enabled:hover:bg-slate-700/60'
                    }`}
                  >
                    <span className="min-w-0 leading-tight">
                      <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">{item.label}</span>
                      <span className="block text-[11px] text-slate-600 dark:text-slate-400">{item.range}</span>
                    </span>
                    <span aria-hidden="true" className="block h-2 rounded-full bg-teal-100 dark:bg-slate-700">
                      <span className="block h-full rounded-full bg-teal-700 dark:bg-teal-400" style={{ width: `${share * 100}%` }} />
                    </span>
                    <span className="text-right text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                      {count}
                      <span className="sr-only"> em</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </Card>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-3 dark:border-slate-700 2xl:flex-row 2xl:items-center 2xl:justify-between">
          <div role="radiogroup" aria-label="Lọc theo trạng thái" className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900/60">
            {STATUS_FILTERS.map((filter) => {
              const checked = status === filter.value
              const Icon = filter.icon
              return (
                <label
                  key={filter.value}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-700 dark:has-[:focus-visible]:ring-teal-400 ${
                    checked
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="practice-results-status"
                    value={filter.value}
                    checked={checked}
                    onChange={() => chooseStatus(filter.value)}
                    className="sr-only"
                  />
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {filter.label}
                  <span className={`tabular-nums ${checked ? 'text-slate-700 dark:text-slate-200' : 'text-slate-600 dark:text-slate-400'}`}>
                    {statusCount[filter.value]}
                  </span>
                </label>
              )
            })}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="relative sm:w-64">
              <span className="sr-only">Tìm học sinh</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Tìm theo tên hoặc email…"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-teal-400"
              />
            </label>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as PracticeSort)}
              aria-label="Sắp xếp học sinh"
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:focus:border-teal-400"
            >
              {(Object.keys(SORT_LABELS) as PracticeSort[]).map((key) => (
                <option key={key} value={key}>
                  {SORT_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {activeBandInfo && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-teal-50 px-4 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-teal-900/20 dark:text-slate-200">
            Đang lọc:
            <strong className="font-semibold text-slate-900 dark:text-white">
              {activeBandInfo.label} ({activeBandInfo.range})
            </strong>
            <button
              type="button"
              onClick={() => setBand(null)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-semibold text-teal-700 hover:bg-teal-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 dark:text-teal-300 dark:hover:bg-teal-900/40 dark:focus-visible:ring-teal-400"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Bỏ lọc
            </button>
          </div>
        )}

        {visible.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-600 dark:text-slate-400">
            <Users className="mx-auto mb-2 h-8 w-8 text-slate-400" aria-hidden="true" />
            {stats.roster === 0
              ? 'Phạm vi này chưa có học sinh nào.'
              : search.trim()
                ? 'Không có em nào khớp từ khoá.'
                : 'Không có em nào ở mục này.'}
          </div>
        ) : (
          <>
            <table className="hidden w-full text-sm md:table">
              <caption className="sr-only">
                Kết quả từng học sinh — {title}, {scopeLabel}
              </caption>
              <thead className="bg-slate-50 text-left text-xs font-medium text-slate-600 dark:bg-slate-700/40 dark:text-slate-300">
                <tr>
                  <th scope="col" className="px-4 py-2.5">Học sinh</th>
                  <th scope="col" className="px-4 py-2.5">Điểm lần gần nhất</th>
                  <th scope="col" className="px-4 py-2.5">Các lần làm</th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    <span className="sr-only">Bài làm</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {visible.map((row) => (
                  <tr key={row.id} className="align-top hover:bg-slate-50 dark:hover:bg-slate-700/30">
                    <td className="whitespace-nowrap px-4 py-3">
                      <StudentName row={row} showClass={showClass} classLabelOf={classLabelOf} />
                    </td>
                    <td className="px-4 py-3">
                      <ScoreCell summary={row.summary} />
                    </td>
                    <td className="px-4 py-3">
                      <AttemptsCell summary={row.summary} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <ReviewLink summary={row.summary} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <ul className="divide-y divide-slate-100 md:hidden dark:divide-slate-700">
              {visible.map((row) => (
                <li key={row.id} className="space-y-2 px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <StudentName row={row} showClass={showClass} classLabelOf={classLabelOf} />
                    <div className="shrink-0">
                      <ScoreCell summary={row.summary} compact />
                    </div>
                  </div>
                  <AttemptsCell summary={row.summary} />
                  <ReviewLink summary={row.summary} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-400">
        Điểm là điểm thang 10 của lần nộp gần nhất. Câu Đúng/Sai chỉ tính là “đúng” khi đúng cả 4 ý; đúng một phần
        vẫn được điểm thành phần, nên điểm có thể cao hơn tỉ lệ câu đúng.
      </p>
    </div>
  )
}

function Card({
  title,
  note,
  className = '',
  children,
}: {
  title: string
  note?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={`rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800 ${className}`}>
      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</p>
      {note && <p className="text-xs text-slate-600 dark:text-slate-400">{note}</p>}
      {children}
    </div>
  )
}

function StudentName({
  row,
  showClass,
  classLabelOf,
}: {
  row: StudentRowInput
  showClass: boolean
  classLabelOf: (studentId: string) => string
}) {
  return (
    <div className="min-w-0">
      <Link
        href={`/admin/students/${row.id}`}
        className="font-medium text-slate-800 hover:text-teal-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 dark:text-slate-100 dark:hover:text-teal-300 dark:focus-visible:ring-teal-400"
      >
        {row.name}
      </Link>
      {showClass && <p className="text-xs text-slate-600 dark:text-slate-400">{classLabelOf(row.id)}</p>}
    </div>
  )
}

/** Thước điểm 0–10. Chỉ là hình: con số đứng ngay cạnh. */
function ScoreMeter({ score }: { score: number }) {
  const width = Math.max(0, Math.min(1, score / 10)) * 100
  return (
    <span aria-hidden="true" className="block h-1.5 w-16 rounded-full bg-teal-100 dark:bg-slate-700">
      <span className="block h-full rounded-full bg-teal-700 dark:bg-teal-400" style={{ width: `${width}%` }} />
    </span>
  )
}

function ScoreCell({ summary, compact = false }: { summary: StudentPracticeSummary | null; compact?: boolean }) {
  const latest = summary?.latest
  if (!latest) {
    const open = summary?.inProgress
    if (open) {
      return (
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 dark:bg-teal-900/40 dark:text-teal-200">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          Đang làm · {open.answered}
          {open.total ? `/${open.total}` : ''} câu
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200">
        <CircleDashed className="h-3.5 w-3.5" aria-hidden="true" />
        Chưa làm
      </span>
    )
  }

  return (
    <div className={compact ? 'text-right' : ''}>
      <div className={`flex items-center gap-3 ${compact ? 'justify-end' : ''}`}>
        <span className="font-baloo text-xl font-bold leading-none tabular-nums text-slate-900 dark:text-white">
          {formatScore(latest.score)}
        </span>
        {latest.score !== null && <ScoreMeter score={latest.score} />}
      </div>
      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
        {latest.correct}/{latest.total} câu đúng ({formatRate(latest.correct, latest.total)})
      </p>
    </div>
  )
}

function AttemptsCell({ summary }: { summary: StudentPracticeSummary | null }) {
  const latest = summary?.latest
  if (!summary || !latest) {
    if (summary?.inProgress) {
      return (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Mở đề {formatTime(summary.inProgress.startedAt)} · chưa nộp
        </p>
      )
    }
    return (
      <span className="text-slate-500 dark:text-slate-400">
        <span aria-hidden="true">—</span>
        <span className="sr-only">Chưa có lần làm</span>
      </span>
    )
  }

  const { history, inProgress: open } = summary
  const shown = history.slice(-MAX_HISTORY)
  const scores = history.map((item) => item.score).filter((score): score is number => score !== null)
  const highest = scores.length ? Math.max(...scores) : null

  return (
    <div className="space-y-0.5">
      <p className="text-slate-700 dark:text-slate-200">
        <span className="font-medium">{history.length.toLocaleString('vi-VN')} lần</span>
        {history.length > 1 && (
          <span className="text-slate-600 dark:text-slate-400">
            {' · '}
            {history.length > shown.length && '… → '}
            {shown.map((item) => formatScore(item.score)).join(' → ')}
          </span>
        )}
      </p>
      <p className="text-xs text-slate-600 dark:text-slate-400">
        Nộp {formatTime(latest.submittedAt)}
        {/* Chỉ nói "cao nhất" khi nó KHÁC lần gần nhất — tức em đang làm tệ đi
            so với chính mình, điều đáng để ý. */}
        {highest !== null && latest.score !== null && highest > latest.score && (
          <>
            {' · '}
            <span className="whitespace-nowrap">cao nhất {formatScore(highest)}</span>
          </>
        )}
      </p>
      {open && (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Đang làm lại · {open.answered}
          {open.total ? `/${open.total}` : ''} câu
        </p>
      )}
    </div>
  )
}

function ReviewLink({ summary }: { summary: StudentPracticeSummary | null }) {
  const latest = summary?.latest
  if (!latest) return null
  return (
    <Link
      href={`/admin/attempts/${latest.attemptId}`}
      className="inline-flex items-center gap-0.5 rounded-lg text-sm font-semibold text-teal-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 dark:text-teal-300 dark:focus-visible:ring-teal-400"
    >
      Xem bài
      <ChevronRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  )
}
