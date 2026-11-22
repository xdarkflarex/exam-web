'use client'

/**
 * Bước 2 — chọn đề ôn tập. Mỗi thẻ đề mang tiến độ CỦA LỚP ĐANG CHỌN với đề đó
 * (bao nhiêu em đã nộp, điểm trung bình), nên giáo viên thấy ngay đề nào lớp
 * đã làm, đề nào chưa đụng tới — trước cả khi bấm vào.
 *
 * Màn rộng (xl): một cột dọc cạnh bảng kết quả, đổi đề không phải cuộn. Màn
 * hẹp hơn: một dải thẻ cuộn ngang, để bảng kết quả vẫn ở ngay bên dưới.
 */

import { useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { formatScore, type RosterStats } from '@/lib/analytics/practice-results'
import ProgressSplit, { ProgressLegend } from './ProgressSplit'

export interface ExamChoice {
  id: string
  title: string
  grade: number | null
  isPublished: boolean | null
  stats: RosterStats
}

interface ExamPickerProps {
  primary: readonly ExamChoice[]
  others: readonly ExamChoice[]
  selectedId: string | null
  onSelect: (id: string) => void
  labelledBy: string
  /** Hiện khi không có đề nào trong nhóm chính. */
  emptyText: string
}

const STRIP = 'flex gap-3 overflow-x-auto pb-2 snap-x xl:flex-col xl:overflow-visible xl:pb-0'

export default function ExamPicker({ primary, others, selectedId, onSelect, labelledBy, emptyText }: ExamPickerProps) {
  // `null` = để trang tự quyết: mở sẵn khi đề đang chọn nằm trong nhóm khối khác.
  const [othersOpenChoice, setOthersOpenChoice] = useState<boolean | null>(null)
  const othersOpen = othersOpenChoice ?? others.some((exam) => exam.id === selectedId)

  return (
    <div className="space-y-3">
      <ProgressLegend />

      {primary.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-600 dark:border-slate-600 dark:text-slate-400">
          {emptyText}
        </p>
      ) : (
        <div role="radiogroup" aria-labelledby={labelledBy} className={STRIP}>
          {primary.map((exam) => (
            <ExamCard key={exam.id} exam={exam} selected={exam.id === selectedId} onSelect={onSelect} />
          ))}
        </div>
      )}

      {others.length > 0 && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setOthersOpenChoice(!othersOpen)}
            aria-expanded={othersOpen}
            aria-controls="practice-results-other-exams"
            className="inline-flex items-center gap-1.5 rounded-lg text-sm font-semibold text-teal-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 dark:text-teal-300 dark:focus-visible:ring-teal-400"
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${othersOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            {othersOpen ? 'Ẩn' : 'Xem thêm'} {others.length} đề của khối khác
          </button>
          {othersOpen && (
            <div id="practice-results-other-exams" role="radiogroup" aria-label="Đề của khối khác" className={STRIP}>
              {others.map((exam) => (
                <ExamCard key={exam.id} exam={exam} selected={exam.id === selectedId} onSelect={onSelect} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function ExamCard({ exam, selected, onSelect }: { exam: ExamChoice; selected: boolean; onSelect: (id: string) => void }) {
  const { stats } = exam
  return (
    <label
      className={`relative block w-64 shrink-0 cursor-pointer snap-start rounded-xl border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-700 has-[:focus-visible]:ring-offset-2 dark:has-[:focus-visible]:ring-teal-400 dark:has-[:focus-visible]:ring-offset-slate-900 xl:w-auto ${
        selected
          ? 'border-teal-700 bg-teal-50 shadow-sm dark:border-teal-400 dark:bg-teal-900/30'
          : 'border-slate-200 bg-white hover:border-teal-600 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-teal-400'
      }`}
    >
      {/* Cùng `name` với nhóm đề khối khác: phím mũi tên đi qua cả hai nhóm. */}
      <input
        type="radio"
        name="practice-results-exam"
        value={exam.id}
        checked={selected}
        onChange={() => onSelect(exam.id)}
        className="sr-only"
      />
      <span className="flex items-start gap-2">
        <span className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold text-slate-800 dark:text-slate-100">{exam.title}</span>
        {selected && <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />}
      </span>
      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
        {exam.grade ? `Khối ${exam.grade}` : 'Mọi khối'}
        {exam.isPublished === false && (
          <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200">
            Chưa xuất bản
          </span>
        )}
      </span>
      <span className="mt-2.5 block">
        <ProgressSplit size="thin" submitted={stats.submitted} inProgress={stats.inProgress} notStarted={stats.notStarted} />
      </span>
      <span className="mt-1.5 block text-xs text-slate-600 dark:text-slate-300">
        {stats.roster === 0 ? (
          'Chưa có học sinh'
        ) : (
          <>
            <strong className="font-semibold text-slate-800 dark:text-slate-100">
              {stats.submitted}/{stats.roster}
            </strong>{' '}
            em đã nộp
            {stats.inProgress > 0 && ` · ${stats.inProgress} đang làm`}
            {stats.averageScore !== null && ` · ĐTB ${formatScore(stats.averageScore)}`}
          </>
        )}
      </span>
    </label>
  )
}
