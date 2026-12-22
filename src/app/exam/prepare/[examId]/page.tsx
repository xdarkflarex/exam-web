'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { 
  ArrowLeft, 
  Play, 
  Clock, 
  AlertTriangle,
  CheckCircle,
  BookOpen,
  Ticket,
  Timer
} from 'lucide-react'
import { useLoading } from '@/contexts/LoadingContext'
import ConfirmModal from '@/components/ConfirmModal'
import PageLoader from '@/components/fragma/PageLoader'
import { withNextParam } from '@/lib/auth/next-path'
import {
  PREPARATION_BLOCK_COPY,
  classifyPreparationBlock,
  type PreparationBlock,
} from '@/lib/exam/preparation-block'

interface ExamInfo {
  id: string
  title: string
  description: string | null
  subject: string
  duration: number
  question_count: number
}

interface ExistingAttempt {
  id: string
  start_time: string
  remaining_seconds: number
}

interface ExamPreparationPayload {
  exam: ExamInfo
  existing_attempt: { id: string; start_time: string } | null
  attempt_count: number
  best_score: number | null
  // Bổ sung bởi migration 20260803; có thể vắng mặt nếu database chưa áp.
  max_attempts?: number | null
  attempts_remaining?: number | null
}

/**
 * `start_exam_attempt` raise exception có tên mã ở đầu message.
 * Ánh xạ sang tiếng Việt để học sinh biết vì sao không vào thi được,
 * thay vì spinner tắt im lặng và chỉ có lỗi 403 trong console.
 */
const START_ERROR_MESSAGES: Record<string, string> = {
  MAX_ATTEMPTS_REACHED:
    'Bạn đã dùng hết số lượt thi cho đề này. Hãy liên hệ giáo viên nếu cần mở thêm lượt.',
  FEATURE_NOT_AVAILABLE:
    'Tài khoản của bạn chưa được mở tính năng này. Hãy liên hệ giáo viên.',
  // 20261210: đề Riêng, tài khoản không thuộc nhóm học sinh của thầy.
  EXAM_PRIVATE:
    'Đề này chỉ dành cho học sinh trong lớp của thầy. Tài khoản của bạn làm được các đề công khai ở trang chủ.',
  EXAM_NOT_AVAILABLE: 'Đề thi này hiện không khả dụng.',
  EXAM_NOT_STARTED: 'Đề thi chưa tới giờ mở. Hãy quay lại sau.',
  EXAM_ENDED: 'Đề thi đã đóng, bạn không thể bắt đầu lượt mới.',
  EXAM_NOT_ASSIGNED_TO_STUDENT_CLASS: 'Đề thi này không được giao cho lớp của bạn.',
  STUDENT_ROLE_REQUIRED: 'Chỉ tài khoản học sinh mới có thể làm bài thi.',
  UNSUPPORTED_EXAM_MODE: 'Đề thi này không hỗ trợ chế độ làm bài hiện tại.',
  UNAUTHENTICATED: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
}

function describeStartError(error: { message?: string } | null): string {
  const raw = error?.message ?? ''

  for (const [code, message] of Object.entries(START_ERROR_MESSAGES)) {
    if (raw.includes(code)) return message
  }

  return 'Không thể bắt đầu bài thi. Vui lòng thử lại hoặc liên hệ giáo viên.'
}

function readAttemptId(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('attempt_id' in value)) {
    return null
  }

  const attemptId = (value as { attempt_id?: unknown }).attempt_id
  return typeof attemptId === 'string' && attemptId.length > 0 ? attemptId : null
}

export default function ExamPreparePage() {
  const router = useRouter()
  const params = useParams()
  const examId = params.examId as string
  const supabase = useMemo(() => createClient(), [])
  const { showLoading, hideLoading } = useLoading()

  const [exam, setExam] = useState<ExamInfo | null>(null)
  const [existingAttempt, setExistingAttempt] = useState<ExistingAttempt | null>(null)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [attemptCount, setAttemptCount] = useState(0)
  const [bestScore, setBestScore] = useState<number | null>(null)
  const [maxAttempts, setMaxAttempts] = useState<number | null>(null)
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  // Vì sao không mở được đề (link phát đề thường rơi vào đây khi gói chưa mở
  // thi thử). `null` khi đã tải được đề.
  const [block, setBlock] = useState<PreparationBlock | null>(null)
  // Hủy bài dở là hành động KHÔNG hoàn tác được: nó nộp bài với 0 đáp án và
  // chốt điểm. Phải hỏi lại trước khi gọi RPC (DESIGN_SYSTEM: "destructive
  // action cần confirm").
  const [showCancelModal, setShowCancelModal] = useState(false)

  const fetchExamInfo = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push(withNextParam('/login', `/exam/prepare/${examId}`))
        return
      }

      const { data: preparationData, error: preparationError } = await supabase
        .rpc('get_exam_preparation', { p_exam_id: examId })
      const preparation = preparationData as unknown as ExamPreparationPayload | null

      if (preparationError || !preparation?.exam) {
        // Trước đây: đẩy im lặng về /student/exams. Học sinh bấm link thầy
        // phát rồi thấy mình đứng ở danh sách đề mà không biết vì sao. Giờ hỏi
        // thêm hai thứ của CHÍNH MÌNH (vai trò, có mở được đề Riêng không) để
        // nói ra lý do. Không hỏi gì về chính đề này: xem preparation-block.ts.
        const [{ data: ownProfile }, { data: canOpenPrivate, error: privateError }] =
          await Promise.all([
            supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
            supabase.rpc('student_can_open_exam', { p_is_public: false }),
          ])
        setBlock(
          classifyPreparationBlock({
            errorMessage: preparationError?.message ?? null,
            role: typeof ownProfile?.role === 'string' ? ownProfile.role : null,
            canOpenPrivate:
              !privateError && typeof canOpenPrivate === 'boolean' ? canOpenPrivate : null,
          })
        )
        return
      }

      setBlock(null)
      setExam(preparation.exam)
      setAttemptCount(preparation.attempt_count || 0)
      setBestScore(typeof preparation.best_score === 'number' ? preparation.best_score : null)
      setMaxAttempts(
        typeof preparation.max_attempts === 'number' ? preparation.max_attempts : null
      )
      setAttemptsRemaining(
        typeof preparation.attempts_remaining === 'number'
          ? preparation.attempts_remaining
          : null
      )

      if (preparation.existing_attempt) {
        const startTime = new Date(preparation.existing_attempt.start_time)
        const now = new Date()
        const elapsedSeconds = Math.floor((now.getTime() - startTime.getTime()) / 1000)
        // duration = 0 → không giới hạn thời gian
        const totalSeconds = preparation.exam.duration * 60
        const remainingSeconds = preparation.exam.duration > 0
          ? Math.max(0, totalSeconds - elapsedSeconds)
          : -1

        setExistingAttempt({
          id: preparation.existing_attempt.id,
          start_time: preparation.existing_attempt.start_time,
          remaining_seconds: remainingSeconds
        })
      }

    } catch (error) {
      console.error('Error fetching exam info:', error)
      setBlock('load_failed')
    } finally {
      setLoading(false)
    }
  }, [examId, router, supabase])

  const handleRetryLoad = () => {
    setBlock(null)
    setLoading(true)
    void fetchExamInfo()
  }

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void fetchExamInfo()
    }, 0)
    return () => window.clearTimeout(timeoutId)
  }, [fetchExamInfo])

  const handleStartExam = async () => {
    if (!exam) return
    setStarting(true)
    setStartError(null)
    showLoading('Đang chuẩn bị bài thi...')

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push(withNextParam('/login', `/exam/prepare/${examId}`))
        return
      }

      const { data: attemptResult, error } = await supabase.rpc('start_exam_attempt', {
        p_exam_id: examId,
      })
      const startedAttemptId = readAttemptId(attemptResult)

      if (error || !startedAttemptId) {
        console.error('Create attempt error:', error)
        setStartError(describeStartError(error))
        hideLoading()
        setStarting(false)
        // Đồng bộ lại số lượt để UI phản ánh đúng trạng thái server.
        void fetchExamInfo()
        return
      }

      router.push(`/exam/${startedAttemptId}`)
    } catch (error) {
      console.error('Error starting exam:', error)
      setStartError('Không thể bắt đầu bài thi. Vui lòng kiểm tra kết nối và thử lại.')
      hideLoading()
      setStarting(false)
    }
  }

  const handleContinueExam = () => {
    if (existingAttempt) {
      router.push(`/exam/${existingAttempt.id}`)
    }
  }

  const handleCancelExam = async () => {
    if (!existingAttempt) return

    setShowCancelModal(false)
    setStartError(null)
    showLoading('Đang nộp bài thi...')

    try {
      // Empty submission is still finalized by the trusted database RPC.
      const { error } = await supabase.rpc('submit_exam_attempt', {
        p_attempt_id: existingAttempt.id,
        p_answers: [],
      })

      if (error) {
        console.error('Cancel exam error:', error)
        hideLoading()
        // Trước đây chỉ log ra console: spinner tắt và trang không đổi gì, nên
        // học sinh tưởng đã nộp xong trong khi bài vẫn đang dở. Phải nói ra.
        setStartError('Không nộp được bài. Bài thi của bạn vẫn đang dở dang — kiểm tra kết nối rồi thử lại.')
        return
      }

      hideLoading()
      router.push(`/result/${existingAttempt.id}`)
    } catch (error) {
      console.error('Error canceling exam:', error)
      hideLoading()
      setStartError('Lỗi kết nối. Bài thi của bạn vẫn đang dở dang — thử lại sau.')
    }
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  // `attempts_remaining` chỉ có khi database đã áp migration 20260803.
  // Nếu vắng mặt, giữ nguyên hành vi cũ: cho bấm và để server quyết định.
  // max_attempts <= 0 nghĩa là không giới hạn.
  const outOfAttempts =
    attemptsRemaining !== null &&
    attemptsRemaining <= 0 &&
    maxAttempts !== null &&
    maxAttempts > 0

  if (loading) {
    return <PageLoader label="Đang tải thông tin đề thi..." />
  }

  if (!exam) {
    // Chưa phân loại được (hiếm: RPC trả về rỗng rồi lỗi giữa chừng) thì nói
    // điều chung nhất, không đổ cho gói hay cho lớp.
    const blockKind: PreparationBlock = block ?? 'unavailable'
    const copy = PREPARATION_BLOCK_COPY[blockKind]
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
        <div className="w-full max-w-md text-center bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6 animate-fade-in-up">
          <AlertTriangle className="w-12 h-12 text-amber-500 mx-auto mb-4" aria-hidden="true" />
          <h1 className="text-lg font-semibold text-slate-800 dark:text-slate-100">
            {copy.title}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{copy.body}</p>
          <div className="mt-5 flex flex-col-reverse sm:flex-row gap-2 justify-center">
            {blockKind === 'not_student' ? (
              <button
                onClick={() => router.push('/admin')}
                className="px-4 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 dark:bg-teal-500 dark:text-teal-950 dark:hover:bg-teal-400 transition-colors"
              >
                Về khu quản trị
              </button>
            ) : blockKind === 'private_exam' ? (
              // Câu báo chỉ về trang chủ: danh mục ở đó chỉ có đề Công khai,
              // tức là đúng những đề tài khoản này làm được.
              <button
                onClick={() => router.push('/#exams')}
                className="px-4 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 dark:bg-teal-500 dark:text-teal-950 dark:hover:bg-teal-400 transition-colors"
              >
                Xem đề công khai
              </button>
            ) : (
              <button
                onClick={() => router.push('/student/exams')}
                className={
                  blockKind === 'load_failed'
                    ? 'px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors'
                    : 'px-4 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 dark:bg-teal-500 dark:text-teal-950 dark:hover:bg-teal-400 transition-colors'
                }
              >
                Về danh sách đề
              </button>
            )}
            {blockKind === 'load_failed' && (
              <button
                onClick={handleRetryLoad}
                className="px-4 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 dark:bg-teal-500 dark:text-teal-950 dark:hover:bg-teal-400 transition-colors"
              >
                Thử lại
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[var(--background)] py-8 px-4">
      <div className="max-w-2xl mx-auto">
        {/* Back Button */}
        <button
          onClick={() => router.push('/student/exams')}
          className="flex items-center gap-2 text-slate-600 dark:text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 mb-6 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Quay lại danh sách đề</span>
        </button>

        {/* Main Card */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 overflow-hidden animate-fade-in-up">
          {/* Phiếu dự thi: cuống phiếu trên bảng xanh, đường xé, rồi phần thân.
              Ba con số cần biết trước khi bấm giờ nằm hết trên cuống. */}
          <div className="board px-5 pb-7 pt-6 shadow-none! sm:px-7">
            <p className="chalk-dim text-sm font-medium">
              Phiếu dự thi{exam.subject ? ` · ${exam.subject}` : ''}
            </p>
            <h1 className="mt-1 break-words font-baloo text-2xl font-bold leading-snug sm:text-3xl">{exam.title}</h1>
            <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-4">
              <div>
                <dt className="chalk-dim flex items-center gap-1.5 text-sm">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  Thời gian
                </dt>
                <dd className="mt-0.5 text-xl font-bold">
                  {exam.duration > 0 ? `${exam.duration} phút` : 'Không giới hạn'}
                </dd>
              </div>
              <div>
                <dt className="chalk-dim flex items-center gap-1.5 text-sm">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  Số câu hỏi
                </dt>
                <dd className="mt-0.5 text-xl font-bold">{exam.question_count} câu</dd>
              </div>
              {attemptsRemaining !== null && maxAttempts !== null && maxAttempts > 0 && (
                <div>
                  <dt className="chalk-dim flex items-center gap-1.5 text-sm">
                    <Ticket className="h-4 w-4" aria-hidden="true" />
                    Lượt còn lại
                  </dt>
                  <dd className="mt-0.5 text-xl font-bold">
                    {Math.max(attemptsRemaining, 0)}/{maxAttempts}
                  </dd>
                </div>
              )}
            </dl>
          </div>
          <div className="fg-perforation" aria-hidden="true" />

          {/* Content */}
          <div className="p-4 pt-6 sm:p-6 sm:pt-7">
            {/* Description */}
            {exam.description && (
              <p className="text-slate-600 dark:text-slate-400 mb-6">
                {exam.description}
              </p>
            )}

            {/* Attempt History */}
            {attemptCount > 0 && (
              <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl p-4 mb-6">
                <div className="flex items-center gap-2 mb-2">
                  <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400" />
                  <span className="font-medium text-green-800 dark:text-green-300">
                    Đã hoàn thành {attemptCount} lần
                    {maxAttempts !== null && maxAttempts > 0 ? ` / ${maxAttempts} lượt` : ''}
                  </span>
                </div>
                {bestScore !== null && (
                  <p className="text-sm text-green-700 dark:text-green-400">
                    Điểm cao nhất: <span className="font-bold">{bestScore.toFixed(1)}</span>/10
                  </p>
                )}
              </div>
            )}

            {/* Hết lượt thi */}
            {outOfAttempts && !existingAttempt && (
              <div className="bg-slate-100 dark:bg-slate-700/50 border border-slate-300 dark:border-slate-600 rounded-xl p-4 mb-6">
                <div className="flex items-center gap-2 mb-1">
                  <AlertTriangle className="w-5 h-5 text-slate-500 dark:text-slate-400" />
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Bạn không còn lượt thi
                  </span>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Đề này giới hạn {maxAttempts} lượt và bạn đã dùng hết. Hãy liên hệ giáo
                  viên nếu cần mở thêm lượt.
                </p>
              </div>
            )}

            {/* Lỗi khi bắt đầu thi */}
            {startError && (
              <div
                role="alert"
                className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-4 mb-6"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <p className="text-sm text-red-700 dark:text-red-300">{startError}</p>
                </div>
              </div>
            )}

            {/* Existing Attempt Warning */}
            {existingAttempt && (
              <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-4 mb-6">
                <div className="flex items-center gap-2 mb-2">
                  <Timer className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                  <span className="font-medium text-amber-800 dark:text-amber-300">
                    Bạn đang có bài thi dở dang
                  </span>
                </div>
                <p className="text-sm text-amber-700 dark:text-amber-400 mb-4">
                  {existingAttempt.remaining_seconds < 0
                    ? 'Bạn có thể tiếp tục làm bất cứ lúc nào.'
                    : <>Thời gian còn lại: <span className="font-bold">{formatTime(existingAttempt.remaining_seconds)}</span></>}
                </p>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <button
                    onClick={handleContinueExam}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-medium btn-action"
                  >
                    <Play className="w-4 h-4" />
                    Tiếp tục thi
                  </button>
                  <button
                    onClick={() => setShowCancelModal(true)}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-red-500 hover:bg-red-600 text-white rounded-xl font-medium btn-action"
                  >
                    <AlertTriangle className="w-4 h-4" />
                    Nộp bài dở dang
                  </button>
                </div>
              </div>
            )}

            {/* Rules */}
            <div className="bg-slate-50 dark:bg-slate-700/50 rounded-xl p-4 mb-6">
              <h2 className="font-semibold text-slate-800 dark:text-white mb-3">
                Lưu ý trước khi thi
              </h2>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400 animate-list-stagger">
                <li className="flex items-start gap-2">
                  <span className="text-teal-500 mt-0.5">•</span>
                  Đảm bảo kết nối internet ổn định trong suốt bài thi
                </li>
                {exam.duration > 0 ? (
                  <>
                    <li className="flex items-start gap-2">
                      <span className="text-teal-500 mt-0.5">•</span>
                      Thời gian sẽ bắt đầu tính ngay khi bạn bấm “Bắt đầu thi”
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-teal-500 mt-0.5">•</span>
                      Bài thi sẽ tự động nộp khi hết thời gian
                    </li>
                  </>
                ) : (
                  <li className="flex items-start gap-2">
                    <span className="text-teal-500 mt-0.5">•</span>
                    Không giới hạn thời gian — bạn làm thoải mái và nộp khi hoàn thành
                  </li>
                )}
                <li className="flex items-start gap-2">
                  <span className="text-teal-500 mt-0.5">•</span>
                  Bạn có thể quay lại tiếp tục nếu thoát giữa chừng (thời gian vẫn tiếp tục chạy)
                </li>
              </ul>
            </div>

            {/* Action Buttons */}
            {!existingAttempt && (
              <div className="flex gap-4">
                <button
                  onClick={() => router.push('/student/exams')}
                  className="flex-1 px-6 py-3 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-medium hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors"
                >
                  Quay lại
                </button>
                <button
                  onClick={handleStartExam}
                  disabled={starting || outOfAttempts}
                  className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-teal-600 hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400 dark:text-teal-950 disabled:bg-slate-300 dark:disabled:bg-slate-600 disabled:cursor-not-allowed disabled:text-slate-500 dark:disabled:text-slate-400 text-white rounded-xl font-semibold btn-action"
                >
                  {starting ? (
                    <>
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Đang chuẩn bị...
                    </>
                  ) : outOfAttempts ? (
                    <>
                      <AlertTriangle className="w-5 h-5" />
                      Hết lượt thi
                    </>
                  ) : (
                    <>
                      <Play className="w-5 h-5" />
                      Bắt đầu thi
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Xác nhận nộp bài dở dang. Nói rõ hậu quả: bài được chốt điểm ngay với
          những gì đã làm, và không mở lại được. */}
      <ConfirmModal
        isOpen={showCancelModal}
        onClose={() => setShowCancelModal(false)}
        onConfirm={handleCancelExam}
        title="Nộp bài dở dang?"
        message="Bài thi sẽ được nộp và chấm ngay với phần bạn đã làm. Các câu chưa trả lời tính 0 điểm và bạn không mở lại được lượt thi này."
        confirmText="Nộp và xem kết quả"
        cancelText="Quay lại"
        type="danger"
      />
    </div>
  )
}
