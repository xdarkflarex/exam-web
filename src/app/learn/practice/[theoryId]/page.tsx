'use client'

/**
 * TỰ LUYỆN THEO BÀI — `/learn/practice/<theoryId>` (20261228_lesson_practice).
 *
 * Tối đa 10 câu ngẫu nhiên của một bài, không tính giờ. Bấm chấm là thấy đúng, sai và đáp
 * án từng câu. Không có lời giải. Chỉ lưu kết quả lần gần nhất, không vào bảng điểm.
 * Database quyết định người này nhận được những câu nào.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, CheckCircle2, Loader2, RefreshCw, XCircle } from 'lucide-react'
import CalculatorToggle from '@/components/fx580/CalculatorToggle'
import QuestionTrack, { type TrackStep } from '@/components/fragma/QuestionTrack'
import MathContent, { MathProvider } from '@/components/MathContent'
import QuestionImage from '@/components/QuestionImage'
import KnowledgePanel, { KnowledgeToggle } from '@/components/theories/KnowledgePanel'
import { createClient } from '@/lib/supabase/client'
import {
  describePracticeError,
  isAnswered,
  parsePracticeResult,
  parsePracticeSet,
  toPracticePayload,
  type PracticeDraft,
  type PracticeQuestion,
  type PracticeResult,
} from '@/lib/theories/lesson-practice'

const PRIMARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-teal-600 px-5 py-3 font-medium text-white transition-colors hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-60'
const SECONDARY =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-slate-300 px-5 py-3 font-medium text-slate-700 transition-colors hover:border-teal-500 dark:border-slate-600 dark:text-slate-200'

export default function LessonPracticePage() {
  const params = useParams()
  const theoryId = typeof params.theoryId === 'string' ? decodeURIComponent(params.theoryId) : ''
  const supabase = useMemo(() => createClient(), [])
  const [title, setTitle] = useState('')
  const [questions, setQuestions] = useState<PracticeQuestion[] | null>(null)
  const [drafts, setDrafts] = useState<Record<string, PracticeDraft>>({})
  const [result, setResult] = useState<PracticeResult | null>(null)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [treeOpen, setTreeOpen] = useState(false)

  const loadSet = useCallback(async () => {
    setQuestions(null)
    setDrafts({})
    setResult(null)
    setError(null)
    const { data, error: loadError } = await supabase.rpc('start_lesson_practice', { p_theory_id: theoryId })
    const next = loadError ? null : parsePracticeSet(data)
    if (!next) setError(describePracticeError(loadError?.message))
    setQuestions(next ?? [])
    window.scrollTo({ top: 0 })
  }, [supabase, theoryId])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadSet()
      void supabase
        .from('theories')
        .select('title')
        .eq('id', theoryId)
        .maybeSingle()
        .then(({ data }) => setTitle(typeof data?.title === 'string' ? data.title : ''))
    }, 0)
    return () => window.clearTimeout(timeoutId)
  }, [loadSet, supabase, theoryId])

  const update = (questionId: string, patch: PracticeDraft) =>
    setDrafts((current) => ({ ...current, [questionId]: { ...current[questionId], ...patch } }))

  const handleCheck = async () => {
    if (!questions?.length || checking) return
    setChecking(true)
    setError(null)
    const { data, error: checkError } = await supabase.rpc('check_lesson_practice', {
      p_theory_id: theoryId,
      p_answers: toPracticePayload(questions, drafts),
    })
    const checked = checkError ? null : parsePracticeResult(data)
    if (checked) {
      setResult(checked)
      window.scrollTo({ top: 0 })
    } else {
      setError(describePracticeError(checkError?.message))
    }
    setChecking(false)
  }

  const lessonHref = `/learn?theory=${encodeURIComponent(theoryId)}`
  const unanswered = (questions ?? []).filter((question) => !isAnswered(question, drafts[question.id])).length
  const trackSteps = (questions ?? []).map((question, index): TrackStep => {
    const checked = result?.byQuestion[question.id]
    const state = checked
      ? checked.isCorrect ? 'right' : 'wrong'
      : isAnswered(question, drafts[question.id]) ? 'done' : 'todo'
    return { id: question.id, number: index + 1, state }
  })

  return (
    <MathProvider>
      <div className="mx-auto max-w-3xl">
        {/* Dính dưới thanh điều hướng của /learn (cao 3.5rem): làm tới câu nào cũng tra được bài. */}
        <div className="sticky top-14 z-20 -mx-4 border-b border-slate-200 bg-slate-50/95 px-4 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95 sm:mx-0 sm:px-0">
          <div className="flex items-center gap-2">
            <Link href={lessonHref} className="mr-auto inline-flex min-h-11 items-center gap-2 text-sm text-slate-600 hover:text-teal-700 dark:text-slate-300 dark:hover:text-teal-300">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Về bài học
            </Link>
            <KnowledgeToggle open={treeOpen} onToggle={() => setTreeOpen((value) => !value)} />
            <span className="sm:hidden"><CalculatorToggle compact /></span>
            <span className="hidden sm:block"><CalculatorToggle /></span>
          </div>
          {trackSteps.length > 0 && (
            <QuestionTrack
              label="Các câu trong bộ này"
              steps={trackSteps}
              onSelect={(id) => document.getElementById(`cau-${id}`)?.scrollIntoView({ block: 'start' })}
            />
          )}
        </div>
        <p className="mt-5 text-sm font-semibold text-teal-700 dark:text-teal-300">Tự luyện</p>
        <h1 className="font-baloo text-2xl font-bold leading-snug text-slate-900 dark:text-white">{title || 'Bài học'}</h1>

        {result && (
          <div role="status" className="bento-tile-lead mt-5 p-5 sm:p-6">
            <p className="font-baloo text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
              Đúng {result.correct}/{result.total} câu
            </p>
            <span className="fg-meter mt-3" aria-hidden="true">
              <i style={{ width: `${(result.correct / result.total) * 100}%` }} />
            </span>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
              Đáp án từng câu ở bên dưới. Kết quả này chỉ để bạn tự theo dõi, không tính vào bảng điểm.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={() => void loadSet()} className={PRIMARY}>
                <RefreshCw className="h-5 w-5" aria-hidden="true" />
                Bộ câu khác
              </button>
              <Link href={lessonHref} className={SECONDARY}>Xem lại lý thuyết</Link>
            </div>
          </div>
        )}

        {questions === null && (
          <div className="fg-wait mt-6 space-y-4">
            <p role="status" className="sr-only">Đang lấy câu hỏi...</p>
            {[0, 1, 2].map((index) => (
              <div key={index} aria-hidden="true" className="fg-skeleton bento-tile p-5 sm:p-6">
                <span className="fg-bone h-4 w-16" />
                <span className="fg-bone mt-4 h-5 w-11/12" />
                {[0, 1, 2, 3].map((option) => <span key={option} className="fg-bone mt-3 h-12 w-full" />)}
              </div>
            ))}
          </div>
        )}

        {questions?.length === 0 && !error && (
          <p className="bento-tile mt-6 p-6 text-slate-600 dark:text-slate-300">Bài này chưa có câu tự luyện.</p>
        )}

        <ol className="mt-6 space-y-4">
          {questions?.map((question, index) => (
            <li key={question.id} id={`cau-${question.id}`} className="bento-tile scroll-mt-44 p-5 sm:p-6">
              <QuestionBody
                question={question}
                number={index + 1}
                draft={drafts[question.id]}
                checked={result?.byQuestion[question.id] ?? null}
                onChange={(patch) => update(question.id, patch)}
              />
            </li>
          ))}
        </ol>

        {error && (
          <p role="alert" className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">{error}</p>
        )}

        {questions !== null && !result && (
          <div className="mt-6 flex flex-wrap items-center gap-4 pb-8">
            {questions.length > 0 && (
              <button type="button" onClick={() => void handleCheck()} disabled={checking || unanswered === questions.length} className={PRIMARY}>
                {checking && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
                {checking ? 'Đang chấm...' : 'Chấm bài'}
              </button>
            )}
            {error && (
              <button type="button" onClick={() => void loadSet()} className={SECONDARY}>Bộ câu khác</button>
            )}
            {unanswered > 0 && (
              <p className="text-sm tabular-nums text-slate-600 dark:text-slate-300">
                Còn {unanswered} câu chưa làm xong. Câu bỏ trống tính là sai.
              </p>
            )}
          </div>
        )}
      </div>
      <KnowledgePanel open={treeOpen} onClose={() => setTreeOpen(false)} theoryId={theoryId} />
    </MathProvider>
  )
}

interface QuestionBodyProps {
  question: PracticeQuestion
  number: number
  draft: PracticeDraft | undefined
  checked: PracticeResult['byQuestion'][string] | null
  onChange: (patch: PracticeDraft) => void
}

function QuestionBody({ question, number, draft, checked, onChange }: QuestionBodyProps) {
  return (
    <fieldset disabled={checked !== null} className="min-w-0">
      <legend className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
        Câu {number}
        {checked && (
          <span className={`inline-flex items-center gap-1 ${checked.isCorrect ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
            {checked.isCorrect ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <XCircle className="h-4 w-4" aria-hidden="true" />}
            {checked.isCorrect ? 'Đúng' : 'Sai'}
          </span>
        )}
      </legend>
      <MathContent content={question.content} className="mt-2 text-slate-800 dark:text-slate-100" />
      {question.tikz_image_url && <QuestionImage src={question.tikz_image_url} alt={`Hình của câu ${number}`} className="mt-3" />}

      {question.question_type === 'multiple_choice' && (
        <div className="mt-4 space-y-2">
          {question.answers.map((option, index) => {
            const picked = draft?.selectedAnswer === option.id
            const right = checked?.key.some((key) => key.id === option.id) ?? false
            const tone = right
              ? 'border-green-600 bg-green-50 dark:border-green-500 dark:bg-green-900/20'
              : picked && checked
                ? 'border-red-600 bg-red-50 dark:border-red-500 dark:bg-red-900/20'
                : picked
                  ? 'border-teal-600 bg-teal-50 dark:border-teal-400 dark:bg-teal-900/30'
                  : 'border-slate-300 dark:border-slate-600'
            return (
              <label key={option.id} className={`flex min-h-12 items-center gap-3 rounded-lg border p-3 ${tone} ${checked ? '' : 'cursor-pointer hover:border-teal-500'}`}>
                <input
                  type="radio"
                  name={question.id}
                  checked={picked}
                  onChange={() => onChange({ selectedAnswer: option.id })}
                  className="h-4 w-4 shrink-0 accent-teal-600"
                />
                <span className="font-semibold text-slate-600 dark:text-slate-300">{String.fromCharCode(65 + index)}.</span>
                <MathContent content={option.content} className="min-w-0 flex-1 text-slate-800 dark:text-slate-100" />
                {right && <span className="shrink-0 text-sm font-semibold text-green-700 dark:text-green-400">Đáp án</span>}
              </label>
            )
          })}
        </div>
      )}

      {question.question_type === 'true_false' && (
        <ol className="mt-4 space-y-2">
          {question.answers.map((option, index) => {
            const picked = draft?.selectedAnswers?.[String(option.order_index)]
            const key = checked?.key.find((item) => item.id === option.id)
            return (
              <li key={option.id} className="rounded-lg border border-slate-300 p-3 dark:border-slate-600">
                <div className="flex gap-2 text-slate-800 dark:text-slate-100">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">{String.fromCharCode(97 + index)})</span>
                  <MathContent content={option.content} className="min-w-0 flex-1" />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 pl-6">
                  {[true, false].map((value) => (
                    <label key={String(value)} className={`flex min-h-10 items-center gap-2 text-sm text-slate-700 dark:text-slate-200 ${checked ? '' : 'cursor-pointer'}`}>
                      <input
                        type="radio"
                        name={`${question.id}-${option.order_index}`}
                        checked={picked === value}
                        onChange={() => onChange({ selectedAnswers: { ...draft?.selectedAnswers, [String(option.order_index)]: value } })}
                        className="h-4 w-4 accent-teal-600"
                      />
                      {value ? 'Đúng' : 'Sai'}
                    </label>
                  ))}
                  {key && (
                    <span className={`inline-flex items-center gap-1 text-sm font-semibold ${picked === key.is_correct ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
                      {picked === key.is_correct ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <XCircle className="h-4 w-4" aria-hidden="true" />}
                      Đáp án: {key.is_correct ? 'Đúng' : 'Sai'}
                    </span>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {question.question_type === 'short_answer' && (
        <div className="mt-4">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            Đáp án của bạn
            <input
              type="text"
              autoComplete="off"
              value={draft?.textAnswer ?? ''}
              onChange={(event) => onChange({ textAnswer: event.target.value })}
              className="mt-1 block w-full max-w-xs rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>
          {checked && !checked.isCorrect && checked.key[0] && (
            <div className="mt-3 flex items-center gap-2 text-sm font-semibold text-green-700 dark:text-green-400">
              Đáp án: <MathContent content={checked.key[0].content} />
            </div>
          )}
        </div>
      )}
    </fieldset>
  )
}
