'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, RefreshCcw } from 'lucide-react'
import {
  AdminHeader,
  InboxPanel,
  QuickActions,
  RecentExamsList,
  RecentFeedbackList,
  type InboxItem,
} from '@/components/admin'
import WeekPulse from '@/components/admin/WeekPulse'
import { createClient } from '@/lib/supabase/client'

interface RecentExam {
  id: string
  title: string
  questionCount: number
  createdAt: string
}

interface Feedback {
  id: string
  studentName: string
  examTitle: string
  /** `null` khi câu hỏi không nằm trong đề nào. */
  position: string | null
  content: string
  createdAt: string
  status: 'pending' | 'reviewed' | 'resolved'
}

interface Counts {
  /** Bài tự luận đang chờ giáo viên duyệt. `null` khi cột chưa tồn tại trên DB. */
  pendingEssays: number | null
  /** Bài tập về nhà đã nộp, còn câu tự luận chưa chấm nên chưa có điểm. */
  pendingHomeworkEssays: number | null
  pendingFeedbacks: number | null
  uncoveredTheories: number | null
}

const EMPTY_COUNTS: Counts = {
  pendingEssays: null,
  pendingHomeworkEssays: null,
  pendingFeedbacks: null,
  uncoveredTheories: null,
}

function formatTimeAgo(dateString: string): string {
  const diffMs = Date.now() - new Date(dateString).getTime()
  const diffMins = Math.floor(diffMs / 60000)
  const diffHours = Math.floor(diffMs / 3600000)
  const diffDays = Math.floor(diffMs / 86400000)

  if (diffMins < 60) return `${diffMins} phút trước`
  if (diffHours < 24) return `${diffHours} giờ trước`
  if (diffDays < 7) return `${diffDays} ngày trước`
  return `${Math.floor(diffDays / 7)} tuần trước`
}

function mapFeedbackStatus(status: string): Feedback['status'] {
  if (status === 'fixed') return 'resolved'
  if (status === 'reviewed') return 'reviewed'
  return 'pending'
}

export default function AdminDashboard() {
  const supabase = useMemo(() => createClient(), [])
  const [counts, setCounts] = useState<Counts>(EMPTY_COUNTS)
  const [recentExams, setRecentExams] = useState<RecentExam[]>([])
  const [recentFeedbacks, setRecentFeedbacks] = useState<Feedback[]>([])
  const [loading, setLoading] = useState(true)
  /** Do `WeekPulse` tính; `undefined` = đang tính. */
  const [overdueHomeworks, setOverdueHomeworks] = useState<number | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  const fetchDashboardData = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      // Mỗi truy vấn độc lập: một cái hỏng không được làm trắng cả trang.
      // `head: true` chỉ lấy count, không kéo dòng về client — khác với bản cũ
      // tải toàn bộ `exam_attempts` rồi đếm distinct bằng Set trong browser.
      const [essayRes, homeworkEssayRes, feedbackRes, theoryRes, targetRes, examsRes, feedbackListRes] =
        await Promise.allSettled([
          supabase
            .from('exam_attempts')
            .select('id', { count: 'exact', head: true })
            .eq('grading_status', 'pending_review'),
          // Bài tập nộp rồi mà chưa có điểm chỉ xảy ra khi còn câu tự luận chờ chấm
          // (`submit_homework_attempt`, 20261222).
          supabase
            .from('homework_attempts')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'submitted')
            .is('score', null),
          supabase
            .from('question_feedbacks')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'pending'),
          supabase.from('theories').select('id').eq('is_published', true),
          supabase.from('homework_knowledge_targets').select('theory_id'),
          supabase
            .from('exams')
            .select('id, title, created_at, exam_questions(count)')
            .order('created_at', { ascending: false })
            .limit(5),
          supabase
            .from('question_feedbacks')
            .select(`
              id,
              message,
              status,
              created_at,
              profiles!student_id(full_name),
              questions!question_id(
                content,
                exam_questions(
                  part_number,
                  order_in_part,
                  exams(title)
                )
              )
            `)
            .order('created_at', { ascending: false })
            .limit(5),
        ])

      const countOf = (result: PromiseSettledResult<{ count: number | null; error: unknown }>) => {
        if (result.status !== 'fulfilled' || result.value.error) return null
        return result.value.count ?? null
      }

      // Chuyên đề chưa được giao bài tập nào. Với quyết định "cây kỹ năng chỉ
      // dùng homework được giao", đây là chỉ báo vận hành quan trọng nhất:
      // không giao bài thì node không có tín hiệu năng lực nào.
      let uncoveredTheories: number | null = null
      if (
        theoryRes.status === 'fulfilled' && !theoryRes.value.error &&
        targetRes.status === 'fulfilled' && !targetRes.value.error
      ) {
        const covered = new Set(
          ((targetRes.value.data || []) as Array<{ theory_id: string }>).map((row) => row.theory_id)
        )
        const published = (theoryRes.value.data || []) as Array<{ id: string }>
        uncoveredTheories = published.filter((row) => !covered.has(row.id)).length
      }

      setCounts({
        pendingEssays: countOf(essayRes as PromiseSettledResult<{ count: number | null; error: unknown }>),
        pendingHomeworkEssays: countOf(homeworkEssayRes as PromiseSettledResult<{ count: number | null; error: unknown }>),
        pendingFeedbacks: countOf(feedbackRes as PromiseSettledResult<{ count: number | null; error: unknown }>),
        uncoveredTheories,
      })

      // `supabase-js` không ném lỗi khi truy vấn sai. Danh sách góp ý từng đọc một
      // cột không có thật nên luôn hiện "Chưa có góp ý nào" mà không ai biết.
      const listFailed = [examsRes, feedbackListRes].some(
        (result) => result.status === 'rejected' || result.value.error
      )
      if (listFailed) setError('Một phần dữ liệu không tải được, danh sách bên dưới có thể thiếu.')

      if (examsRes.status === 'fulfilled' && examsRes.value.data) {
        setRecentExams(
          examsRes.value.data.map((exam) => {
            const questions = exam.exam_questions as unknown as Array<{ count: number }> | null
            return {
              id: exam.id,
              title: exam.title,
              questionCount: questions?.[0]?.count || 0,
              createdAt: formatTimeAgo(exam.created_at),
            }
          })
        )
      }

      if (feedbackListRes.status === 'fulfilled' && feedbackListRes.value.data) {
        setRecentFeedbacks(
          feedbackListRes.value.data.map((row) => {
            const question = row.questions as unknown as {
              exam_questions?: Array<{ part_number: number; order_in_part: number; exams?: { title?: string } }>
            } | null
            const examQuestion = question?.exam_questions?.[0]
            const profile = row.profiles as unknown as { full_name?: string } | null
            return {
              id: row.id,
              studentName: profile?.full_name || 'Học sinh',
              examTitle: examQuestion?.exams?.title || 'Câu trong ngân hàng',
              position: examQuestion ? `Phần ${examQuestion.part_number}, câu ${examQuestion.order_in_part}` : null,
              content: row.message,
              createdAt: formatTimeAgo(row.created_at),
              status: mapFeedbackStatus(row.status),
            }
          })
        )
      }

      const allFailed = [essayRes, feedbackRes, examsRes].every(
        (result) => result.status === 'rejected'
      )
      if (allFailed) throw new Error('Không tải được dữ liệu tổng quan.')
    } catch (dashboardError) {
      console.error('Dashboard fetch error:', dashboardError)
      setError('Không tải được dữ liệu tổng quan. Vui lòng thử lại.')
    } finally {
      setLoading(false)
    }
  }, [supabase])

  useEffect(() => {
    void fetchDashboardData()
  }, [fetchDashboardData])

  const inboxItems: InboxItem[] = [
    {
      id: 'essays',
      label: 'Bài thi tự luận chờ duyệt',
      count: counts.pendingEssays,
      href: '/admin/analytics?tab=exams',
      note: counts.pendingEssays === null ? 'Chưa bật chấm tự luận' : 'Học sinh chưa thấy điểm tổng',
      tone: 'rose',
    },
    {
      id: 'homework-essays',
      label: 'Bài tập tự luận chờ chấm',
      count: counts.pendingHomeworkEssays,
      href: '/admin/homework',
      note: 'Học sinh đã nộp, chưa có điểm',
      tone: 'rose',
    },
    {
      id: 'feedbacks',
      label: 'Góp ý chưa xem',
      count: counts.pendingFeedbacks,
      href: '/admin/feedback',
      tone: 'amber',
    },
    {
      id: 'overdue',
      label: 'Lượt bài tập quá hạn chưa nộp',
      count: overdueHomeworks ?? null,
      loading: overdueHomeworks === undefined,
      href: '/admin/analytics?tab=homework',
      note: 'Tính cả em chưa mở bài',
      tone: 'amber',
    },
    {
      id: 'uncovered',
      label: 'Chuyên đề chưa có bài tập',
      count: counts.uncoveredTheories,
      href: '/admin/knowledge-links',
      note: 'Cây kỹ năng chưa đo được các bài này',
      tone: 'teal',
    },
  ]

  return (
    <div className="min-h-screen">
      <AdminHeader title="Tổng quan" subtitle="Việc đang chờ và nhịp học của tuần" />

      <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
        {error && (
          <div
            className="flex flex-col gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100 sm:flex-row sm:items-center sm:justify-between"
            role="alert"
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </span>
            <button
              type="button"
              onClick={() => void fetchDashboardData()}
              className="inline-flex w-fit items-center gap-2 rounded font-semibold hover:underline"
            >
              <RefreshCcw className="h-4 w-4" aria-hidden="true" />
              Thử lại
            </button>
          </div>
        )}

        <QuickActions />

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <WeekPulse onOverdue={setOverdueHomeworks} />
          <InboxPanel items={inboxItems} loading={loading} />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <RecentFeedbackList feedbacks={recentFeedbacks} loading={loading} />
          <RecentExamsList exams={recentExams} loading={loading} />
        </div>
      </div>
    </div>
  )
}
