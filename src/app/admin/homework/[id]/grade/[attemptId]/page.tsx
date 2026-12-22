'use client'

/**
 * Chấm tay các câu tự luận của MỘT bài nộp (20261222).
 *
 * Mỗi câu là một khối: đề, ảnh và chữ học sinh nộp, lời giải mẫu, ô điểm, ô nhận
 * xét. Lưu từng câu qua RPC `grade_homework_essay`; điểm cả bài do database tính,
 * trang này chỉ hiện lại. Chấm lại được: lần lưu sau ghi đè lần trước.
 *
 * Trang không tự kiểm quyền: RLS của `homework_attempts`/`homework_answers` và RPC
 * chỉ mở cho admin.
 */

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Clock3, Loader2, Save } from 'lucide-react'
import { AdminHeader } from '@/components/admin'
import EssayAnswerImages from '@/components/EssayAnswerImages'
import MathContent, { MathProvider } from '@/components/MathContent'
import QuestionImage from '@/components/QuestionImage'
import { SolutionPanel } from '@/components/result/SolutionContent'
import { solutionImageUrls } from '@/lib/attempts/attemptView'
import {
  describeHomeworkEssayError,
  formatPoints,
  parseEssayScore,
  type HomeworkEssayGradingStatus,
} from '@/lib/homework/essay'
import { arrangeHomeworkSessions } from '@/lib/homework/session-order'
import { createClient } from '@/lib/supabase/client'
import { resolveCognitiveLevel } from '@/lib/theories/cognitive'

interface AttemptInfo {
  status: string
  score: number | null
  submittedAt: string | null
  studentName: string
  homeworkTitle: string
}

interface EssayItem {
  questionId: string
  /** Số câu học sinh nhìn thấy khi làm bài, để lời phê "xem lại câu 3" không lệch. */
  number: number
  content: string
  imageUrl: string | null
  solution: string | null
  explanation: string | null
  solutionImages: string[]
  maxScore: number
  /** `null` = học sinh chưa làm câu này. */
  answer: {
    text: string | null
    gradingStatus: HomeworkEssayGradingStatus | null
    score: number | null
    feedback: string | null
  } | null
}

interface NextAttempt {
  id: string
  studentName: string
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; attempt: AttemptInfo; essays: EssayItem[]; next: NextAttempt | null }

export default function GradeHomeworkEssayPage() {
  const { id: homeworkId, attemptId } = useParams<{ id: string; attemptId: string }>()
  // Bấm "bài tiếp theo" chỉ đổi tham số URL. `key` dựng lại cả trang, để điểm đang gõ
  // của bài trước không dính sang bài sau.
  return <GradeAttempt key={attemptId} homeworkId={homeworkId} attemptId={attemptId} />
}

function GradeAttempt({ homeworkId, attemptId }: { homeworkId: string; attemptId: string }) {
  const supabase = useMemo(() => createClient(), [])
  const [state, setState] = useState<LoadState>({ kind: 'loading' })

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const [attemptRes, homeworkRes, questionsRes, answersRes, waitingRes] = await Promise.all([
        supabase
          .from('homework_attempts')
          .select('status, score, submitted_at, profiles!student_id(full_name, email), homework_assignments!inner(homework_id)')
          .eq('id', attemptId)
          .eq('homework_assignments.homework_id', homeworkId)
          .maybeSingle(),
        supabase.from('homeworks').select('title, session_size').eq('id', homeworkId).maybeSingle(),
        supabase
          .from('homework_questions')
          .select(`
            question_id, order_index, phase, score,
            questions!inner(
              content, question_type, cognitive_level, difficulty, tikz_image_url,
              solution, explanation, solution_tikz_image_url, solution_tikz_image_url_2
            )
          `)
          .eq('homework_id', homeworkId),
        supabase
          .from('homework_answers')
          .select('question_id, text_answer, grading_status, score, teacher_feedback')
          .eq('attempt_id', attemptId)
          .eq('question_type', 'essay'),
        // Bài nộp trước chấm trước.
        supabase
          .from('homework_attempts')
          .select('id, profiles!student_id(full_name, email), homework_assignments!inner(homework_id)')
          .eq('homework_assignments.homework_id', homeworkId)
          .eq('status', 'submitted')
          .is('score', null)
          .neq('id', attemptId)
          .order('submitted_at', { ascending: true })
          .limit(1),
      ])
      if (cancelled) return

      const error = attemptRes.error || homeworkRes.error || questionsRes.error || answersRes.error
      if (error) {
        console.error('Tải bài chấm tự luận:', error.message)
        setState({ kind: 'error', message: 'Không tải được bài làm. Hãy tải lại trang.' })
        return
      }
      if (!attemptRes.data || !homeworkRes.data) {
        setState({ kind: 'error', message: 'Không tìm thấy bài làm này.' })
        return
      }

      const answers = new Map((answersRes.data ?? []).map(row => [String(row.question_id), row]))
      const ordered = arrangeHomeworkSessions(
        (questionsRes.data ?? []).map(row => {
          const question = row.questions as unknown as {
            content: string
            question_type: string
            cognitive_level: string | null
            difficulty: number | null
            tikz_image_url: string | null
            solution: string | null
            explanation: string | null
            solution_tikz_image_url: string | null
            solution_tikz_image_url_2: string | null
          }
          return {
            id: String(row.question_id),
            order_index: Number(row.order_index),
            phase: (row.phase === 'test' ? 'test' : 'practice') as 'practice' | 'test',
            level: resolveCognitiveLevel(question.cognitive_level, question.difficulty),
            maxScore: Number(row.score),
            question,
          }
        }),
        { sessionSize: homeworkRes.data.session_size || 10 },
      )

      const essays = ordered.flatMap((row, index): EssayItem[] => {
        if (row.question.question_type !== 'essay') return []
        const answer = answers.get(row.id)
        return [{
          questionId: row.id,
          number: index + 1,
          content: row.question.content,
          imageUrl: row.question.tikz_image_url,
          solution: row.question.solution,
          explanation: row.question.explanation,
          solutionImages: solutionImageUrls(row.question),
          maxScore: row.maxScore,
          answer: answer
            ? {
                text: answer.text_answer,
                gradingStatus: answer.grading_status as HomeworkEssayGradingStatus | null,
                score: answer.score === null ? null : Number(answer.score),
                feedback: answer.teacher_feedback,
              }
            : null,
        }]
      })

      const waiting = waitingRes.data?.[0]
      setState({
        kind: 'ready',
        attempt: {
          status: attemptRes.data.status,
          score: attemptRes.data.score === null ? null : Number(attemptRes.data.score),
          submittedAt: attemptRes.data.submitted_at,
          studentName: nameOf(attemptRes.data.profiles),
          homeworkTitle: homeworkRes.data.title,
        },
        essays,
        next: waiting ? { id: String(waiting.id), studentName: nameOf(waiting.profiles) } : null,
      })
    }
    void load()
    return () => { cancelled = true }
  }, [supabase, homeworkId, attemptId])

  const handleGraded = (
    questionId: string,
    graded: { score: number; feedback: string | null },
    attempt: { status: string; score: number | null },
  ) => {
    setState(current => current.kind !== 'ready' ? current : {
      ...current,
      attempt: { ...current.attempt, ...attempt },
      essays: current.essays.map(item => item.questionId === questionId && item.answer
        ? { ...item, answer: { ...item.answer, gradingStatus: 'graded', ...graded } }
        : item),
    })
  }

  const resultsHref = `/admin/homework/${homeworkId}/results`
  const submitted = state.kind === 'ready' && state.attempt.status !== 'in_progress'
  const pending = state.kind === 'ready'
    ? state.essays.filter(item => item.answer?.gradingStatus === 'pending').length
    : 0

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-900">
      <AdminHeader
        title={state.kind === 'ready' ? `Chấm bài: ${state.attempt.studentName}` : 'Chấm bài tự luận'}
        subtitle={state.kind === 'ready' ? state.attempt.homeworkTitle : undefined}
      />
      <main className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
        <Link
          href={resultsHref}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-teal-700 dark:text-slate-300 dark:hover:text-teal-300"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Kết quả của lớp
        </Link>

        {state.kind === 'loading' && (
          <div className="flex min-h-[40vh] items-center justify-center" role="status">
            <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
            <span className="sr-only">Đang tải bài làm</span>
          </div>
        )}

        {state.kind === 'error' && (
          <p role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" /> {state.message}
          </p>
        )}

        {state.kind === 'ready' && (
          <MathProvider>
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {!submitted
                  ? 'Học sinh đang làm, chưa nộp. Bạn xem được phần đã lưu, chấm được sau khi nộp.'
                  : state.attempt.submittedAt
                    ? `Nộp lúc ${new Date(state.attempt.submittedAt).toLocaleString('vi-VN')}`
                    : 'Đã nộp'}
              </p>
              {submitted && (
                <p aria-live="polite" className={`flex items-center gap-1.5 font-semibold ${pending > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
                  {pending > 0
                    ? <><Clock3 className="h-4 w-4" aria-hidden="true" /> Còn {pending} câu chờ chấm</>
                    : <><CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Đã chấm xong</>}
                  {state.attempt.score !== null && ` · ${formatPoints(state.attempt.score)}/10`}
                </p>
              )}
            </section>

            {state.essays.length === 0 && (
              <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                Bài này không có câu tự luận nào.
              </p>
            )}

            {state.essays.map(item => (
              <EssayCard
                key={item.questionId}
                attemptId={attemptId}
                item={item}
                canGrade={submitted}
                onGraded={(graded, attempt) => handleGraded(item.questionId, graded, attempt)}
              />
            ))}

            {submitted && pending === 0 && (
              <div className="flex flex-wrap justify-end gap-3">
                {state.next ? (
                  <Link
                    href={`/admin/homework/${homeworkId}/grade/${state.next.id}`}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 font-medium text-white hover:bg-teal-700"
                  >
                    Chấm bài tiếp theo: {state.next.studentName} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <Link
                    href={resultsHref}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 font-medium text-white hover:bg-teal-700"
                  >
                    Không còn bài chờ chấm, về kết quả
                  </Link>
                )}
              </div>
            )}
          </MathProvider>
        )}
      </main>
    </div>
  )
}

function EssayCard({
  attemptId,
  item,
  canGrade,
  onGraded,
}: {
  attemptId: string
  item: EssayItem
  canGrade: boolean
  onGraded: (
    graded: { score: number; feedback: string | null },
    attempt: { status: string; score: number | null },
  ) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const savedScore = item.answer?.score ?? null
  const savedFeedback = item.answer?.feedback ?? ''
  const graded = item.answer?.gradingStatus === 'graded'
  const [scoreText, setScoreText] = useState(savedScore === null ? '' : formatPoints(savedScore))
  const [feedback, setFeedback] = useState(savedFeedback)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const score = parseEssayScore(scoreText, item.maxScore)
  const changed = score !== savedScore || feedback.trim() !== savedFeedback
  const inputId = `score-${item.questionId}`

  const save = async () => {
    if (score === null || saving) return
    setSaving(true)
    setError(null)
    const { data, error: rpcError } = await supabase.rpc('grade_homework_essay', {
      p_attempt_id: attemptId,
      p_question_id: item.questionId,
      p_score: score,
      p_feedback: feedback,
    })
    setSaving(false)
    if (rpcError) {
      console.error('Chấm câu tự luận:', rpcError.message)
      setError(describeHomeworkEssayError(rpcError.message).message)
      return
    }
    const result = data as { status: string; score: number | null }
    onGraded(
      { score, feedback: feedback.trim() || null },
      { status: result.status, score: result.score === null ? null : Number(result.score) },
    )
  }

  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5 dark:border-slate-700">
        <h2 className="font-semibold text-slate-800 dark:text-white">
          Câu {item.number} <span className="font-normal text-slate-500 dark:text-slate-400">· {formatPoints(item.maxScore)} điểm</span>
        </h2>
        {canGrade && item.answer && (graded ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Đã chấm {savedScore !== null && formatPoints(savedScore)}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 dark:bg-amber-950/30 dark:text-amber-300">
            <Clock3 className="h-3.5 w-3.5" aria-hidden="true" /> Chờ chấm
          </span>
        ))}
      </header>

      <div className="space-y-4 p-4 sm:p-5">
        <MathContent content={item.content} className="text-slate-800 dark:text-slate-200" />
        {item.imageUrl && <QuestionImage src={item.imageUrl} alt="Hình minh hoạ" className="max-w-full" />}

        <div className="space-y-3 rounded-xl bg-slate-50 p-3 sm:p-4 dark:bg-slate-900/50">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Bài làm của học sinh</h3>
          {item.answer ? (
            <>
              <EssayAnswerImages
                attemptId={attemptId}
                questionId={item.questionId}
                source="homework"
                size="large"
                label="Ảnh bài làm"
              />
              {item.answer.text?.trim() && (
                <p className="whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {item.answer.text}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">Chưa làm câu này.</p>
          )}
        </div>

        {(item.solution || item.explanation || item.solutionImages.length > 0) && (
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-indigo-700 dark:text-indigo-300">
              Xem lời giải mẫu
            </summary>
            <div className="mt-2">
              <SolutionPanel solution={item.solution || item.explanation} imageUrls={item.solutionImages} />
            </div>
          </details>
        )}

        {canGrade && item.answer && (
          <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-700">
            <div>
              <label htmlFor={inputId} className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">Điểm</label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id={inputId}
                  value={scoreText}
                  onChange={event => { setScoreText(event.target.value); setError(null) }}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={scoreText.trim() !== '' && score === null}
                  aria-describedby={`${inputId}-hint`}
                  className={`h-11 w-24 rounded-lg border bg-white px-3 text-right text-lg font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500 dark:bg-slate-900 dark:text-white ${
                    scoreText.trim() !== '' && score === null ? 'border-red-400 dark:border-red-700' : 'border-slate-300 dark:border-slate-600'
                  }`}
                />
                <span className="text-slate-500 dark:text-slate-400">/ {formatPoints(item.maxScore)}</span>
                <button type="button" onClick={() => { setScoreText(formatPoints(item.maxScore)); setError(null) }} className="ml-2 h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">
                  Đủ điểm
                </button>
                <button type="button" onClick={() => { setScoreText('0'); setError(null) }} className="h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">
                  0 điểm
                </button>
              </div>
              <p id={`${inputId}-hint`} className={`mt-1 text-xs ${scoreText.trim() !== '' && score === null ? 'text-red-700 dark:text-red-300' : 'text-slate-500 dark:text-slate-400'}`}>
                Từ 0 tới {formatPoints(item.maxScore)}, lẻ tối đa hai chữ số, ví dụ 1,25.
              </p>
            </div>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">Nhận xét cho học sinh (không bắt buộc)</span>
              <textarea
                value={feedback}
                onChange={event => { setFeedback(event.target.value); setError(null) }}
                rows={3}
                maxLength={4000}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
              />
            </label>
            {error && (
              <p role="alert" className="flex items-center gap-2 text-sm font-medium text-red-700 dark:text-red-300">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> {error}
              </p>
            )}
            <div className="flex items-center justify-end gap-3">
              {graded && !changed && (
                <span className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Đã lưu
                </span>
              )}
              <button
                type="button"
                onClick={save}
                disabled={saving || score === null || (graded && !changed)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-600 px-5 font-medium text-white hover:bg-teal-700 disabled:bg-slate-300 disabled:text-slate-600 dark:disabled:bg-slate-600 dark:disabled:text-slate-300"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                {graded ? 'Lưu điểm mới' : 'Lưu điểm câu này'}
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  )
}

function nameOf(profile: unknown): string {
  const row = profile as { full_name?: string | null; email?: string | null } | null
  return row?.full_name || row?.email || 'Học sinh'
}
