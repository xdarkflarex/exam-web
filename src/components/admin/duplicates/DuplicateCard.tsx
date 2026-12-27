'use client'

import { memo } from 'react'
import { Check, Loader2, PenLine, X } from 'lucide-react'
import MathContent from '@/components/MathContent'
import QuestionImage from '@/components/QuestionImage'
import type { ReviewItem, ReviewQuestion } from '@/lib/questions/duplicate-review'
import { DIFFERENCE_LABELS, KIND_LABELS } from '@/lib/questions/duplicates/labels'
import type { DuplicateKind, PairDifference } from '@/lib/questions/duplicates/rules'

const KIND_TONE: Record<DuplicateKind, string> = {
  lech_dap_an: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
  trung: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-200',
  viet_khac: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-200',
  nhin_hinh: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  mot_phan: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
  khac_dang: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
}

const WARNING = 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'

interface Props {
  item: ReviewItem
  questions: ReviewQuestion[]
  keeper: string
  selected: boolean
  busy: boolean
  /** Cặp thường nên giữ cả hai: nút giữ thành nút chính. */
  keepBoth: boolean
  onSelect: (key: string) => void
  onKeep: (key: string, id: string) => void
  onMerge: (item: ReviewItem) => void
  onDismiss: (item: ReviewItem) => void
  onEdit: (id: string) => void
}

/** Một nhóm câu nghi trùng, đặt cạnh nhau. `memo` vì mỗi thẻ là hàng chục khối MathJax. */
const DuplicateCard = memo(function DuplicateCard({
  item, questions, keeper, selected, busy, keepBoth, onSelect, onKeep, onMerge, onDismiss, onEdit,
}: Props) {
  const [first] = item.pairs
  // Hai bên cùng "có hình" thì dòng đó không nói thêm gì: nhìn hai hình bên dưới.
  const differences = first.differences.filter((row) => row.a.join('\n') !== row.b.join('\n'))
  const primary = 'bg-teal-600 text-white hover:bg-teal-700'
  const secondary =
    'border border-slate-300 text-slate-700 hover:border-slate-400 dark:border-slate-600 dark:text-slate-200'
  const button =
    'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50'

  return (
    <article
      aria-busy={busy}
      className={`space-y-4 rounded-2xl border bg-[var(--background-card)] p-4 sm:p-5 ${
        selected ? 'border-teal-500' : 'border-[var(--border)]'
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <input
          type="checkbox"
          checked={selected}
          onChange={() => onSelect(item.key)}
          aria-label={`Chọn nhóm ${item.ids.join(', ')}`}
          className="h-5 w-5 accent-teal-600"
        />
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${KIND_TONE[first.kind]}`}>
          {KIND_LABELS[first.kind].label}
        </span>
        {item.isNew && (
          <span className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-medium text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200">
            Mới
          </span>
        )}
        {!item.sameTaxonomy && (
          <span className={`rounded-full px-3 py-1 text-xs font-medium ${WARNING}`}>Phân loại khác nhau</span>
        )}
        <span className="text-xs text-[var(--foreground-secondary)]">{first.reason}</span>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <button
            onClick={() => onDismiss(item)}
            disabled={busy}
            className={`${button} ${keepBoth ? primary : secondary}`}
          >
            {keepBoth ? 'Giữ cả hai' : 'Không phải trùng'}
          </button>
          <button
            onClick={() => onMerge(item)}
            disabled={busy}
            className={`${button} ${keepBoth ? secondary : primary}`}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Gộp, ẩn {item.ids.length - 1} câu
          </button>
        </div>
      </div>

      {differences.length > 0 && <Differences rows={differences} />}

      <div className="grid gap-4 lg:grid-cols-2">
        {questions.map((question) => (
          <QuestionPanel
            key={question.id}
            group={item.key}
            question={question}
            kept={question.id === keeper}
            onKeep={() => onKeep(item.key, question.id)}
            onEdit={() => onEdit(question.id)}
          />
        ))}
      </div>
    </article>
  )
})

export default DuplicateCard

/** Hai cột theo đúng thứ tự hai câu bên dưới. */
function Differences({ rows }: { rows: PairDifference[] }) {
  return (
    <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-900/20">
      {rows.map((row) => (
        <div key={row.kind} className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
          <DifferenceSide label={DIFFERENCE_LABELS[row.kind]} values={row.a} />
          <DifferenceSide label={DIFFERENCE_LABELS[row.kind]} values={row.b} />
        </div>
      ))}
    </div>
  )
}

const MAX_VALUES = 12

function DifferenceSide({ label, values }: { label: string; values: string[] }) {
  return (
    <div className="flex min-w-0 gap-2">
      <span className="flex-shrink-0 text-amber-800 dark:text-amber-200">{label}:</span>
      {values.length > 0 ? (
        <MathContent
          content={values.slice(0, MAX_VALUES).join(' · ') + (values.length > MAX_VALUES ? ' · …' : '')}
          className="min-w-0 font-medium text-[var(--foreground)]"
        />
      ) : (
        <span className="text-[var(--foreground-secondary)]">không có</span>
      )}
    </div>
  )
}

function QuestionPanel({
  group, question, kept, onKeep, onEdit,
}: {
  group: string
  question: ReviewQuestion
  kept: boolean
  onKeep: () => void
  onEdit: () => void
}) {
  return (
    <section
      className={`min-w-0 space-y-3 rounded-xl border p-4 text-sm ${
        kept
          ? 'border-teal-400 bg-teal-50 dark:border-teal-700 dark:bg-teal-900/20'
          : 'border-[var(--border)] bg-[var(--background)]'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-[var(--foreground)]">
          <input
            type="radio"
            name={`giu-${group}`}
            checked={kept}
            onChange={onKeep}
            className="h-4 w-4 accent-teal-600"
          />
          Giữ câu này
        </label>
        <button
          onClick={onEdit}
          aria-label={`Sửa câu ${question.id}`}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-teal-700 hover:underline dark:text-teal-300"
        >
          <PenLine className="h-3.5 w-3.5" />
          Sửa
        </button>
      </div>

      <div className="space-y-0.5 text-xs text-[var(--foreground-secondary)]">
        <p className="break-all">{question.id}</p>
        <p>
          {question.uses > 0 ? `Đang dùng ở ${question.uses} đề, bài` : 'Chưa dùng ở đề nào'}
          {' · '}
          {question.has_solution ? 'có lời giải' : 'chưa có lời giải'}
        </p>
        <p>{question.taxonomy ?? 'Chưa phân loại'}</p>
      </div>

      <MathContent content={question.content} className="block text-[var(--foreground)]" />
      {question.tikz_image_url ? (
        <QuestionImage src={question.tikz_image_url} alt={`Hình của câu ${question.id}`} />
      ) : (
        question.has_figure && (
          <p className="text-xs text-amber-700 dark:text-amber-300">Hình chỉ có mã TikZ, chưa dựng ảnh.</p>
        )
      )}
      <Answers question={question} />
    </section>
  )
}

function Answers({ question }: { question: ReviewQuestion }) {
  if (question.answers.length === 0) {
    return <p className="text-xs text-[var(--foreground-secondary)]">Không có đáp án.</p>
  }
  const isTrueFalse = question.question_type === 'true_false'
  const isShortAnswer = question.question_type === 'short_answer'
  return (
    <ul className="space-y-1.5">
      {question.answers.map((answer, index) => (
        <li
          key={answer.id}
          className={`flex gap-2 ${
            answer.is_correct ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'text-[var(--foreground)]'
          }`}
        >
          {answer.is_correct ? (
            <Check aria-label={isTrueFalse ? 'Đúng' : 'Đáp án đúng'} className="mt-0.5 h-4 w-4 flex-shrink-0" />
          ) : (
            <X
              aria-label={isTrueFalse ? 'Sai' : 'Không phải đáp án'}
              className="mt-0.5 h-4 w-4 flex-shrink-0 text-slate-400"
            />
          )}
          <span className="flex-shrink-0">
            {isShortAnswer ? 'Đáp án:' : isTrueFalse ? `${'abcdefgh'[index]})` : `${'ABCDEFGH'[index]}.`}
          </span>
          <MathContent content={answer.content} className="min-w-0" />
        </li>
      ))}
    </ul>
  )
}
