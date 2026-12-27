'use client'

/**
 * Trang đọc một bài: mục lục của chương bên trái, bài giảng bên phải, cuối bài có bài trước và
 * bài sau. Thay khung hẹp cạnh lộ trình trước đây: công thức dài bị cắt vì khung chỉ rộng một
 * nửa trang.
 *
 * Phỏng theo "Page Turn" và "Focus Rail" của Fragma UI (MIT, xem LICENSE.txt trong
 * `components/fragma`).
 */

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Route } from 'lucide-react'
import MathContent from '@/components/MathContent'
import { AxisLoader } from '@/components/fragma/PageLoader'
import { LeafMark } from '@/components/theories/ChapterBranch'
import LessonPracticeCard from '@/components/theories/LessonPracticeCard'
import { MASTERY_FACE } from '@/components/theories/mastery-face'
import TheoryStages from '@/components/theories/TheoryStages'
import { getMasteryStatusLabel, type MasteryStat } from '@/lib/analytics/knowledge-mastery'
import type { TheoryAssignmentInfo } from '@/lib/analytics/theory-mastery-data'
import { formatDeadline, lessonNeighbours, splitLessonTitle, type LessonPlace } from '@/lib/theories/knowledge-map'
import type { SkillTreeItem } from '@/types/skill-tree'
import type { KnowledgeBlock } from '@/types/theories'
import '@/components/fragma/fragma.css'

export interface LessonContent {
  blocks: KnowledgeBlock[]
  contentMd: string | null
}

interface Props {
  place: LessonPlace
  description: string | null
  stat: MasteryStat | undefined
  assignments: TheoryAssignmentInfo[]
  now: number | null
  /** `undefined`: đang tải. */
  content: LessonContent | 'error' | undefined
  onRetry: () => void
  onOpen: (lessonId: string) => void
  onClose: () => void
}

export default function LessonReader({ place, description, stat, assignments, now, content, onRetry, onOpen, onClose }: Props) {
  const { grade, chapter, lesson } = place
  const { label, name } = splitLessonTitle(lesson.title)
  const { previous, next } = lessonNeighbours(grade, lesson.id)
  const position = chapter.lessons.indexOf(lesson)
  const titleRef = useRef<HTMLHeadingElement>(null)

  // Sang bài khác thì trình đọc màn hình và phím Tab bắt đầu lại từ tên bài.
  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true })
  }, [lesson.id])

  const face = stat && MASTERY_FACE[stat.status]

  return (
    <div className="lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start lg:gap-7">
      <nav
        aria-label="Các bài trong chương"
        className="hidden lg:sticky lg:top-20 lg:block lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto"
      >
        <BackToTree onClose={onClose} />
        <p className="mb-3 mt-5 text-sm font-semibold text-slate-600 dark:text-slate-400">{chapter.name}</p>
        <ol className="fg-contents">
          {chapter.lessons.map((item, index) => (
            <li key={item.id} data-passed={index < position || undefined}>
              <button
                type="button"
                disabled={!item.published}
                aria-current={item.id === lesson.id ? 'page' : undefined}
                onClick={() => onOpen(item.id)}
                className="flex w-full items-center gap-3 rounded-xl py-2 pl-1 pr-3 text-left text-sm text-slate-700 hover:text-teal-700 disabled:text-slate-500 dark:text-slate-300 dark:hover:text-teal-300 dark:disabled:text-slate-400"
              >
                <LeafMark lesson={item} small />
                <span className="min-w-0">
                  {splitLessonTitle(item.title).name}
                  {!item.published && <span className="block text-xs">chưa có bài giảng</span>}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mb-3 lg:hidden"><BackToTree onClose={onClose} /></div>

      <article key={lesson.id} aria-labelledby="lesson-title" className="fg-page min-w-0">
        <header className="board ruler-edge rounded-3xl p-5 pt-8 sm:p-8 sm:pt-10">
          <p className="chalk-teal text-sm font-semibold">
            {grade.name} · {chapter.label || chapter.title}
            {label && ` · ${label}`}
          </p>
          <h1 id="lesson-title" ref={titleRef} tabIndex={-1} className="mt-1 font-baloo text-3xl font-bold leading-tight outline-none sm:text-4xl">
            {name}
          </h1>
          {description && <p className="chalk-dim mt-3 max-w-3xl text-sm leading-relaxed">{description}</p>}
          {stat && face && (
            <p className="mt-4 inline-flex items-center gap-2 text-sm font-semibold tabular-nums" style={{ color: face.chalk ?? undefined }}>
              <face.Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {getMasteryStatusLabel(stat.status)}: đúng {stat.correctCount}/{stat.answeredCount} câu đã chấm
            </p>
          )}
        </header>

        <div className="mt-5 space-y-5">
          {assignments.map((assignment) => <Homework key={assignment.id} assignment={assignment} now={now} />)}

          {lesson.prerequisites.length > 0 && (
            <div className="flex gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-100">
              <Route className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>
                Bài này dùng lại kiến thức của{' '}
                {lesson.prerequisites.map((item, index) => (
                  <span key={item.id}>
                    {index > 0 && ', '}
                    <button type="button" onClick={() => onOpen(item.id)} className="font-semibold underline underline-offset-2">{item.title}</button>
                    {item.met === false && ' (chưa vững)'}
                  </span>
                ))}
                . Em vẫn đọc được ngay nếu muốn.
              </p>
            </div>
          )}

          {!lesson.published ? (
            <p className="py-10 text-center text-slate-600 dark:text-slate-300">Bài này chưa có bài giảng.</p>
          ) : content === 'error' ? (
            <div role="alert" className="py-10 text-center text-slate-700 dark:text-slate-200">
              <p>Chưa tải được bài này. Em kiểm tra mạng rồi thử lại nhé.</p>
              <button type="button" onClick={onRetry} className="mt-3 min-h-11 rounded-xl bg-teal-700 px-5 font-semibold text-white hover:bg-teal-800">Thử lại</button>
            </div>
          ) : content ? (
            <>
              {content.blocks.length > 0 ? (
                <TheoryStages blocks={content.blocks} />
              ) : content.contentMd ? (
                <div className="min-w-0 overflow-x-auto rounded-2xl border border-slate-200 bg-[var(--background-card)] p-5 dark:border-slate-700">
                  <MathContent content={content.contentMd} format="markdown" className="max-w-full" />
                </div>
              ) : (
                <p className="py-10 text-center text-slate-600 dark:text-slate-300">Bài này chưa có nội dung.</p>
              )}
              <LessonPracticeCard theoryId={lesson.id} />
            </>
          ) : (
            <div role="status" className="fg-wait flex flex-col items-center gap-4 py-16 text-sm text-slate-600 dark:text-slate-300">
              <AxisLoader />
              Đang mở bài...
            </div>
          )}
        </div>

        <nav aria-label="Bài trước và bài sau" className="mt-8 grid gap-3 border-t border-slate-200 pt-6 dark:border-slate-700 sm:grid-cols-2">
          {previous && <Turn lesson={previous} label="Bài trước" onOpen={onOpen} />}
          {next && <Turn lesson={next} label="Bài sau" forward onOpen={onOpen} />}
        </nav>
      </article>
    </div>
  )
}

function BackToTree({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      onClick={onClose}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-300 bg-[var(--background-card)] px-4 text-sm font-semibold text-slate-800 transition-colors hover:border-teal-600 hover:text-teal-700 dark:border-slate-600 dark:text-slate-100 dark:hover:border-teal-400 dark:hover:text-teal-300"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      Cây tri thức
    </button>
  )
}

function Homework({ assignment, now }: { assignment: TheoryAssignmentInfo; now: number | null }) {
  const deadline = assignment.deadline && now !== null ? formatDeadline(assignment.deadline, now) : null
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-teal-600/30 bg-teal-50 p-4 dark:border-teal-300/25 dark:bg-teal-400/10">
      <div className="mr-auto min-w-0">
        <p className="font-semibold text-slate-900 dark:text-white">{assignment.title || assignment.homeworkTitle}</p>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Bài tập được giao
          {deadline ? (
            <span className={deadline.urgent ? 'font-semibold text-rose-700 dark:text-rose-300' : undefined}> · {deadline.text}</span>
          ) : !assignment.deadline && ' · Không hạn nộp'}
        </p>
      </div>
      <Link
        href={`/homework/prepare/${assignment.id}`}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-teal-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 dark:bg-teal-400 dark:text-teal-950 dark:hover:bg-teal-300"
      >
        Làm bài tập
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  )
}

function Turn({ lesson, label, forward = false, onOpen }: { lesson: SkillTreeItem; label: string; forward?: boolean; onOpen: (id: string) => void }) {
  const Arrow = forward ? ArrowRight : ArrowLeft
  return (
    <button
      type="button"
      onClick={() => onOpen(lesson.id)}
      className={`group flex min-h-16 items-center gap-4 rounded-2xl border border-slate-300 bg-[var(--background-card)] px-5 py-3 transition-colors hover:border-teal-600 dark:border-slate-600 dark:hover:border-teal-400 ${
        forward ? 'flex-row-reverse text-right sm:col-start-2' : 'text-left'
      }`}
    >
      <Arrow
        className={`h-5 w-5 shrink-0 text-teal-700 transition-transform dark:text-teal-300 ${forward ? 'group-hover:translate-x-1' : 'group-hover:-translate-x-1'}`}
        aria-hidden="true"
      />
      <span className={`min-w-0 ${forward ? 'ml-auto' : 'mr-auto'}`}>
        <span className="block text-sm text-slate-600 dark:text-slate-400">{label}</span>
        <span className="block font-semibold leading-snug text-slate-900 dark:text-white">{lesson.title}</span>
      </span>
    </button>
  )
}
