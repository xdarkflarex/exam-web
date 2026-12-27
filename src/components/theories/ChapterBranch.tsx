'use client'

/**
 * Cành đang chọn, phóng to: mỗi lá một bài. Màn rộng thì cành nằm ngang, dưới 1024px thì đi dọc.
 *
 * Bài chưa có bài giảng vẫn là một lá như các bài khác, chỉ khác tên không bấm được. Đừng vẽ
 * chúng thành kiểu riêng: chương nào nhiều bài trống sẽ trông như một trang khác.
 */

import type { CSSProperties } from 'react'
import Link from 'next/link'
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, PencilLine, Route } from 'lucide-react'
import { MASTERY_FACE } from '@/components/theories/mastery-face'
import { getMasteryStatusLabel } from '@/lib/analytics/knowledge-mastery'
import { formatDeadline, splitLessonTitle, type MapChapter, type MapGrade } from '@/lib/theories/knowledge-map'
import type { SkillTreeItem } from '@/types/skill-tree'
import '@/components/fragma/fragma.css'

export const lessonButtonId = (lessonId: string) => `lesson-${lessonId}`

/** Số bài trong lá; bài không đánh số thì là icon. */
export function LeafMark({ lesson, small = false }: { lesson: SkillTreeItem; small?: boolean }) {
  const { number, review } = splitLessonTitle(lesson.title)
  const Icon = review ? PencilLine : BookOpen
  return (
    <span
      aria-hidden="true"
      data-bare={lesson.published ? undefined : ''}
      className={`fg-leaf font-baloo ${small ? 'h-8 w-8 text-sm' : 'h-12 w-12 text-xl lg:h-14 lg:w-14 lg:text-2xl'} ${MASTERY_FACE[lesson.mastery].leaf}`}
    >
      {number ?? <Icon className={small ? 'h-3.5 w-3.5' : 'h-5 w-5'} />}
    </span>
  )
}

/** Trạng thái bằng icon và CHỮ, không chỉ bằng màu lá. Chưa có dữ liệu thì im lặng. */
export function MasteryLine({ lesson, className = '' }: { lesson: SkillTreeItem; className?: string }) {
  if (lesson.mastery === 'no_data') return null
  const { Icon, text } = MASTERY_FACE[lesson.mastery]
  return (
    <p className={`flex items-center gap-1.5 text-sm font-medium tabular-nums ${text} ${className}`}>
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {getMasteryStatusLabel(lesson.mastery)}
      {lesson.accuracy !== null && `, đúng ${lesson.accuracy}%`}
    </p>
  )
}

interface Props {
  grade: MapGrade
  chapter: MapChapter
  /** Mốc thời gian dùng chung của trang; `null` khi chưa đọc được đồng hồ. */
  now: number | null
  onChapter: (id: string) => void
  onOpen: (lessonId: string) => void
}

export default function ChapterBranch({ grade, chapter, now, onChapter, onOpen }: Props) {
  const index = grade.chapters.indexOf(chapter)
  const previous = grade.chapters[index - 1]
  const next = grade.chapters[index + 1]

  return (
    <section
      id="chapter-branch"
      aria-labelledby="branch-title"
      className="scroll-mt-20 rounded-3xl border border-slate-200 bg-[var(--background-card)] p-5 dark:border-slate-700 sm:p-7"
    >
      <header className="flex items-start gap-3">
        <div className="mr-auto min-w-0">
          <p className="text-sm font-semibold text-teal-700 dark:text-teal-300">{chapter.label || grade.name}</p>
          <h2 id="branch-title" className="text-balance font-baloo text-2xl font-bold leading-tight text-slate-900 dark:text-white sm:text-3xl">
            {chapter.title}
          </h2>
        </div>
        <Step chapter={previous} label="Chương trước" Icon={ChevronLeft} onChapter={onChapter} />
        <Step chapter={next} label="Chương sau" Icon={ChevronRight} onChapter={onChapter} />
      </header>

      <ol key={chapter.id} className="fg-stem mt-6 lg:mt-4" style={{ '--fg-n': chapter.lessons.length } as CSSProperties}>
        {chapter.lessons.map((lesson, i) => (
          <Lesson key={lesson.id} lesson={lesson} index={i} last={i === chapter.lessons.length - 1} now={now} onOpen={onOpen} />
        ))}
      </ol>
    </section>
  )
}

function Step({
  chapter,
  label,
  Icon,
  onChapter,
}: {
  chapter: MapChapter | undefined
  label: string
  Icon: typeof ChevronLeft
  onChapter: (id: string) => void
}) {
  return (
    <button
      type="button"
      disabled={!chapter}
      onClick={() => chapter && onChapter(chapter.id)}
      aria-label={chapter ? `${label}: ${chapter.name}` : label}
      title={chapter?.name}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-slate-300 text-slate-700 transition-colors hover:border-teal-600 hover:text-teal-700 disabled:opacity-35 disabled:hover:border-slate-300 disabled:hover:text-slate-700 dark:border-slate-600 dark:text-slate-200 dark:hover:border-teal-400 dark:hover:text-teal-300 dark:disabled:hover:border-slate-600 dark:disabled:hover:text-slate-200"
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
    </button>
  )
}

function Lesson({
  lesson,
  index,
  last,
  now,
  onOpen,
}: {
  lesson: SkillTreeItem
  index: number
  last: boolean
  now: number | null
  onOpen: (lessonId: string) => void
}) {
  const { label, name } = splitLessonTitle(lesson.title)
  const deadline = lesson.nextDeadline && now !== null ? formatDeadline(lesson.nextDeadline, now) : null
  // Bài đứng trước trong cùng chương mà đã vững thì thứ tự trên cành đã nói hộ.
  const needed = lesson.prerequisites.filter((item) => item.group !== lesson.group || item.met === false)
  const low = index % 2 === 1
  const [from, to] = low ? [1, 0] : [0, 1]

  return (
    <li className="fg-stem-node group" data-low={low || undefined} style={{ '--fg-i': index } as CSSProperties}>
      {!last && (
        <>
          <svg viewBox="0 0 40 100" preserveAspectRatio="none" aria-hidden="true" className="fg-stem-down">
            <path d={`M${6 + from * 14} 0C${6 + from * 14} 50 ${6 + to * 14} 50 ${6 + to * 14} 100`} />
          </svg>
          <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true" className="fg-stem-across">
            <path d={`M0 ${12 + from * 16}C50 ${12 + from * 16} 50 ${12 + to * 16} 100 ${12 + to * 16}`} />
          </svg>
        </>
      )}
      <span className="fg-stem-leaf"><LeafMark lesson={lesson} /></span>

      <div className="fg-stem-text">
        <h3 className="text-base font-semibold leading-snug text-slate-900 dark:text-white">
          {lesson.published ? (
            // Vùng bấm phủ cả ô bằng `after:`; các nút nhỏ bên dưới nằm trên nó nhờ `z-10`.
            <button
              id={lessonButtonId(lesson.id)}
              type="button"
              onClick={() => onOpen(lesson.id)}
              className="text-left outline-none after:absolute after:inset-0 after:rounded-2xl group-hover:text-teal-700 focus-visible:after:outline-2 focus-visible:after:outline-teal-600 dark:group-hover:text-teal-300"
            >
              {label && <span className="sr-only">{label}. </span>}
              {name}
            </button>
          ) : (
            <>
              {label && <span className="sr-only">{label}. </span>}
              {name}
            </>
          )}
        </h3>
        {!lesson.published && <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Chưa có bài giảng</p>}
        <MasteryLine lesson={lesson} className="mt-1" />
        {lesson.answered > 0 && lesson.answered < lesson.total && (
          <p className="mt-1 text-sm tabular-nums text-slate-600 dark:text-slate-400">Đã làm {lesson.answered}/{lesson.total} câu</p>
        )}
        {lesson.pending > 0 && (
          <p className="mt-1 text-sm tabular-nums text-slate-600 dark:text-slate-400">{lesson.pending} câu chờ chấm</p>
        )}

        {lesson.openAssignments > 0 && lesson.nextAssignmentId && (
          <p className="mt-2">
            <Link
              href={`/homework/prepare/${lesson.nextAssignmentId}`}
              className="relative z-10 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-teal-700 px-3.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-400 dark:text-teal-950 dark:hover:bg-teal-300"
            >
              Làm bài tập
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            {deadline && (
              <span className={`mt-1 block text-sm ${deadline.urgent ? 'font-semibold text-rose-700 dark:text-rose-300' : 'text-slate-600 dark:text-slate-400'}`}>
                {deadline.text}
              </span>
            )}
          </p>
        )}

        {needed.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onOpen(item.id)}
            className="relative z-10 mt-2 flex items-start gap-1.5 text-left text-sm text-slate-600 hover:text-teal-700 hover:underline dark:text-slate-400 dark:hover:text-teal-300"
          >
            <Route className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Nên học trước: {item.title}
          </button>
        ))}
      </div>
    </li>
  )
}
