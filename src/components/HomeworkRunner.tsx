'use client'

import React, { useState, useMemo, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import {
  CheckCircle2, XCircle, ArrowRight, ArrowLeft, Loader2, AlertTriangle,
  ClipboardList, Lightbulb, Trophy, LogOut
} from 'lucide-react'
import MathContent, { MathProvider } from './MathContent'
import QuestionImage from './QuestionImage'
import CalculatorToggle from './fx580/CalculatorToggle'
import QuestionTrack, { type TrackStep } from './fragma/QuestionTrack'
import KnowledgePanel, { KnowledgeToggle } from './theories/KnowledgePanel'
import { SolutionPanel } from './result/SolutionContent'
import { solutionImageUrls } from '@/lib/attempts/attemptView'
import HomeworkEssayEditor, { type HomeworkEssayEditorHandle } from './homework/HomeworkEssayEditor'
import HomeworkEssayReview from './homework/HomeworkEssayReview'
import {
  describeHomeworkEssayError,
  formatPoints,
  type HomeworkEssayGradingStatus
} from '@/lib/homework/essay'

// ============================================================
// Types
// ============================================================
export interface HomeworkAnswerOption {
  id: string
  content: string
  is_correct: boolean
  order_index: number
}

export interface HomeworkQuestion {
  id: string
  content: string
  question_type: 'multiple_choice' | 'true_false' | 'short_answer' | 'essay'
  order_index: number
  /** Điểm tối đa của câu trong bài này (20261222). Payload cũ không có. */
  max_score?: number | null
  /** Câu thuộc đoạn luyện hay đoạn kiểm tra cuối bài. Thiếu = đoạn luyện. */
  phase?: 'practice' | 'test'
  explanation?: string | null
  solution?: string | null
  tikz_image_url?: string | null
  /** Hình minh hoạ lời giải (20261216). Cùng cổng với `solution`: chưa được xem lời giải thì null. */
  solution_tikz_image_url?: string | null
  solution_tikz_image_url_2?: string | null
  answers: HomeworkAnswerOption[]
}

export interface SavedHomeworkAnswer {
  selectedAnswer?: string | null
  selectedAnswers?: Record<string, boolean> | null
  textAnswer?: string | null
  isCorrect?: boolean | null
  shownFeedback?: boolean
  /** Ba trường dưới chỉ có ở câu tự luận, và chỉ có giá trị sau khi giáo viên chấm. */
  gradingStatus?: HomeworkEssayGradingStatus | null
  score?: number | null
  teacherFeedback?: string | null
}

interface HomeworkRunnerProps {
  attemptId: string
  examTitle: string
  questions: HomeworkQuestion[]
  sessionSize: number
  initialAnswers: Record<string, SavedHomeworkAnswer>
  initialSessionIndex: number
  /** Khác `in_progress` thì bài đã khoá: chỉ xem lại. */
  attemptStatus: string
  attemptScore: number | null
}

interface HomeworkCheckResult {
  question_id: string
  is_correct: boolean | null
  answers: HomeworkAnswerOption[]
  explanation: string | null
  solution: string | null
  /** RPC trước 20261216 không có hai khoá này. */
  solution_tikz_image_url?: string | null
  solution_tikz_image_url_2?: string | null
}

interface HomeworkAnswerPayload {
  selected_answer?: string | null
  selected_answers?: Record<string, boolean>
  text_answer?: string | null
}

function isAnswered(q: HomeworkQuestion, ans?: SavedHomeworkAnswer): boolean {
  if (!ans) return false
  if (q.question_type === 'multiple_choice') return !!ans.selectedAnswer
  if (q.question_type === 'true_false') {
    const sorted = [...q.answers].sort((a, b) => a.order_index - b.order_index)
    return sorted.length > 0 && sorted.every(
      (answer) => typeof ans.selectedAnswers?.[String(answer.order_index)] === 'boolean'
    )
  }
  if (q.question_type === 'short_answer') return !!ans.textAnswer?.trim()
  return false
}

// ============================================================
// Component
// ============================================================
export default function HomeworkRunner({
  attemptId, examTitle, questions, sessionSize, initialAnswers, initialSessionIndex,
  attemptStatus, attemptScore
}: HomeworkRunnerProps) {
  const router = useRouter()
  const supabase = createClient()
  const [questionData, setQuestionData] = useState(questions)

  /*
    Chia câu hỏi thành các đoạn.

    Đoạn luyện cắt đều theo `sessionSize`; đoạn kiểm tra gom thành ĐÚNG MỘT đoạn
    cuối dù nhiều hay ít câu. Cắt đều cả bài như trước sẽ xẻ bài kiểm tra thành
    "Phần 6/7" và "Phần 7/7" — học sinh nghỉ giữa bài kiểm tra, và cái nhãn
    "bài kiểm tra" mất nghĩa.
  */
  const sessions = useMemo(() => {
    const practice = questionData.filter(question => question.phase !== 'test')
    const test = questionData.filter(question => question.phase === 'test')
    const out: HomeworkQuestion[][] = []
    const size = Math.max(1, sessionSize)
    for (let i = 0; i < practice.length; i += size) {
      out.push(practice.slice(i, i + size))
    }
    if (test.length > 0) out.push(test)
    return out
  }, [questionData, sessionSize])

  const totalSessions = sessions.length
  /** Chỉ số đoạn kiểm tra, hoặc -1 khi bài không có đoạn nào. */
  const testSessionIndex = useMemo(
    () => sessions.findIndex(session => session.some(question => question.phase === 'test')),
    [sessions]
  )
  const locked = attemptStatus !== 'in_progress'
  // Xem lại bài đã nộp thì đọc từ câu đầu; đang làm dở thì về đúng phần đang làm.
  const [sessionIndex, setSessionIndex] = useState(
    locked ? 0 : Math.min(initialSessionIndex, Math.max(0, totalSessions - 1))
  )
  const currentSession = useMemo(
    () => sessions[sessionIndex] || [],
    [sessions, sessionIndex]
  )

  const [answers, setAnswers] = useState<Record<string, SavedHomeworkAnswer>>(initialAnswers)
  const [questionPtr, setQuestionPtr] = useState(0)
  const [saving, setSaving] = useState(false)
  const [showSessionDone, setShowSessionDone] = useState(false)
  const [exiting, setExiting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [treeOpen, setTreeOpen] = useState(false)
  const essayRef = useRef<HomeworkEssayEditorHandle | null>(null)

  const currentQuestion = currentSession[questionPtr]
  const currentAns = currentQuestion ? answers[currentQuestion.id] : undefined
  const isEssay = currentQuestion?.question_type === 'essay'
  /** Ở câu tự luận: đã có chữ hoặc ảnh được lưu, KHÔNG có nghĩa là câu đã khoá. */
  const revealed = !!currentAns?.shownFeedback
  const feedbackReleased = revealed && typeof currentAns?.isCorrect === 'boolean'
  const currentSolutionImages = currentQuestion ? solutionImageUrls(currentQuestion) : []

  // Số câu đã trả lời toàn bài
  const answeredCount = useMemo(
    () => questionData.filter(q => answers[q.id]?.shownFeedback).length,
    [questionData, answers]
  )

  /** Câu chưa làm, kèm vị trí để nhảy tới. Chỉ tự luận bỏ qua được nên thường rỗng. */
  const missing = useMemo(() => {
    const out: Array<{ session: number; pointer: number; number: number }> = []
    let number = 0
    sessions.forEach((session, sessionPosition) => {
      session.forEach((question, pointer) => {
        number++
        if (!answers[question.id]?.shownFeedback) out.push({ session: sessionPosition, pointer, number })
      })
    })
    return out
  }, [sessions, answers])
  const hasEssay = useMemo(() => questionData.some(q => q.question_type === 'essay'), [questionData])
  const pendingEssays = useMemo(
    () => questionData.filter(q => answers[q.id]?.gradingStatus === 'pending').length,
    [questionData, answers]
  )

  // -------- Local answer updates --------
  const setMC = (qId: string, answerId: string) => {
    if (answers[qId]?.shownFeedback) return
    setAnswers(prev => ({ ...prev, [qId]: { ...prev[qId], selectedAnswer: answerId } }))
  }
  const setTF = (qId: string, idx: number, value: boolean) => {
    if (answers[qId]?.shownFeedback) return
    setAnswers(prev => ({
      ...prev,
      [qId]: {
        ...prev[qId],
        selectedAnswers: { ...(prev[qId]?.selectedAnswers || {}), [idx]: value }
      }
    }))
  }
  const setSA = (qId: string, text: string) => {
    if (answers[qId]?.shownFeedback) return
    setAnswers(prev => ({ ...prev, [qId]: { ...prev[qId], textAnswer: text } }))
  }

  // -------- Kiểm tra (lưu + hiện đáp án) --------
  const handleCheck = useCallback(async () => {
    if (!currentQuestion || saving) return
    const ans = answers[currentQuestion.id]
    if (!isAnswered(currentQuestion, ans)) return

    setSaving(true)
    const payload: HomeworkAnswerPayload = {}
    if (currentQuestion.question_type === 'multiple_choice') {
      payload.selected_answer = ans.selectedAnswer || null
    } else if (currentQuestion.question_type === 'true_false') {
      payload.selected_answers = ans.selectedAnswers || {}
    } else if (currentQuestion.question_type === 'short_answer') {
      payload.text_answer = ans.textAnswer || null
    }

    const { data: rpcData, error } = await supabase.rpc('check_homework_answer', {
      p_attempt_id: attemptId,
      p_question_id: currentQuestion.id,
      p_answer: payload
    })

    if (error || !rpcData) {
      console.error('Lưu đáp án lỗi:', error)
      setSaving(false)
      return
    }

    const result = rpcData as unknown as HomeworkCheckResult
    if (result.question_id !== currentQuestion.id || !Array.isArray(result.answers)) {
      console.error('Kết quả chấm bài tập không hợp lệ')
      setSaving(false)
      return
    }

    setQuestionData(previous => previous.map(question => (
      question.id === currentQuestion.id
        ? {
            ...question,
            answers: result.answers,
            explanation: result.explanation,
            solution: result.solution,
            solution_tikz_image_url: result.solution_tikz_image_url ?? null,
            solution_tikz_image_url_2: result.solution_tikz_image_url_2 ?? null
          }
        : question
    )))

    setAnswers(prev => ({
      ...prev,
      [currentQuestion.id]: {
        ...prev[currentQuestion.id],
        isCorrect: result.is_correct,
        shownFeedback: true
      }
    }))
    setSaving(false)
  }, [currentQuestion, answers, saving, attemptId, supabase])

  // -------- Điều hướng --------
  /** Câu tự luận giữ chữ chưa lưu: chưa lưu được thì ở lại câu, ô soạn đã báo lỗi. */
  const flushEssay = async () => (essayRef.current ? essayRef.current.flush() : true)

  const handleEssaySaved = (questionId: string, answered: boolean, text: string) => {
    setAnswers(prev => ({
      ...prev,
      [questionId]: { ...prev[questionId], textAnswer: text, shownFeedback: answered }
    }))
  }

  const handlePrevious = async () => {
    if (saving) return
    setSaving(true)
    const ok = await flushEssay()
    setSaving(false)
    if (ok) setQuestionPtr(p => Math.max(0, p - 1))
  }

  const jumpTo = (target: { session: number; pointer: number }) => {
    setSubmitError(null)
    setSessionIndex(target.session)
    setQuestionPtr(target.pointer)
    setShowSessionDone(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  /** Tới một câu trong phần này từ dải câu hỏi. Câu tự luận đang soạn được lưu trước. */
  const handleSelectQuestion = async (questionId: string) => {
    const pointer = currentSession.findIndex(question => question.id === questionId)
    if (saving || pointer < 0 || (pointer === questionPtr && !showSessionDone)) return
    setSaving(true)
    const ok = await flushEssay()
    setSaving(false)
    if (ok) jumpTo({ session: sessionIndex, pointer })
  }

  const handleNext = async () => {
    if (saving) return
    setSaving(true)
    const ok = await flushEssay()
    setSaving(false)
    if (!ok) return
    window.scrollTo({ top: 0, behavior: 'smooth' })
    if (questionPtr < currentSession.length - 1) {
      setQuestionPtr(p => p + 1)
    } else {
      setShowSessionDone(true)
    }
  }

  const handleNextSession = async () => {
    const nextIdx = sessionIndex + 1
    if (!locked) {
      await supabase
        .from('homework_attempts')
        .update({ current_session_index: nextIdx })
        .eq('id', attemptId)
    }
    setSessionIndex(nextIdx)
    setQuestionPtr(0)
    setShowSessionDone(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleExit = async () => {
    setExiting(true)
    if (!(await flushEssay())) {
      setExiting(false)
      return
    }
    // Lưu session hiện tại để lần sau quay lại đúng chỗ
    if (!locked) {
      await supabase
        .from('homework_attempts')
        .update({ current_session_index: sessionIndex })
        .eq('id', attemptId)
    }
    router.push('/student/homework')
  }

  const handleFinishHomework = async () => {
    if (exiting) return
    if (locked) {
      router.push('/student/homework')
      return
    }
    setExiting(true)
    setSubmitError(null)
    const { error } = await supabase.rpc('submit_homework_attempt', {
      p_attempt_id: attemptId
    })

    if (error) {
      console.error('Nộp bài tập lỗi:', error)
      const known = describeHomeworkEssayError(error.message)
      setSubmitError(known.code === 'UNKNOWN' ? 'Chưa nộp được. Kiểm tra kết nối rồi thử lại.' : known.message)
      setExiting(false)
      return
    }

    router.push('/student/homework')
  }

  // -------- Hết bài --------
  const isLastSession = sessionIndex >= totalSessions - 1

  // Session summary: đúng/sai trong session
  const sessionStats = useMemo(() => {
    let correct = 0
    let released = 0
    let recorded = 0
    for (const q of currentSession) {
      if (answers[q.id]?.shownFeedback) recorded++
      if (typeof answers[q.id]?.isCorrect === 'boolean') released++
      if (answers[q.id]?.isCorrect === true) correct++
    }
    return { correct, released, recorded }
  }, [currentSession, answers])

  if (questionData.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-900">
        <p className="text-slate-500 dark:text-slate-400">Bài tập chưa có câu hỏi.</p>
      </div>
    )
  }

  /* Cộng dồn độ dài các đoạn trước, không nhân `sessionSize`: đoạn kiểm tra có
     số câu riêng nên phép nhân sẽ cho số câu sai ngay khi phần luyện không chia
     hết cho `sessionSize`. */
  const questionsBefore = sessions
    .slice(0, sessionIndex)
    .reduce((sum, session) => sum + session.length, 0)
  const globalQuestionNumber = questionsBefore + questionPtr + 1

  const isTestSession = sessionIndex === testSessionIndex
  /* Phần kiểm tra tính điểm và không hiện đáp án, nên không cho tra lý thuyết khi đang làm. */
  const canLookUp = !isTestSession || locked
  /* Câu không phải tự luận phải làm xong mới sang câu sau, nên câu nằm sau câu bắt buộc chưa
     làm thì chưa bấm tới được. Bài đã nộp thì xem câu nào cũng được. */
  const firstBlocking = locked
    ? -1
    : currentSession.findIndex(question => question.question_type !== 'essay' && !answers[question.id]?.shownFeedback)
  const trackSteps = currentSession.map((question, index): TrackStep => {
    const answer = answers[question.id]
    return {
      id: question.id,
      number: questionsBefore + index + 1,
      state: typeof answer?.isCorrect === 'boolean'
        ? answer.isCorrect ? 'right' : 'wrong'
        : answer?.shownFeedback ? 'done' : 'todo',
      locked: firstBlocking >= 0 && index > firstBlocking,
    }
  })
  const sessionLabel = isTestSession
    ? 'Bài kiểm tra'
    : `Phần ${sessionIndex + 1}/${totalSessions}`

  return (
    <MathProvider>
      <div className="min-h-screen bg-slate-100 dark:bg-slate-900 pb-28 sm:pb-10">
        {/* Header */}
        <div className="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-700 px-4 sm:px-6 py-3">
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-white sm:text-base">
                <ClipboardList className="hidden h-5 w-5 flex-shrink-0 text-teal-600 dark:text-teal-400 sm:block" aria-hidden="true" />
                <span className="truncate">{examTitle}</span>
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {sessionLabel} · {locked ? 'Đã nộp' : 'Đã làm'} {answeredCount}/{questionData.length} câu
                {locked && attemptScore !== null && (
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300"> · Điểm {formatPoints(attemptScore)}/10</span>
                )}
                {locked && attemptScore === null && pendingEssays > 0 && (
                  <span className="font-semibold text-amber-700 dark:text-amber-300"> · Chờ chấm {pendingEssays} câu tự luận</span>
                )}
              </p>
              {isTestSession && !locked && (
                <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                  Phần này tính điểm, không hiện đáp án khi đang làm.
                </p>
              )}
            </div>
            {canLookUp && (
              <>
                <span className="md:hidden"><KnowledgeToggle compact open={treeOpen} onToggle={() => setTreeOpen(value => !value)} /></span>
                <span className="hidden md:block"><KnowledgeToggle open={treeOpen} onToggle={() => setTreeOpen(value => !value)} /></span>
              </>
            )}
            <span className="md:hidden"><CalculatorToggle compact /></span>
            <span className="hidden md:block"><CalculatorToggle /></span>
            <button
              onClick={handleExit}
              disabled={exiting}
              aria-label={locked ? 'Thoát' : 'Lưu và thoát'}
              className="flex-shrink-0 flex min-h-11 items-center gap-1.5 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {exiting ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
              <span className="hidden sm:inline">{locked ? 'Thoát' : 'Lưu & thoát'}</span>
            </button>
          </div>
          <div className="max-w-3xl mx-auto mt-1">
            <QuestionTrack
              label="Các câu trong phần này"
              steps={trackSteps}
              currentId={showSessionDone ? null : currentQuestion?.id}
              onSelect={(id) => void handleSelectQuestion(id)}
            />
          </div>
        </div>

        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6">
          {showSessionDone ? (
            // ----- Session hoàn thành -----
            <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-8 text-center">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-teal-100 dark:bg-teal-900/30 flex items-center justify-center">
                <Trophy className="w-8 h-8 text-teal-600 dark:text-teal-400" />
              </div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-white mb-1">
                {locked
                  ? isLastSession ? 'Đã xem hết bài' : `Hết phần ${sessionIndex + 1}/${totalSessions}`
                  : missing.some(item => item.session === sessionIndex)
                    ? `Đã tới cuối ${isTestSession ? 'bài kiểm tra' : `phần ${sessionIndex + 1}/${totalSessions}`}`
                    : isTestSession ? 'Hoàn thành bài kiểm tra' : `Hoàn thành phần ${sessionIndex + 1}/${totalSessions}`}
              </h2>
              <p className="text-slate-500 dark:text-slate-400 mb-6">
                {isTestSession
                  ? `Đã ghi nhận ${sessionStats.recorded} câu. Điểm được chấm khi nộp bài.`
                  : sessionStats.released > 0
                    ? `Đúng ${sessionStats.correct}/${sessionStats.released} câu đã công bố kết quả.`
                    : `Đã ghi nhận ${sessionStats.recorded} câu trong phần này.`}
              </p>
              {isLastSession ? (
                <div className="space-y-4">
                  {locked ? null : missing.length > 0 ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-left dark:border-amber-900 dark:bg-amber-950/30">
                      <p className="flex items-center gap-2 font-medium text-amber-800 dark:text-amber-200">
                        <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                        Còn {missing.length} câu chưa làm nên chưa nộp được
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {missing.map(item => (
                          <button
                            key={item.number}
                            type="button"
                            onClick={() => jumpTo(item)}
                            className="min-h-11 rounded-lg border border-amber-300 bg-white px-4 text-sm font-semibold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-800 dark:text-amber-100 dark:hover:bg-slate-700"
                          >
                            Câu {item.number}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="font-medium text-teal-700 dark:text-teal-300">
                      Bạn đã làm đủ {questionData.length} câu.
                    </p>
                  )}
                  {!locked && hasEssay && (
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      Nộp xong thì không sửa được nữa. Giáo viên chấm phần tự luận rồi điểm và nhận xét hiện ở bài này.
                    </p>
                  )}
                  {submitError && (
                    <p role="alert" className="flex items-center justify-center gap-2 text-sm font-medium text-red-700 dark:text-red-300">
                      <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {submitError}
                    </p>
                  )}
                  <button
                    onClick={handleFinishHomework}
                    disabled={exiting || (!locked && missing.length > 0)}
                    className="w-full sm:w-auto px-6 py-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-medium transition-colors inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {exiting ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />}
                    {locked ? 'Về danh sách bài tập' : 'Nộp bài'}
                  </button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  <button
                    onClick={handleExit}
                    disabled={exiting}
                    className="px-5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                  >
                    {locked ? 'Về danh sách bài tập' : 'Để dành mai làm tiếp'}
                  </button>
                  <button
                    onClick={handleNextSession}
                    className="px-6 py-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-medium transition-colors inline-flex items-center justify-center gap-2"
                  >
                    {locked
                      ? 'Xem phần tiếp theo'
                      : sessionIndex + 1 === testSessionIndex ? 'Vào bài kiểm tra' : 'Làm phần tiếp theo'}
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </div>
              )}
            </div>
          ) : currentQuestion ? (
            // ----- Câu hỏi -----
            <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 sm:p-6">
              <div className="flex items-center gap-2 mb-4">
                <span className="px-2.5 py-1 rounded-full bg-teal-100 dark:bg-teal-900/30 text-teal-700 dark:text-teal-400 text-xs font-bold">
                  Câu {globalQuestionNumber}
                </span>
                {isEssay && (
                  <span className="ml-auto rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                    Tự luận{typeof currentQuestion.max_score === 'number' && ` · ${formatPoints(currentQuestion.max_score)} điểm`}
                  </span>
                )}
              </div>

              <MathContent content={currentQuestion.content} className="text-slate-800 dark:text-slate-200 text-base mb-4" />
              {currentQuestion.tikz_image_url && (
                <QuestionImage src={currentQuestion.tikz_image_url} alt="Hình minh hoạ" className="mb-4 max-w-full" />
              )}

              {/* Multiple choice */}
              {currentQuestion.question_type === 'multiple_choice' && (
                <div className="space-y-2">
                  {currentQuestion.answers.sort((a, b) => a.order_index - b.order_index).map((opt, idx) => {
                    const selected = currentAns?.selectedAnswer === opt.id
                    let cls = 'border-slate-300 dark:border-slate-600 hover:border-teal-400'
                    if (revealed) {
                      if (!feedbackReleased && selected) cls = 'border-teal-500 bg-teal-50 dark:bg-teal-900/20'
                      else if (selected && currentAns?.isCorrect) cls = 'border-green-500 bg-green-50 dark:bg-green-900/20'
                      else if (selected) cls = 'border-red-500 bg-red-50 dark:bg-red-900/20'
                      else cls = 'border-slate-200 dark:border-slate-700 opacity-70'
                    } else if (selected) {
                      cls = 'border-teal-500 bg-teal-50 dark:bg-teal-900/20'
                    }
                    return (
                      <button
                        key={opt.id}
                        onClick={() => setMC(currentQuestion.id, opt.id)}
                        disabled={revealed}
                        className={`w-full text-left p-3 rounded-lg border transition-all flex items-center gap-3 ${cls}`}
                      >
                        <span className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-600 text-slate-700 dark:text-slate-200 flex items-center justify-center text-xs font-bold flex-shrink-0">
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <MathContent content={opt.content} className="text-slate-700 dark:text-slate-300 text-sm" />
                      </button>
                    )
                  })}
                </div>
              )}

              {/* True / False */}
              {currentQuestion.question_type === 'true_false' && (
                <div className="space-y-2">
                  {[...currentQuestion.answers].sort((a, b) => a.order_index - b.order_index).map((opt, idx) => {
                    const val = currentAns?.selectedAnswers?.[String(opt.order_index)]
                    return (
                      <div key={opt.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-700/50">
                        <div className="flex items-start gap-2 mb-2">
                          <span className="text-sm font-medium text-slate-500 dark:text-slate-400">{String.fromCharCode(97 + idx)})</span>
                          <MathContent content={opt.content} className="text-slate-700 dark:text-slate-300 text-sm flex-1" />
                        </div>
                        <div className="flex gap-2 ml-6">
                          <button
                            onClick={() => setTF(currentQuestion.id, opt.order_index, true)}
                            disabled={revealed}
                            aria-pressed={val === true}
                            className={`min-h-11 px-5 rounded-lg text-sm font-medium transition-all ${
                              val === true
                                ? 'bg-green-500 text-white'
                                : 'bg-white dark:bg-slate-600 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-500'
                            } ${feedbackReleased && val === true && currentAns?.isCorrect ? 'ring-2 ring-green-500' : ''}`}
                          >
                            Đúng
                          </button>
                          <button
                            onClick={() => setTF(currentQuestion.id, opt.order_index, false)}
                            disabled={revealed}
                            aria-pressed={val === false}
                            className={`min-h-11 px-5 rounded-lg text-sm font-medium transition-all ${
                              val === false
                                ? 'bg-red-500 text-white'
                                : 'bg-white dark:bg-slate-600 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-500'
                            } ${feedbackReleased && val === false && currentAns?.isCorrect ? 'ring-2 ring-green-500' : ''}`}
                          >
                            Sai
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Short answer */}
              {currentQuestion.question_type === 'short_answer' && (
                <div>
                  <input
                    type="text"
                    value={currentAns?.textAnswer || ''}
                    onChange={(e) => setSA(currentQuestion.id, e.target.value)}
                    disabled={revealed}
                    placeholder="Nhập đáp án..."
                    className={`w-full p-3 rounded-lg border outline-none transition-all text-sm dark:bg-slate-700 dark:text-white ${
                      feedbackReleased
                        ? currentAns?.isCorrect
                          ? 'border-green-500 bg-green-50 dark:bg-green-900/20'
                          : 'border-red-500 bg-red-50 dark:bg-red-900/20'
                        : 'border-slate-200 dark:border-slate-600 focus:border-teal-500'
                    }`}
                  />
                </div>
              )}

              {/* Tự luận: đang làm thì soạn, nộp rồi thì xem điểm và lời phê */}
              {isEssay && !locked && (
                <HomeworkEssayEditor
                  key={currentQuestion.id}
                  ref={essayRef}
                  attemptId={attemptId}
                  questionId={currentQuestion.id}
                  initialText={currentAns?.textAnswer || ''}
                  onSaved={(answered, text) => handleEssaySaved(currentQuestion.id, answered, text)}
                />
              )}
              {isEssay && locked && (
                <HomeworkEssayReview
                  key={currentQuestion.id}
                  attemptId={attemptId}
                  questionId={currentQuestion.id}
                  text={currentAns?.textAnswer ?? null}
                  gradingStatus={currentAns?.gradingStatus ?? null}
                  score={currentAns?.score ?? null}
                  maxScore={currentQuestion.max_score ?? null}
                  feedback={currentAns?.teacherFeedback ?? null}
                />
              )}

              {/* Feedback box */}
              {revealed && (!isEssay || locked) && (
                <div className="mt-5 space-y-3">
                  {isEssay ? null : feedbackReleased ? (
                  <div className={`flex items-center gap-2 p-3 rounded-lg font-medium ${
                    currentAns?.isCorrect
                      ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                      : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'
                  }`}>
                    {currentAns?.isCorrect ? <CheckCircle2 className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
                    {currentAns?.isCorrect ? 'Chính xác!' : 'Chưa đúng'}
                  </div>
                  ) : (
                    <div className="flex items-center gap-2 rounded-lg bg-slate-100 p-3 font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                      <CheckCircle2 className="h-5 w-5" /> Đã ghi nhận câu trả lời
                    </div>
                  )}

                  {currentQuestion.explanation && (
                    <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                      <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 text-sm font-semibold mb-1">
                        <Lightbulb className="w-4 h-4" /> Giải thích
                      </div>
                      <MathContent content={currentQuestion.explanation} className="text-slate-700 dark:text-slate-300 text-sm" />
                    </div>
                  )}
                  {/* Cùng cách trình bày với trang kết quả: hình ở đầu ô, chữ tách theo phần và theo bước. */}
                  <SolutionPanel solution={currentQuestion.solution ?? null} imageUrls={currentSolutionImages} />
                </div>
              )}

              {/* Actions */}
              <div className="mt-6 flex items-center justify-between gap-3">
                <button
                  onClick={handlePrevious}
                  disabled={questionPtr === 0 || saving}
                  className="flex items-center gap-1.5 whitespace-nowrap px-3 sm:px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" /> Câu trước
                </button>

                {!revealed && !isEssay && !locked ? (
                  <button
                    onClick={handleCheck}
                    disabled={saving || !isAnswered(currentQuestion, currentAns)}
                    className="flex items-center gap-2 px-6 py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-medium disabled:bg-slate-300 dark:disabled:bg-slate-600 transition-colors"
                  >
                    {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />}
                    Kiểm tra
                  </button>
                ) : (
                  <button
                    onClick={handleNext}
                    disabled={saving}
                    className="flex items-center gap-2 whitespace-nowrap px-4 sm:px-6 py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-medium transition-colors disabled:opacity-60"
                  >
                    {isEssay && !revealed && !locked
                      ? 'Bỏ qua, làm sau'
                      : questionPtr < currentSession.length - 1 ? 'Câu tiếp theo' : 'Kết thúc phần'}
                    <ArrowRight className="w-5 h-5" />
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
      {canLookUp && (
        <KnowledgePanel open={treeOpen} onClose={() => setTreeOpen(false)} questionId={currentQuestion?.id} />
      )}
    </MathProvider>
  )
}
