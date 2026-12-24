'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getFeatureFlags, getMyEffectiveTier, hasFeatureAccess } from '@/lib/auth/access'
import { 
  ArrowLeft, 
  Play, 
  Clock, 
  AlertTriangle,
  CheckCircle,
  BookOpen,
  NotebookPen,
  Ticket,
  Timer
} from 'lucide-react'
import { useLoading } from '@/contexts/LoadingContext'
import ConfirmModal from '@/components/ConfirmModal'
import PageLoader from '@/components/fragma/PageLoader'
import { withNextParam } from '@/lib/auth/next-path'
import { describeAttemptError } from '@/lib/exam/attempt-errors'
import {
  ATTEMPT_MODE_LABEL,
  attemptPath,
  readAttemptMode,
  readAvailableModes,
  readStartedAttempt,
  type AttemptMode,
} from '@/lib/exam/attempt-mode'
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
  // Bổ sung bởi 20261225; vắng mặt thì coi như không biết, không coi là 0 câu.
  essay_count?: number
}

interface ExistingAttempt {
  id: string
  start_time: string
  mode: AttemptMode
  /** -1 = không có đồng hồ (lượt Ôn tập, hoặc đề không giới hạn thời gian). */
  remaining_seconds: number
}

interface ExamPreparationPayload {
  exam: ExamInfo
  existing_attempt: { id: string; start_time: string; attempt_mode?: string | null } | null
  attempt_count: number
  /** Điểm Thi thử cao nhất. Điểm Ôn tập nằm riêng, không trộn. */
  best_score: number | null
  // Hai khoá dưới bổ sung bởi 20261225.
  best_practice_score?: number | null
  modes?: unknown
  // Bổ sung bởi migration 20260803; có thể vắng mặt nếu database chưa áp.
  max_attempts?: number | null
  attempts_remaining?: number | null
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
  const [bestPracticeScore, setBestPracticeScore] = useState<number | null>(null)
  /** Các chế độ database cho phép học sinh này chọn ở đề này. */
  const [modes, setModes] = useState<AttemptMode[]>([])
  /*
    KHÔNG chọn sẵn khi có từ hai chế độ. Mỗi lượt đã bắt đầu là trừ vào giới hạn khi
    nộp và không đổi chế độ giữa chừng được, nên đây phải là một lựa chọn thật, không
    phải một ô tick sẵn mà học sinh lướt qua.
  */
  const [mode, setMode] = useState<AttemptMode | null>(null)
  const [maxAttempts, setMaxAttempts] = useState<number | null>(null)
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  // Vì sao không mở được đề (link phát đề thường rơi vào đây khi gói chưa mở
  // thi thử). `null` khi đã tải được đề.
  const [block, setBlock] = useState<PreparationBlock | null>(null)
  // Hủy bài dở là hành động KHÔNG hoàn tác được: nó nộp bài với 0 đáp án và
  // chốt điểm. Phải hỏi lại trước khi gọi RPC (DESIGN_SYSTEM: "destructive
  // action cần confirm").
  /** Gói của em có mở bảng xếp hạng không. Chưa mở thì không nhắc chuyện xếp hạng. */
  const [canSeeRanking, setCanSeeRanking] = useState(false)
  const [showCancelModal, setShowCancelModal] = useState(false)

  const fetchExamInfo = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push(withNextParam('/login', `/exam/prepare/${examId}`))
        return
      }

      const [{ data: preparationData, error: preparationError }, { data: tierRow }, flags] =
        await Promise.all([
          supabase.rpc('get_exam_preparation', { p_exam_id: examId }),
          supabase.from('profiles').select('access_tier').eq('id', user.id).maybeSingle(),
          getFeatureFlags(),
        ])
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
      setCanSeeRanking(hasFeatureAccess(await getMyEffectiveTier(tierRow?.access_tier), 'simulation', flags))
      setExam(preparation.exam)
      setAttemptCount(preparation.attempt_count || 0)
      setBestScore(typeof preparation.best_score === 'number' ? preparation.best_score : null)
      setBestPracticeScore(
        typeof preparation.best_practice_score === 'number' ? preparation.best_practice_score : null
      )
      // Thiếu khoá `modes` (database chưa nạp 20261225): RPC cũ chỉ mở đề thi thử.
      const available = readAvailableModes(preparation.modes ?? ['simulation'])
      setModes(available)
      setMode((current) =>
        available.length === 1
          ? available[0]
          : current && available.includes(current) ? current : null
      )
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
        const existingMode = readAttemptMode(preparation.existing_attempt.attempt_mode) ?? 'simulation'
        const remainingSeconds = existingMode === 'simulation' && preparation.exam.duration > 0
          ? Math.max(0, totalSeconds - elapsedSeconds)
          : -1

        setExistingAttempt({
          id: preparation.existing_attempt.id,
          start_time: preparation.existing_attempt.start_time,
          mode: existingMode,
          remaining_seconds: remainingSeconds
        })
      } else {
        setExistingAttempt(null)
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
    if (!exam || !mode) return
    setStarting(true)
    setStartError(null)
    showLoading(mode === 'practice' ? 'Đang chuẩn bị bài ôn tập...' : 'Đang chuẩn bị bài thi...')

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push(withNextParam('/login', `/exam/prepare/${examId}`))
        return
      }

      const { data: attemptResult, error } = await supabase.rpc('start_exam_attempt', {
        p_exam_id: examId,
        p_mode: mode,
      })
      // Đi theo chế độ server trả về: nếu đang có lượt dở ở chế độ kia thì server trả
      // lại chính lượt đó.
      const started = readStartedAttempt(attemptResult, mode)

      if (error || !started) {
        console.error('Create attempt error:', error)
        setStartError(describeAttemptError(error))
        hideLoading()
        setStarting(false)
        // Đồng bộ lại số lượt để UI phản ánh đúng trạng thái server.
        void fetchExamInfo()
        return
      }

      router.push(attemptPath(started.attemptId, started.mode))
    } catch (error) {
      console.error('Error starting exam:', error)
      setStartError(describeAttemptError(error))
      hideLoading()
      setStarting(false)
    }
  }

  const handleContinueExam = () => {
    if (existingAttempt) {
      router.push(attemptPath(existingAttempt.id, existingAttempt.mode))
    }
  }

  const handleCancelExam = async () => {
    // Chỉ lượt Thi thử. Lượt Ôn tập nộp trong trang làm bài, nơi các câu đã lưu được
    // gửi kèm; nộp rỗng ở đây sẽ xoá sạch bài đã lưu.
    if (!existingAttempt || existingAttempt.mode !== 'simulation') return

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

  const canChoose = modes.length > 1
  const essayCount = exam?.essay_count ?? 0
  // Chế độ mà phần thông tin trên trang đang nói về.
  const shownMode: AttemptMode | null = existingAttempt?.mode ?? mode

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
              Phiếu làm bài{exam.subject ? ` · ${exam.subject}` : ''}
            </p>
            <h1 className="mt-1 break-words font-baloo text-2xl font-bold leading-snug sm:text-3xl">{exam.title}</h1>
            <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-4">
              <div>
                <dt className="chalk-dim flex items-center gap-1.5 text-sm">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  Thời gian
                </dt>
                <dd className="mt-0.5 text-xl font-bold">
                  {shownMode === 'practice' || exam.duration <= 0 ? 'Không giới hạn' : `${exam.duration} phút`}
                </dd>
              </div>
              <div>
                <dt className="chalk-dim flex items-center gap-1.5 text-sm">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  Số câu hỏi
                </dt>
                <dd className="mt-0.5 text-xl font-bold">
                  {exam.question_count} câu
                  {essayCount > 0 && (
                    <span className="chalk-dim text-sm font-medium"> ({essayCount} tự luận)</span>
                  )}
                </dd>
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
                    Thi thử cao nhất: <span className="font-bold">{bestScore.toFixed(1)}</span>/10
                  </p>
                )}
                {bestPracticeScore !== null && (
                  <p className="text-sm text-green-700 dark:text-green-400">
                    Ôn tập cao nhất: <span className="font-bold">{bestPracticeScore.toFixed(1)}</span>/10
                    {essayCount > 0 ? ' (chưa tính tự luận)' : ''}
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
                    Bạn đã dùng hết lượt làm đề này
                  </span>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Mỗi học sinh có {maxAttempts} lượt{canChoose ? ', tính chung Thi thử và Ôn tập' : ''}. Bạn
                  vẫn xem lại được bài đã làm ở trang danh sách đề.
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
                    Bạn đang làm dở một lượt {ATTEMPT_MODE_LABEL[existingAttempt.mode]}
                  </span>
                </div>
                <p className="text-sm text-amber-700 dark:text-amber-400 mb-4">
                  {existingAttempt.remaining_seconds < 0
                    ? 'Bạn có thể tiếp tục làm bất cứ lúc nào. Muốn đổi chế độ thì nộp lượt này trước.'
                    : <>Thời gian còn lại: <span className="font-bold">{formatTime(existingAttempt.remaining_seconds)}</span></>}
                </p>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <button
                    onClick={handleContinueExam}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-medium btn-action"
                  >
                    <Play className="w-4 h-4" />
                    {existingAttempt.mode === 'practice' ? 'Tiếp tục ôn tập' : 'Tiếp tục thi'}
                  </button>
                  {existingAttempt.mode === 'simulation' && (
                    <button
                      onClick={() => setShowCancelModal(true)}
                      className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-red-500 hover:bg-red-600 text-white rounded-xl font-medium btn-action"
                    >
                      <AlertTriangle className="w-4 h-4" />
                      Nộp bài dở dang
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Chọn chế độ */}
            {!existingAttempt && !outOfAttempts && canChoose && (
              <fieldset className="mb-6">
                <legend className="mb-3 font-semibold text-slate-800 dark:text-white">
                  Bạn muốn làm đề này thế nào?
                </legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {modes.map((option) => (
                    <ModeOption
                      key={option}
                      mode={option}
                      checked={mode === option}
                      onSelect={() => setMode(option)}
                      duration={exam.duration}
                      hasEssay={essayCount > 0}
                      ranking={!canSeeRanking ? 'hidden' : attemptCount === 0 ? 'open' : 'closed'}
                    />
                  ))}
                </div>
                {maxAttempts !== null && maxAttempts > 0 && (
                  <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
                    Hai chế độ dùng chung {maxAttempts} lượt của đề.
                    {attemptCount === 0
                      ? canSeeRanking
                        ? ' Nộp bài Ôn tập là thấy đáp án, nên muốn được xếp hạng thì bạn Thi thử trước.'
                        : ' Nộp bài Ôn tập là thấy đáp án, nên muốn biết sức mình thì bạn Thi thử trước.'
                      : canSeeRanking
                        ? ' Bạn đã nộp đề này nên các lượt sau không xếp hạng nữa.'
                        : ''}
                  </p>
                )}
              </fieldset>
            )}

            {/* Lưu ý theo chế độ đang chọn. Chưa chọn thì chưa có gì đúng để nói. */}
            {shownMode && !(outOfAttempts && !existingAttempt) && (
              <div className="bg-slate-50 dark:bg-slate-700/50 rounded-xl p-4 mb-6">
                <h2 className="font-semibold text-slate-800 dark:text-white mb-3">
                  Lưu ý khi làm {shownMode === 'practice' ? 'Ôn tập' : 'Thi thử'}
                </h2>
                <ul className="list-disc space-y-2 pl-5 text-sm text-slate-600 marker:text-teal-500 dark:text-slate-400">
                  {modeNotes(shownMode, exam.duration, essayCount > 0, canSeeRanking).map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </div>
            )}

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
                  disabled={starting || outOfAttempts || !mode}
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
                      Hết lượt làm
                    </>
                  ) : (
                    <>
                      <Play className="w-5 h-5" />
                      {mode === 'practice'
                        ? 'Bắt đầu ôn tập'
                        : mode === 'simulation' ? 'Bắt đầu thi' : 'Chọn chế độ để bắt đầu'}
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

/** Những điều khác nhau thật giữa hai chế độ. Câu nào cũng phải đúng với server. */
function modeNotes(
  mode: AttemptMode,
  duration: number,
  hasEssay: boolean,
  canSeeRanking: boolean
): string[] {
  if (mode === 'practice') {
    return [
      'Không có đồng hồ. Bài được tự động lưu, bạn thoát ra và làm tiếp lúc nào cũng được.',
      'Nộp bài xong thấy ngay điểm, đáp án và lời giải.',
      ...(hasEssay
        ? ['Câu tự luận bạn làm ra giấy rồi tự so với lời giải; phần này không chấm và không tính điểm.']
        : []),
      ...(canSeeRanking ? ['Điểm ôn tập không lên bảng xếp hạng.'] : []),
    ]
  }
  return [
    ...(duration > 0
      ? [
          'Đồng hồ chạy ngay khi bạn bấm “Bắt đầu thi” và vẫn chạy khi bạn thoát ra giữa chừng.',
          'Hết giờ, bài tự động nộp.',
        ]
      : ['Không giới hạn thời gian, bạn nộp khi làm xong.']),
    'Giữ kết nối internet ổn định trong suốt bài thi.',
    ...(hasEssay ? ['Câu tự luận được chấm và tính vào điểm.'] : []),
  ]
}

/**
 * Một ô chọn chế độ. Là `radio` thật (ẩn hình) để bàn phím và trình đọc màn hình dùng
 * được như một nhóm lựa chọn. Đang chọn = viền đậm + dấu tick + chữ "Đang chọn", không
 * chỉ đổi màu (DESIGN_SYSTEM.md).
 */
function ModeOption({
  mode,
  checked,
  onSelect,
  duration,
  hasEssay,
  ranking,
}: {
  mode: AttemptMode
  checked: boolean
  onSelect: () => void
  duration: number
  hasEssay: boolean
  /**
   * Bảng xếp hạng chỉ tính lượt Thi thử đầu tiên, khi chưa từng nộp đề này:
   * `open` = lượt này còn được tính, `closed` = không còn, `hidden` = gói chưa mở bảng.
   */
  ranking: 'open' | 'closed' | 'hidden'
}) {
  const Icon = mode === 'practice' ? NotebookPen : Timer
  const facts = mode === 'practice'
    ? ['Không giới hạn thời gian', hasEssay ? 'Tự luận: tự so lời giải' : 'Xem lời giải sau khi nộp', ...(ranking === 'hidden' ? [] : ['Không xếp hạng'])]
    : [duration > 0 ? `${duration} phút, có đồng hồ` : 'Không giới hạn thời gian', hasEssay ? 'Tự luận được chấm' : 'Giống phòng thi thật', ...(ranking === 'hidden' ? [] : [ranking === 'open' ? 'Được xếp hạng' : 'Không xếp hạng nữa'])]

  return (
    <label
      className={`relative flex cursor-pointer flex-col gap-2 rounded-xl border-2 p-4 transition-colors focus-within:ring-2 focus-within:ring-teal-500 focus-within:ring-offset-2 dark:focus-within:ring-offset-slate-800 ${
        checked
          ? 'border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-950/40'
          : 'border-slate-300 hover:border-teal-400 dark:border-slate-600 dark:hover:border-teal-600'
      }`}
    >
      <input type="radio" name="attempt-mode" value={mode} checked={checked} onChange={onSelect} className="sr-only" />
      <span className="flex items-center gap-2">
        <Icon className="h-5 w-5 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />
        <span className="font-baloo text-lg font-bold text-slate-800 dark:text-white">{ATTEMPT_MODE_LABEL[mode]}</span>
        {checked && (
          <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-300">
            <CheckCircle className="h-4 w-4" aria-hidden="true" />
            Đang chọn
          </span>
        )}
      </span>
      <ul className="space-y-1 text-sm text-slate-600 dark:text-slate-300">
        {facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
    </label>
  )
}
