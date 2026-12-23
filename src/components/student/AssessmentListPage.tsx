/**
 * Danh sách đề của học sinh: MỘT danh sách cho cả Thi thử và Ôn tập (20261225).
 *
 * Trước bản này có hai trang, `/student/practice` và `/student/exams`, vì chế độ gắn cứng
 * vào đề. Nay chế độ nằm ở từng lượt làm (`exam_attempts.attempt_mode`): học sinh bấm vào
 * đề rồi mới chọn, ở `/exam/prepare/:id`. Trang này KHÔNG bắt đầu lượt nào, chỉ dẫn tới
 * trang đó hoặc mở lại lượt đang dở.
 *
 * `exams.exam_mode` ở đây chỉ còn nghĩa là LOẠI ĐỀ: `simulation` có giới hạn lượt và
 * thường chọn được cả hai chế độ; `practice` chỉ để ôn, không giới hạn lượt. Chế độ thật
 * sự chọn được do database trả lời ở trang chuẩn bị, trang này không đoán.
 *
 * RLS quyết định học sinh thấy đề nào: đề Công khai cho mọi học sinh, đề Riêng cho gói
 * `full`. Không lọc thêm theo gói ở client.
 *
 * Ràng buộc ngữ nghĩa của cột thành tích (docs/STUDENT_SKILL_TREE_REDESIGN.md mục 7.1):
 *
 *   Đề chưa làm KHÔNG hiện `0%`. "Chưa có kết quả" và "được 0 điểm" là hai chuyện khác
 *   nhau; vẽ vòng 0% cho cả hai là đúng loại nhầm lẫn đã sinh ra lỗi node emerald "Đã đạt
 *   80%" khi học sinh sai toàn bộ. Điểm Thi thử và điểm Ôn tập cũng không trộn vào nhau.
 */

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Hourglass,
  Lock,
  Play,
  RotateCcw,
  Search,
  Ticket,
  Trophy,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  ATTEMPT_MODE_LABEL,
  attemptPath,
  attemptsLeft,
  readAttemptMode,
  summarizeAttempts,
  type AttemptMode,
  type AttemptSummary,
} from '@/lib/exam/attempt-mode'
import ProgressRing from '@/components/viz/ProgressRing'
import PageHero from '@/components/student/PageHero'
import PageSkeleton from '@/components/fragma/PageSkeleton'
import SlidingTabs from '@/components/fragma/SlidingTabs'

/** Lọc theo việc học sinh đã làm gì với đề. */
type FilterKey = 'all' | 'in_progress' | 'not_started' | 'completed'

/** Lọc theo loại đề. */
export type ExamKindFilter = 'all' | 'thi' | 'on-tap'

interface OpenAttempt {
  id: string
  mode: AttemptMode
  /** Số câu đã lưu. Chỉ lượt Ôn tập lưu lên server; lượt Thi thử lưu nháp trên máy. */
  answered: number | null
  /** Lượt Thi thử đã quá giờ mà chưa nộp. */
  expired: boolean
}

interface AssessmentItem {
  id: string
  title: string
  description: string | null
  subject: string
  duration: number
  /** Đề chỉ để ôn tập: không đồng hồ, không giới hạn lượt. */
  practiceOnly: boolean
  /** Đề Riêng của lớp thầy dạy. */
  isPrivate: boolean
  summary: AttemptSummary
  /** `null` = không giới hạn. */
  attemptsLeft: number | null
  maxAttempts: number | null
  open: OpenAttempt | null
  /** Lượt nộp gần nhất, để xem lại. Trang kết quả tự áp luật công bố đáp án của đề. */
  reviewAttemptId: string | null
}

interface AttemptRow {
  id: string
  exam_id: string
  score: number | null
  status: string | null
  grading_status: string | null
  attempt_mode: string | null
  start_time: string | null
  submit_time: string | null
}

const STATUS_FILTERS: Array<{ value: FilterKey; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'in_progress', label: 'Đang làm' },
  { value: 'not_started', label: 'Chưa làm' },
  { value: 'completed', label: 'Đã làm' },
]

const KIND_FILTERS: Array<{ value: ExamKindFilter; label: string }> = [
  { value: 'all', label: 'Mọi đề' },
  { value: 'thi', label: 'Đề thi' },
  { value: 'on-tap', label: 'Đề chỉ ôn tập' },
]

/** Thang điểm của cả hệ thống là 0-10 (docs/SCORING.md). */
const MAX_SCORE = 10

/** Mốc thời gian để so; thiếu hay hỏng thì xếp cuối, không làm `sort` rối vì NaN. */
function stamp(value: string | null | undefined): number {
  const parsed = value ? Date.parse(value) : Number.NaN
  return Number.isFinite(parsed) ? parsed : 0
}

/** Điểm 0-10 quy sang phần trăm của điểm tối đa. Kẹp lại để dữ liệu xấu không vẽ tràn vòng. */
function scorePercent(score: number): number {
  return Math.max(0, Math.min(100, Math.round((score / MAX_SCORE) * 100)))
}

type ItemState = 'in_progress' | 'completed' | 'not_started'

function stateOf(item: AssessmentItem): ItemState {
  if (item.open) return 'in_progress'
  if (item.summary.submitted > 0) return 'completed'
  return 'not_started'
}

/** Màu dải cạnh ô. Giá trị CSS thô vì `--rail` không nhận tên utility. */
const RAIL: Record<ItemState, string> = {
  in_progress: '#f59e0b',
  completed: '#10b981',
  not_started: 'var(--border)',
}

export default function AssessmentListPage({ initialKind = 'all' }: { initialKind?: ExamKindFilter }) {
  const supabase = useMemo(() => createClient(), [])

  const [items, setItems] = useState<AssessmentItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterStatus, setFilterStatus] = useState<FilterKey>('all')
  const [filterKind, setFilterKind] = useState<ExamKindFilter>(initialKind)
  const [studentGrade, setStudentGrade] = useState<number | null>(null)

  const fetchItems = useCallback(async () => {
    setLoading(true)
    setLoadError(false)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      /*
        KHỐI CỦA HỌC SINH LẤY QUA RPC, KHÔNG ĐỌC `profiles.grade`: cột đó NULL ở hầu hết
        hồ sơ. `get_my_grade()` suy khối từ lớp (xem `20260908_get_my_grade.sql`).
        RPC lỗi thì `grade` về `null` và trang không lọc gì.
      */
      const { data: gradeValue } = await supabase.rpc('get_my_grade')
      const grade = typeof gradeValue === 'number' ? gradeValue : null
      setStudentGrade(grade)

      let query = supabase
        .from('exams')
        .select('id, title, description, subject, duration, grade, exam_mode, is_public, max_attempts, show_results_immediately, created_at')
        .eq('is_published', true)
        .in('exam_mode', ['simulation', 'practice'])
        .order('created_at', { ascending: false })

      /*
        `exams.grade = NULL` nghĩa là ĐỀ CHO MỌI LỚP, không phải "đề bị lỗi", nên đề chưa
        gán lớp vẫn hiện. Khối chưa biết (học sinh chưa được xếp lớp) thì KHÔNG lọc gì:
        giấu nội dung của người mà mình không phân loại nổi là phạt học sinh vì một ô dữ
        liệu giáo viên chưa kịp điền.
      */
      if (grade) query = query.or(`grade.is.null,grade.eq.${grade}`)

      const { data: exams, error } = await query
      if (error) throw error

      const examIds = (exams || []).map((exam) => exam.id)
      let attempts: AttemptRow[] = []
      if (examIds.length > 0) {
        const { data, error: attemptsError } = await supabase
          .from('exam_attempts')
          .select('id, exam_id, score, status, grading_status, attempt_mode, start_time, submit_time')
          .eq('student_id', user.id)
          .in('exam_id', examIds)
        // Thiếu dữ liệu lượt làm thì MỌI đề trông như chưa làm, còn đủ lượt. Báo lỗi
        // thay vì hiện một danh sách sai.
        if (attemptsError) throw attemptsError
        attempts = (data || []) as AttemptRow[]
      }

      const openPracticeIds = attempts
        .filter((row) => row.status === 'in_progress' && row.attempt_mode === 'practice')
        .map((row) => row.id)
      const answeredCounts = new Map<string, number>()
      if (openPracticeIds.length > 0) {
        const { data: answerRows } = await supabase
          .from('student_answers')
          .select('attempt_id')
          .in('attempt_id', openPracticeIds)
        for (const row of answerRows || []) {
          answeredCounts.set(row.attempt_id, (answeredCounts.get(row.attempt_id) || 0) + 1)
        }
      }

      const now = Date.now()
      setItems((exams || []).map((exam): AssessmentItem => {
        const rows = attempts.filter((row) => row.exam_id === exam.id)
        const summary = summarizeAttempts(rows, { resultsReleased: exam.show_results_immediately === true })
        const openRow = rows.find((row) => row.status === 'in_progress')
        const openMode = readAttemptMode(openRow?.attempt_mode)
        const latestSubmitted = rows
          .filter((row) => row.status === 'submitted' || row.status === 'graded')
          .sort((a, b) => stamp(b.submit_time) - stamp(a.submit_time))[0]

        return {
          id: exam.id,
          title: exam.title,
          description: exam.description,
          subject: exam.subject,
          duration: exam.duration,
          practiceOnly: exam.exam_mode === 'practice',
          isPrivate: exam.is_public !== true,
          summary,
          attemptsLeft: attemptsLeft(exam, summary.submitted),
          maxAttempts: exam.max_attempts ?? 1,
          open: openRow && openMode
            ? {
                id: openRow.id,
                mode: openMode,
                answered: openMode === 'practice' ? answeredCounts.get(openRow.id) || 0 : null,
                expired:
                  openMode === 'simulation'
                  && exam.duration > 0
                  && stamp(openRow.start_time) + exam.duration * 60_000 < now,
              }
            : null,
          reviewAttemptId: latestSubmitted?.id || null,
        }
      }))
    } catch (error) {
      console.error('Error fetching exams:', error)
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }, [supabase])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void fetchItems()
    }, 0)
    return () => window.clearTimeout(timeoutId)
  }, [fetchItems])

  // Chỉ học sinh gói `full` thấy cả hai loại. Một loại thôi thì hàng lọc này là nhiễu,
  // và bộ lọc đến từ đường dẫn cũ không được làm trống danh sách.
  const hasBothKinds = items.some((item) => item.practiceOnly) && items.some((item) => !item.practiceOnly)
  const kind = hasBothKinds ? filterKind : 'all'

  const filtered = items.filter((item) => {
    const needle = searchQuery.trim().toLowerCase()
    const matchesSearch =
      !needle ||
      item.title.toLowerCase().includes(needle) ||
      item.subject.toLowerCase().includes(needle)

    return (
      matchesSearch
      && (filterStatus === 'all' || stateOf(item) === filterStatus)
      && (kind === 'all' || (kind === 'on-tap') === item.practiceOnly)
    )
  })

  // Tóm tắt ở đầu trang tính từ chính mảng đã tải, nên không thêm truy vấn nào và
  // không thể lệch với danh sách bên dưới.
  const doneCount = items.filter((item) => item.summary.submitted > 0).length
  const openCount = items.filter((item) => item.open).length
  const examScores = items
    .map((item) => item.summary.bestSimulation)
    .filter((value): value is number => value !== null)
  const topScore = examScores.length ? Math.max(...examScores) : null

  if (loading) {
    return <PageSkeleton label="Đang tải danh sách đề..." toolbar />
  }

  if (loadError) {
    return (
      <main className="min-h-screen p-4 lg:p-6">
        <div className="bento-tile mx-auto max-w-md p-8 text-center" role="alert">
          <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-amber-600" aria-hidden="true" />
          <h1 className="font-baloo text-xl font-bold text-slate-800 dark:text-white">Chưa tải được danh sách đề</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Bạn kiểm tra kết nối mạng rồi thử lại.</p>
          <button
            type="button"
            onClick={() => void fetchItems()}
            className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Thử lại
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen p-4 lg:p-6">
      <div className="mx-auto max-w-4xl">
        <PageHero
          icon={FileText}
          kicker="Thi thử và ôn tập"
          title="Đề thi"
          badge={
            studentGrade ? (
              <span className="rounded-full bg-teal-100 px-2.5 py-0.5 font-sans text-xs font-medium text-teal-700 dark:bg-teal-900/40 dark:text-teal-300">
                Lớp {studentGrade}
              </span>
            ) : undefined
          }
          description="Bấm vào một đề rồi chọn Thi thử (có đồng hồ) hoặc Ôn tập (không đồng hồ)."
          glyph="f(x)"
          aside={
            <dl className="flex flex-wrap gap-2">
              <SummaryChip label="đề" value={String(items.length)} />
              {openCount > 0 && (
                <SummaryChip
                  label="đang làm dở"
                  value={String(openCount)}
                  className="border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
                />
              )}
              <SummaryChip
                label="đã làm"
                value={String(doneCount)}
                className="border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
              />
              {/* Chưa có điểm Thi thử thì hiện dấu gạch, không hiện "0,0". */}
              <SummaryChip
                label="Thi thử cao nhất"
                value={topScore === null ? '—' : topScore.toFixed(1)}
                className="border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-900 dark:bg-teal-950/30 dark:text-teal-200"
              />
            </dl>
          }
        />

        <div className="animate-dash-in-1 mb-6 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                aria-label="Tìm đề"
                placeholder="Tìm đề..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[var(--background-raised)] py-2.5 pl-10 pr-4 text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <SlidingTabs
              label="Lọc theo trạng thái"
              options={STATUS_FILTERS}
              value={filterStatus}
              onChange={setFilterStatus}
            />
          </div>
          {hasBothKinds && (
            <SlidingTabs label="Lọc theo loại đề" options={KIND_FILTERS} value={kind} onChange={setFilterKind} />
          )}
        </div>

        <div className="animate-list-stagger space-y-3">
          {filtered.length === 0 ? (
            <div className="bento-tile p-8 sm:p-12 text-center">
              <FileText className="mx-auto mb-3 h-12 w-12 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <p className="text-slate-600 dark:text-slate-300">
                {items.length > 0 ? 'Không có đề nào khớp bộ lọc.' : 'Chưa có đề nào dành cho bạn.'}
              </p>
            </div>
          ) : (
            filtered.map((item) => <AssessmentCard key={item.id} item={item} />)
          )}
        </div>
      </div>
    </main>
  )
}

/**
 * `flex-row-reverse` chứ không đảo thứ tự thẻ: `<dl>` bắt buộc `<dt>` đứng trước
 * `<dd>` trong DOM, còn thị giác thì cần số đứng trước nhãn. Một class giải quyết
 * cả hai, thay vì viết HTML sai để lấy đúng bố cục.
 */
function SummaryChip({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div
      className={`inline-flex flex-row-reverse items-baseline gap-2 rounded-xl border px-3 py-2 ${
        className || 'border-slate-300 bg-[var(--background-raised)] text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
      }`}
    >
      <dt className="text-xs font-medium">{label}</dt>
      <dd className="font-baloo text-lg font-bold leading-none tabular-nums">{value}</dd>
    </div>
  )
}

const TAG = 'inline-flex items-center gap-1 rounded-md px-2 py-1'

function AssessmentCard({ item }: { item: AssessmentItem }) {
  const state = stateOf(item)

  return (
    <article
      className="bento-tile bento-rail p-4 sm:p-5"
      style={{ '--rail': RAIL[state] } as React.CSSProperties}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch sm:gap-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-slate-800 dark:text-white">{item.title}</h2>
            {/* Trạng thái = màu + icon + chữ (DESIGN_SYSTEM.md). */}
            {item.open && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                {item.open.expired
                  ? <Hourglass className="h-3 w-3" aria-hidden="true" />
                  : <Clock className="h-3 w-3" aria-hidden="true" />}
                {item.open.expired ? 'Hết giờ, chưa nộp' : `Đang làm dở ${ATTEMPT_MODE_LABEL[item.open.mode]}`}
              </span>
            )}
            {state === 'completed' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Đã làm {item.summary.submitted} lượt
              </span>
            )}
          </div>

          {item.description && (
            <p className="mt-1.5 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{item.description}</p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className={`${TAG} bg-teal-50 font-medium text-teal-700 dark:bg-teal-950/40 dark:text-teal-300`}>
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {item.practiceOnly || item.duration <= 0 ? 'Không giới hạn thời gian' : `Thi thử ${item.duration} phút`}
            </span>
            <span className={`${TAG} bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300`}>
              {item.subject}
            </span>
            <span className={`${TAG} bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300`}>
              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
              {item.attemptsLeft === null
                ? 'Không giới hạn lượt'
                : item.attemptsLeft === 0
                  ? `Hết lượt (${item.maxAttempts}/${item.maxAttempts})`
                  : `Còn ${item.attemptsLeft}/${item.maxAttempts} lượt`}
            </span>
            {item.isPrivate && (
              <span className={`${TAG} bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300`}>
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Dành cho lớp
              </span>
            )}
            {item.open?.answered !== null && item.open?.answered !== undefined && (
              <span className="font-medium text-amber-700 dark:text-amber-300">
                Đã trả lời {item.open.answered} câu
              </span>
            )}
          </div>
        </div>

        <AchievementColumn item={item} state={state} />
      </div>
    </article>
  )
}

/**
 * Cột thành tích + hành động.
 *
 *   - có điểm Thi thử  → vòng theo điểm Thi thử cao nhất (kể cả 0 điểm);
 *   - chỉ có điểm Ôn tập → vòng theo điểm Ôn tập, NÓI RÕ là Ôn tập;
 *   - đã nộp mà chưa có điểm → chờ chấm hoặc chưa công bố, không vẽ vòng 0%;
 *   - chưa nộp lần nào → ô rỗng có chủ đích.
 */
function AchievementColumn({ item, state }: { item: AssessmentItem; state: ItemState }) {
  const { bestSimulation, bestPractice, waiting } = item.summary
  const ringScore = bestSimulation ?? bestPractice
  const ringMode: AttemptMode = bestSimulation !== null ? 'simulation' : 'practice'
  const buttonClass =
    'inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 dark:focus:ring-offset-slate-800'

  return (
    <div className="flex items-center gap-4 border-t border-slate-200 pt-4 dark:border-slate-700 sm:w-40 sm:shrink-0 sm:flex-col sm:justify-center sm:gap-3 sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
      <div className="flex shrink-0 flex-col items-center gap-1.5 text-center">
        {ringScore !== null ? (
          <>
            <ProgressRing
              value={scorePercent(ringScore)}
              size={64}
              thickness={6}
              tone={ringScore >= 8 ? 'emerald' : ringScore >= 5 ? 'amber' : 'rose'}
              ariaLabel={`${ATTEMPT_MODE_LABEL[ringMode]} cao nhất ${ringScore.toFixed(1)} trên ${MAX_SCORE}`}
            />
            <p className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Trophy className="h-3 w-3" aria-hidden="true" />
              {ATTEMPT_MODE_LABEL[ringMode]} {ringScore.toFixed(1)}/{MAX_SCORE}
            </p>
            {ringMode === 'simulation' && bestPractice !== null && (
              <p className="text-xs text-slate-500 dark:text-slate-400">Ôn tập {bestPractice.toFixed(1)}/{MAX_SCORE}</p>
            )}
          </>
        ) : (
          <>
            {/* Vòng gạch đứt, KHÔNG phải vòng 0%. Hình cũng phải nói "chưa đo". */}
            <div
              className="flex h-16 w-16 items-center justify-center rounded-full border-[3px] border-dashed border-slate-300 text-slate-400 dark:border-slate-600 dark:text-slate-500"
              aria-hidden="true"
            >
              {waiting
                ? <Hourglass className="h-6 w-6" />
                : state === 'in_progress' ? <Clock className="h-6 w-6" /> : <Play className="h-5 w-5" />}
            </div>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {waiting ? 'Chưa có điểm' : state === 'in_progress' ? 'Chưa nộp lần nào' : 'Chưa có kết quả'}
            </p>
          </>
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-2 sm:w-full sm:flex-none">
        {/*
          Ẩn khi đang có lượt làm dở: xem lại là lộ đáp án của chính đề đang làm — tra đáp
          án rồi quay về nộp nốt thì điểm lượt đó không còn nói gì về em nữa.

          Nhãn thấy được chỉ "Xem lại" vì cột chỉ rộng 160px; lượt nào được mở và mở ra
          thấy gì nằm ở nhãn cho trình đọc màn hình và tooltip.
        */}
        {!item.open && item.reviewAttemptId && (
          <Link
            href={`/result/${item.reviewAttemptId}`}
            aria-label={`Xem lại ${item.summary.submitted > 1 ? 'lần làm gần nhất' : 'bài làm'}: ${item.title}`}
            title={`Xem kết quả ${item.summary.submitted > 1 ? 'lần làm gần nhất' : 'bài đã làm'}`}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-[9px] text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700 dark:focus:ring-offset-slate-800"
          >
            <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">Xem lại</span>
          </Link>
        )}
        {item.open ? (
          // Lượt Thi thử đi qua trang chuẩn bị: ở đó thấy giờ còn lại và nộp được bài dở.
          <Link
            href={item.open.mode === 'practice' ? attemptPath(item.open.id, 'practice') : `/exam/prepare/${item.id}`}
            aria-label={`${item.open.expired ? 'Mở để nộp' : 'Tiếp tục'}: ${item.title}`}
            className={`${buttonClass} bg-amber-700 hover:bg-amber-800 focus:ring-amber-500`}
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {item.open.expired ? 'Mở để nộp' : 'Tiếp tục'}
          </Link>
        ) : item.attemptsLeft === 0 ? null : (
          <Link
            href={`/exam/prepare/${item.id}`}
            aria-label={`${item.summary.submitted > 0 ? 'Làm lại' : 'Làm bài'}: ${item.title}`}
            className={`${buttonClass} bg-teal-600 hover:bg-teal-700 focus:ring-teal-500 dark:bg-teal-500 dark:hover:bg-teal-400`}
          >
            {item.summary.submitted > 0
              ? <RotateCcw className="h-4 w-4" aria-hidden="true" />
              : <Play className="h-4 w-4" aria-hidden="true" />}
            {item.summary.submitted > 0 ? 'Làm lại' : 'Làm bài'}
          </Link>
        )}
      </div>
    </div>
  )
}
