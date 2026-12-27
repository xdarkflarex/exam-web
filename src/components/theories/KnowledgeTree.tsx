'use client'

/**
 * Cây tri thức của một lớp, vẽ bằng phấn trên bảng: gốc là lớp, mỗi cành một chương, mỗi lá
 * một bài. Chọn chương thì ánh sáng chạy từ gốc, dọc thân, ra tới đầu cành đó.
 *
 * Tên chương là danh sách nút thật, theo thứ tự trong sách; hình cây chỉ để nhìn
 * (`aria-hidden`), nên nút nào cũng tự nói đủ bằng chữ. Dưới 1024px thân cây nằm bên trái và
 * chương xếp dọc, vì cành hai bên không đủ chỗ cho tên chương trên màn 375px.
 *
 * Phỏng theo "Metro Ribbon" và "Metro Shell" của Fragma UI (MIT, xem LICENSE.txt trong
 * `components/fragma`).
 */

import { useMemo, type CSSProperties } from 'react'
import SlidingTabs from '@/components/fragma/SlidingTabs'
import LessonSearch from '@/components/theories/LessonSearch'
import { MASTERY_FACE } from '@/components/theories/mastery-face'
import { getMasteryStatusLabel, type MasteryStatus } from '@/lib/analytics/knowledge-mastery'
import type { LessonPlace, MapChapter, MapGrade } from '@/lib/theories/knowledge-map'
import { growTree, TREE_ROW, TREE_WIDTH } from '@/lib/theories/tree-shape'
import '@/components/fragma/fragma.css'

const LEAF = 'M0 0C6-10 16-10 23 0C16 10 6 10 0 0Z'
const LEGEND: MasteryStatus[] = ['mastered', 'stable', 'building', 'needs_work', 'collecting']

interface Props {
  grades: MapGrade[]
  grade: MapGrade
  chapterId: string | null
  onGrade: (name: string) => void
  onChapter: (id: string) => void
  onPick: (place: LessonPlace) => void
}

/** Chỉ nói con số khác 0: "0 bài vững" đọc như một lời chê. */
function chapterNotes(chapter: MapChapter): string[] {
  return [
    chapter.open > 0 && `${chapter.open} bài tập còn hạn`,
    chapter.weak > 0 && `${chapter.weak} cần củng cố`,
    chapter.solid > 0 && `${chapter.solid} vững`,
  ].filter((note): note is string => Boolean(note))
}

export default function KnowledgeTree({ grades, grade, chapterId, onGrade, onChapter, onPick }: Props) {
  const shape = useMemo(() => growTree(grade.chapters.map((chapter) => chapter.lessons.length)), [grade])
  const tabs = useMemo(() => grades.map((item) => ({ value: item.name, label: item.name })), [grades])
  const current = grade.chapters.findIndex((chapter) => chapter.id === chapterId)

  const lessons = grade.chapters.flatMap((chapter) => chapter.lessons)
  const legend = LEGEND.map((status) => ({
    status,
    count: lessons.filter((lesson) => lesson.mastery === status).length,
  })).filter((entry) => entry.count > 0)

  return (
    <section aria-labelledby="tree-title" className="board ruler-edge relative z-10 rounded-3xl p-4 pt-8 sm:p-7 sm:pt-9">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end">
        <div className="lg:mr-auto">
          <p className="kicker">Cây tri thức</p>
          <h1 id="tree-title" className="font-baloo text-4xl font-bold leading-tight sm:text-5xl">{grade.name}</h1>
        </div>
        {grades.length > 1 && <SlidingTabs label="Chọn lớp" options={tabs} value={grade.name} onChange={onGrade} />}
        <LessonSearch grades={grades} onPick={onPick} />
      </header>

      <div
        key={grade.name}
        className="fg-tree mt-6 lg:-mt-1"
        style={{ '--fg-tree-h': `${shape.height}px`, '--fg-tree-w': `${TREE_WIDTH}px` } as CSSProperties}
      >
        <svg
          viewBox={`0 0 ${TREE_WIDTH} ${shape.height}`}
          width={TREE_WIDTH}
          height={shape.height}
          aria-hidden="true"
          className="fg-tree-art"
        >
          {shape.roots.map((root) => <path key={root} d={root} className="fg-tree-root" />)}
          <path d={shape.trunk} className="fg-tree-trunk" />
          {shape.branches.map((branch, index) => (
            <g
              key={grade.chapters[index].id}
              data-on={index === current || undefined}
              className="fg-tree-branch"
              style={{ '--fg-i': index } as CSSProperties}
              onClick={() => onChapter(grade.chapters[index].id)}
            >
              <path d={branch.path} pathLength={100} className="fg-tree-wood" />
              <path d={branch.path} pathLength={100} className="fg-tree-lit" />
              {/* Vùng bấm rộng hơn nét vẽ. */}
              <path d={branch.path} className="fg-tree-hit" />
              {branch.leaves.map((leaf, i) => {
                const lesson = grade.chapters[index].lessons[i]
                const chalk = MASTERY_FACE[lesson.mastery].chalk
                return (
                  <g key={lesson.id} transform={`translate(${leaf.x} ${leaf.y}) rotate(${leaf.angle})`}>
                    <path
                      d={LEAF}
                      className="fg-tree-leaf"
                      data-bare={lesson.published ? undefined : ''}
                      style={{ '--fg-j': i, ...(chalk && { fill: chalk, stroke: chalk }) } as CSSProperties}
                    />
                  </g>
                )
              })}
            </g>
          ))}
          {/* Vẽ sau các cành, nếu không gốc cành đè đứt đường sáng. */}
          <path
            d={shape.spine}
            pathLength={100}
            className="fg-tree-lit"
            style={{ strokeDashoffset: current < 0 ? 105 : 100 - shape.branches[current].reach }}
          />
        </svg>

        <ol
          className="fg-tree-list"
          style={{ '--fg-rows': shape.rows, '--fg-row': `${TREE_ROW}px` } as CSSProperties}
          aria-label={`Các chương ${grade.name}`}
        >
          {grade.chapters.map((chapter, index) => {
            const on = index === current
            const notes = chapterNotes(chapter)
            return (
              <li
                key={chapter.id}
                className="fg-tree-node"
                data-side={shape.branches[index].side}
                data-on={on || undefined}
                data-passed={index < current || undefined}
                style={{ '--fg-at': shape.branches[index].row, '--fg-i': index } as CSSProperties}
              >
                <button type="button" aria-pressed={on} onClick={() => onChapter(chapter.id)} className="fg-tree-button">
                  <span className="fg-tree-badge font-baloo" aria-hidden="true">{chapter.badge}</span>
                  <span className="min-w-0">
                    <span className="chalk-dim block text-xs tabular-nums">
                      {chapter.label ? `${chapter.label} · ` : ''}{chapter.lessons.length} bài
                    </span>
                    <span className="fg-tree-name block text-balance text-[0.9375rem] font-semibold leading-snug">{chapter.title}</span>
                    {notes.length > 0 && <span className="chalk-yellow block text-balance text-xs tabular-nums">{notes.join(' · ')}</span>}
                    <span className="fg-tree-sprig" aria-hidden="true">
                      {chapter.lessons.map((lesson) => {
                        const chalk = MASTERY_FACE[lesson.mastery].chalk
                        return (
                          <svg key={lesson.id} viewBox="-1 -9 25 18" width="18" height="13">
                            <path
                              d={LEAF}
                              className="fg-tree-leaf"
                              data-bare={lesson.published ? undefined : ''}
                              style={chalk ? { fill: chalk, stroke: chalk } : undefined}
                            />
                          </svg>
                        )
                      })}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>

      <footer className="chalk-dim mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/15 pt-4 text-xs lg:mt-0">
        {legend.map(({ status, count }) => {
          const { Icon, chalk } = MASTERY_FACE[status]
          return (
            <span key={status} className="inline-flex items-center gap-1.5 tabular-nums" style={{ color: chalk ?? undefined }}>
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {count} bài {getMasteryStatusLabel(status).toLocaleLowerCase('vi')}
            </span>
          )
        })}
        <span>
          {legend.length > 0
            ? 'Màu lá tính theo số câu trả lời đúng. Lá rỗng là bài chưa có câu nào được chấm.'
            : 'Mỗi lá là một bài. Em làm bài tập được giao thì lá của bài đó đổi màu theo số câu đúng.'}
        </span>
      </footer>
    </section>
  )
}
