'use client'

/**
 * KHUNG CÂY TRI THỨC — tra lý thuyết ngay trên trang đang làm bài tập, như rút máy tính
 * Casio ra dùng. Bấm nút là mở, đọc xong cất đi, bài làm vẫn nguyên chỗ cũ.
 *
 * - Máy tính: cửa sổ nổi, kéo thanh trên để dời, kéo góc dưới bên phải để đổi cỡ.
 * - Điện thoại: khung kéo lên từ đáy, chừa phần trên để vẫn thấy đề.
 *
 * CHỈ gắn ở bài tập về nhà và tự luyện. Không gắn ở thi thử, và `HomeworkRunner` bỏ khung ở
 * phần kiểm tra cuối bài: hai chỗ đó tính điểm.
 *
 * Phỏng theo "Folder Tree" và "Harbor Sheet" của Fragma UI (MIT, xem `../fragma/LICENSE.txt`).
 */

import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowLeft, BookOpen, ChevronRight, ListTree, Maximize2, Minimize2, Search, X } from 'lucide-react'
import MathContent from '@/components/MathContent'
import { AxisLoader } from '@/components/fragma/PageLoader'
import SlidingTabs from '@/components/fragma/SlidingTabs'
import TheoryStages from '@/components/theories/TheoryStages'
import { createClient } from '@/lib/supabase/client'
import {
  buildLookupTree,
  findLesson,
  gradeOfNumber,
  searchLessons,
  type LookupGrade,
  type LookupLesson,
} from '@/lib/theories/knowledge-lookup'
import type { SgkTreeRow } from '@/lib/theories/sgk-tree'
import type { KnowledgeBlock } from '@/types/theories'
import '@/components/fragma/fragma.css'

const POSITION_KEY = 'mm-knowledge-panel-v1'
/** Từ đây trở lên là cửa sổ nổi; khớp mốc trong `.fg-sheet` của `fragma.css`. */
const WINDOWED = '(min-width: 1024px)'

interface LessonContent {
  blocks: KnowledgeBlock[]
  contentMd: string | null
}

interface KnowledgePanelProps {
  open: boolean
  onClose: () => void
  /** Câu đang làm: khung chỉ ra bài của câu này. */
  questionId?: string | null
  /** Bài mở sẵn, dùng ở trang tự luyện. */
  theoryId?: string
}

/** Ghi thẳng vào style, không qua state: kéo khung mà render lại thì cả bài đang đọc bị dựng lại. */
function placePanel(panel: HTMLElement, left: number, top: number) {
  const x = Math.min(Math.max(8, left), Math.max(8, window.innerWidth - panel.offsetWidth - 8))
  // Luôn chừa thanh trên trong màn hình, nếu không sẽ không kéo về được.
  const y = Math.min(Math.max(8, top), Math.max(8, window.innerHeight - 64))
  panel.style.left = `${x}px`
  panel.style.top = `${y}px`
  panel.style.right = 'auto'
}

export function KnowledgeToggle({
  open,
  onToggle,
  compact = false,
}: {
  open: boolean
  onToggle: () => void
  compact?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={open ? 'Cất cây tri thức' : 'Mở cây tri thức'}
      title={open ? 'Cất cây tri thức' : 'Tra lý thuyết ngay tại đây'}
      className={`touch-target inline-flex flex-shrink-0 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors ${
        open
          ? 'bg-teal-600 text-white'
          : 'bg-slate-300 text-slate-700 hover:bg-slate-400/60 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600'
      } ${compact ? 'h-9 w-9' : 'px-3 py-1.5'}`}
    >
      <ListTree className="h-4 w-4" aria-hidden="true" />
      {!compact && <span>Cây tri thức</span>}
    </button>
  )
}

/** Chưa mở lần nào thì chưa tải gì. Mở rồi thì chỉ ẩn, để mở lại vẫn đúng chỗ đang đọc. */
export default function KnowledgePanel(props: KnowledgePanelProps) {
  const [opened, setOpened] = useState(props.open)
  if (props.open && !opened) setOpened(true)
  return opened ? <PanelWindow {...props} /> : null
}

/* `MathContent` dựng lại công thức mỗi lần render, nên bài đang đọc phải đứng ngoài các lần
   render của khung (gõ tìm kiếm, học sinh bấm đáp án ở trang phía sau). */
const LessonBody = memo(function LessonBody({ content }: { content: LessonContent }) {
  if (content.blocks.length) return <TheoryStages blocks={content.blocks} />
  if (content.contentMd) {
    return (
      <div className="min-w-0 overflow-x-auto">
        <MathContent content={content.contentMd} format="markdown" className="max-w-full" />
      </div>
    )
  }
  return <p className="text-sm text-slate-600 dark:text-slate-300">Bài này chưa có bài giảng.</p>
})

function PanelWindow({ open, onClose, questionId = null, theoryId }: KnowledgePanelProps) {
  const supabase = useMemo(() => createClient(), [])
  const panelRef = useRef<HTMLElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ dx: number; dy: number; id: number } | null>(null)

  const [tree, setTree] = useState<LookupGrade[] | null>(null)
  const [treeFailed, setTreeFailed] = useState(false)
  const [reload, setReload] = useState(0)
  const [myGrade, setMyGrade] = useState<number | null>(null)
  const [lessonByQuestion, setLessonByQuestion] = useState<Record<string, string | null>>({})
  const [contents, setContents] = useState<Record<string, LessonContent | 'error'>>({})

  const [lessonId, setLessonId] = useState<string | null>(theoryId ?? null)
  const [query, setQuery] = useState('')
  const [chosenGrade, setChosenGrade] = useState<string | null>(null)
  /** `undefined`: chưa bấm chương nào, mở sẵn chương của câu đang làm. */
  const [chosenChapter, setChosenChapter] = useState<string | null | undefined>(undefined)
  const [tall, setTall] = useState(false)

  // ── Dữ liệu ──
  useEffect(() => {
    let active = true
    void (async () => {
      const [treeRes, gradeRes] = await Promise.all([supabase.rpc('get_sgk_tree'), supabase.rpc('get_my_grade')])
      if (!active) return
      if (treeRes.error) {
        console.error('[knowledge-panel] get_sgk_tree:', treeRes.error.message)
        setTreeFailed(true)
        return
      }
      setTree(buildLookupTree((treeRes.data || []) as SgkTreeRow[]))
      if (typeof gradeRes.data === 'number') setMyGrade(gradeRes.data)
    })()
    return () => {
      active = false
    }
  }, [reload, supabase])

  useEffect(() => {
    if (!open || !questionId || questionId in lessonByQuestion) return
    let active = true
    void (async () => {
      const { data } = await supabase
        .from('question_knowledge_links')
        .select('theory_id')
        .eq('question_id', questionId)
        .eq('link_type', 'primary')
        .limit(1)
      if (active) setLessonByQuestion((current) => ({ ...current, [questionId]: data?.[0]?.theory_id ?? null }))
    })()
    return () => {
      active = false
    }
  }, [lessonByQuestion, open, questionId, supabase])

  useEffect(() => {
    if (!lessonId || contents[lessonId]) return
    let active = true
    void (async () => {
      const [theory, blocks] = await Promise.all([
        supabase.from('theories').select('content_md').eq('id', lessonId).maybeSingle(),
        supabase.from('knowledge_blocks').select('*').eq('theory_id', lessonId).order('order_index'),
      ])
      if (!active) return
      const next: LessonContent | 'error' =
        theory.error || blocks.error
          ? 'error'
          : { blocks: (blocks.data || []) as KnowledgeBlock[], contentMd: theory.data?.content_md ?? null }
      setContents((current) => ({ ...current, [lessonId]: next }))
    })()
    return () => {
      active = false
    }
  }, [contents, lessonId, supabase])

  // ── Cửa sổ ──
  useEffect(() => {
    if (!open) return
    const panel = panelRef.current
    if (!panel) return
    const opener = document.activeElement
    const windowed = window.matchMedia(WINDOWED)
    const settle = () => {
      if (!windowed.matches) {
        panel.removeAttribute('style')
        return
      }
      try {
        const saved = JSON.parse(localStorage.getItem(POSITION_KEY) || 'null') as { x?: unknown; y?: unknown } | null
        if (typeof saved?.x === 'number' && typeof saved.y === 'number') placePanel(panel, saved.x, saved.y)
      } catch {
        /* vị trí lưu hỏng: dùng chỗ mặc định */
      }
    }
    settle()
    panel.focus({ preventScroll: true })
    window.addEventListener('resize', settle)
    return () => {
      window.removeEventListener('resize', settle)
      // Khung vừa ẩn: trình duyệt có thể đã trả tiêu điểm về `body`.
      const focused = document.activeElement
      if ((focused === document.body || panel.contains(focused)) && opener instanceof HTMLElement) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [open])

  const onDragStart = (event: PointerEvent<HTMLElement>) => {
    const panel = panelRef.current
    if (!panel || (event.target as HTMLElement).closest('button') || !window.matchMedia(WINDOWED).matches) return
    const box = panel.getBoundingClientRect()
    drag.current = { dx: event.clientX - box.left, dy: event.clientY - box.top, id: event.pointerId }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onDragMove = (event: PointerEvent<HTMLElement>) => {
    const panel = panelRef.current
    if (panel && drag.current?.id === event.pointerId) {
      placePanel(panel, event.clientX - drag.current.dx, event.clientY - drag.current.dy)
    }
  }
  const onDragEnd = (event: PointerEvent<HTMLElement>) => {
    if (drag.current?.id !== event.pointerId) return
    drag.current = null
    const box = panelRef.current?.getBoundingClientRect()
    if (!box) return
    try {
      localStorage.setItem(POSITION_KEY, JSON.stringify({ x: box.left, y: box.top }))
    } catch {
      /* không lưu được vị trí cũng không sao */
    }
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    onClose()
  }

  // ── Đang xem gì ──
  const focus = findLesson(tree ?? [], theoryId ?? (questionId ? lessonByQuestion[questionId] : null))
  const grade =
    tree?.find((item) => item.id === chosenGrade) ?? focus?.grade ?? gradeOfNumber(tree ?? [], myGrade) ?? tree?.at(-1) ?? null
  const openChapter = chosenChapter === undefined ? (focus?.chapter.id ?? null) : chosenChapter
  const gradeOptions = useMemo(() => (tree ?? []).map((item) => ({ value: item.id, label: item.name })), [tree])
  const hits = query.trim() ? searchLessons(tree ?? [], query) : null
  const lesson = findLesson(tree ?? [], lessonId)
  const content = lessonId ? contents[lessonId] : undefined

  const openLesson = (id: string) => {
    setLessonId(id)
    bodyRef.current?.scrollTo({ top: 0 })
  }

  return (
    <section
      ref={panelRef}
      hidden={!open}
      role="dialog"
      aria-label="Cây tri thức"
      tabIndex={-1}
      data-tall={tall || undefined}
      onKeyDown={onKeyDown}
      className="fg-sheet border border-slate-300 bg-[var(--background-card)] text-slate-800 shadow-2xl outline-none dark:border-slate-600 dark:text-slate-100"
    >
      <header
        onPointerDown={onDragStart}
        onPointerMove={onDragMove}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
        className="flex shrink-0 select-none items-center gap-1 border-b border-slate-200 py-1 pl-3 pr-1 dark:border-slate-700 lg:cursor-grab lg:active:cursor-grabbing"
      >
        {lessonId ? (
          <button type="button" onClick={() => setLessonId(null)} className="touch-target -ml-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-teal-700 hover:bg-slate-100 dark:text-teal-300 dark:hover:bg-slate-700">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Cây tri thức
          </button>
        ) : (
          <p className="flex items-center gap-2 text-sm font-semibold">
            <ListTree className="h-4 w-4 text-teal-600 dark:text-teal-300" aria-hidden="true" />
            Cây tri thức
          </p>
        )}
        <span className="ml-auto flex">
          <button type="button" onClick={() => setTall((value) => !value)} aria-label={tall ? 'Thu khung lại' : 'Kéo khung cao lên'} className="touch-target grid min-h-9 min-w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700 lg:hidden">
            {tall ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
          </button>
          <button type="button" onClick={onClose} aria-label="Cất cây tri thức" className="touch-target grid min-h-9 min-w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </span>
      </header>

      {/* Cây chỉ ẩn khi đang đọc bài, để quay lại đúng chỗ đang cuộn. */}
      <div hidden={lessonId !== null} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
        {treeFailed ? (
          <Retry onRetry={() => { setTreeFailed(false); setReload((value) => value + 1) }}>Chưa tải được cây tri thức.</Retry>
        ) : !tree ? (
          <Waiting label="Đang mở cây tri thức..." />
        ) : (
          <>
            <label className="relative block">
              <span className="sr-only">Tìm bài học</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Tìm bài, ví dụ: tich phan"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-base text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 lg:text-sm"
              />
            </label>

            {hits ? (
              hits.length ? (
                <ul className="mt-3 space-y-1">
                  {hits.map((hit) => (
                    <li key={hit.lesson.id}>
                      <button type="button" onClick={() => openLesson(hit.lesson.id)} className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700">
                        <span className="block text-sm font-medium">{hit.lesson.title}</span>
                        <span className="block text-xs text-slate-600 dark:text-slate-400">{hit.grade.name} · {hit.chapter.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-300">Không có bài nào khớp.</p>
              )
            ) : (
              <>
                {focus && (
                  <button
                    type="button"
                    onClick={() => openLesson(focus.lesson.id)}
                    className="mt-3 flex w-full items-center gap-3 rounded-xl border border-teal-600/40 bg-teal-50 p-3 text-left hover:border-teal-600 dark:border-teal-300/30 dark:bg-teal-400/10 dark:hover:border-teal-300"
                  >
                    <BookOpen className="h-5 w-5 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-teal-700 dark:text-teal-300">{theoryId ? 'Bài đang luyện' : 'Bài của câu này'}</span>
                      <span className="block text-sm font-medium">{focus.lesson.title}</span>
                    </span>
                  </button>
                )}
                {grade && (
                  <>
                    <SlidingTabs
                      label="Chọn lớp"
                      options={gradeOptions}
                      value={grade.id}
                      onChange={(value) => { setChosenGrade(value); setChosenChapter(null) }}
                      className="mt-3"
                    />
                    <ul className="mt-2">
                      {grade.chapters.map((chapter) => {
                        const expanded = chapter.id === openChapter
                        return (
                          <li key={chapter.id}>
                            <button
                              type="button"
                              aria-expanded={expanded}
                              onClick={() => setChosenChapter(expanded ? null : chapter.id)}
                              className="fg-branch flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
                            >
                              <ChevronRight className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                              <span className="min-w-0 flex-1">{chapter.name}</span>
                              <span className="text-xs font-normal tabular-nums text-slate-600 dark:text-slate-400">{chapter.lessons.length} bài</span>
                            </button>
                            {expanded && (
                              <ul className="fg-leaves">
                                {chapter.lessons.map((item) => (
                                  <Leaf key={item.id} lesson={item} current={item.id === focus?.lesson.id} onOpen={openLesson} />
                                ))}
                              </ul>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>

      <div ref={bodyRef} hidden={lessonId === null} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        {lesson && (
          <>
            <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">{lesson.grade.name} · {lesson.chapter.name}</p>
            <h2 className="mb-4 mt-1 font-baloo text-xl font-bold leading-snug">{lesson.lesson.title}</h2>
          </>
        )}
        {content === 'error' ? (
          <Retry onRetry={() => setContents((current) => {
            const next = { ...current }
            if (lessonId) delete next[lessonId]
            return next
          })}>
            Chưa tải được bài này.
          </Retry>
        ) : content ? (
          <LessonBody content={content} />
        ) : (
          <Waiting label="Đang tải nội dung bài..." />
        )}
      </div>
    </section>
  )
}

function Leaf({ lesson, current, onOpen }: { lesson: LookupLesson; current: boolean; onOpen: (id: string) => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(lesson.id)}
        aria-current={current || undefined}
        className={`flex min-h-10 w-full items-center rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-700 ${
          current ? 'font-semibold text-teal-700 dark:text-teal-300' : 'text-slate-700 dark:text-slate-200'
        }`}
      >
        {lesson.title}
      </button>
    </li>
  )
}

function Waiting({ label }: { label: string }) {
  return (
    <div role="status" className="fg-wait flex flex-col items-center gap-4 py-12 text-sm text-slate-600 dark:text-slate-300">
      <AxisLoader />
      {label}
    </div>
  )
}

function Retry({ children, onRetry }: { children: string; onRetry: () => void }) {
  return (
    <div role="alert" className="py-10 text-center text-sm text-slate-700 dark:text-slate-200">
      <p>{children} Kiểm tra mạng rồi thử lại.</p>
      <button type="button" onClick={onRetry} className="mt-3 min-h-11 rounded-lg bg-teal-600 px-4 font-semibold text-white hover:bg-teal-700">Thử lại</button>
    </div>
  )
}
