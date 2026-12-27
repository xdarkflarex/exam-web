'use client'

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { MathProvider } from '@/components/MathContent'
import PageLoader from '@/components/fragma/PageLoader'
import ChapterBranch, { lessonButtonId } from '@/components/theories/ChapterBranch'
import KnowledgeTree from '@/components/theories/KnowledgeTree'
import LessonReader, { type LessonContent } from '@/components/theories/LessonReader'
import { isMasteryAchieved, type MasteryStat } from '@/lib/analytics/knowledge-mastery'
import { loadTheoryMastery, type TheoryAssignmentInfo, type TheoryProgress } from '@/lib/analytics/theory-mastery-data'
import { logger } from '@/lib/logger'
import { buildMap, findPlace, startChapter } from '@/lib/theories/knowledge-map'
import { sgkLessonLabels, type SgkTreeRow } from '@/lib/theories/sgk-tree'
import type { KnowledgeBlock } from '@/types/theories'
import type { SkillTreeItem, SkillTreeLink, SkillTreePrerequisite } from '@/types/skill-tree'

interface TheoryRow {
  id: string
  title: string
  description: string | null
  /** Đã có bài giảng để đọc. `false` = khung bài trong sách. */
  published: boolean
  chapterId: string
  /** Tên chương và tên lớp trong cây SGK. */
  chapter: string
  grade: string
}
interface EdgeRow { from_theory_id: string; to_theory_id: string; relation_type: SkillTreeLink['relation'] }

/**
 * Đồng hồ của trang, đọc bằng `useSyncExternalStore`.
 *
 * Thời gian là một hệ thống BÊN NGOÀI React: gọi `Date.now()` lúc render là hàm
 * không thuần, còn `setState` thẳng trong effect thì tạo lượt render dây chuyền
 * — `react-hooks/purity` và `react-hooks/set-state-in-effect` chặn cả hai, và
 * chặn đúng.
 *
 * Snapshot được GIỮ NGUYÊN giữa các lượt render và chỉ đọc lại khi tab quay về
 * tiền cảnh. Hai lý do: `getSnapshot` bắt buộc trả cùng một giá trị trong một
 * lượt render (gọi thẳng `Date.now()` ở đó làm React render vô hạn), và một mốc
 * thời gian đứng yên khiến mọi con số trên trang cùng nói về một thời điểm.
 */
let clockSnapshot: number | null = null

function subscribeToClock(onChange: () => void) {
  // Học sinh hay để tab mở qua đêm. Không đọc lại thì "còn 1 ngày" đứng nguyên
  // trong khi hạn đã trôi qua.
  const refresh = () => {
    if (document.visibilityState !== 'visible') return
    clockSnapshot = Date.now()
    onChange()
  }
  document.addEventListener('visibilitychange', refresh)
  return () => document.removeEventListener('visibilitychange', refresh)
}

function getClockSnapshot(): number | null {
  if (clockSnapshot === null) clockSnapshot = Date.now()
  return clockSnapshot
}

/** Server không có đồng hồ của người dùng; `null` nghĩa là "chưa đo được". */
function getClockServerSnapshot(): number | null {
  return null
}

/**
 * `useSearchParams()` bắt buộc phải nằm trong ranh giới `<Suspense>` — xem chú
 * thích cùng loại ở `src/app/(auth)/login/page.tsx`. Trang này đọc query để mở
 * sẵn một chủ đề, nên `fallback` chỉ cần một khung chờ.
 */
export default function LearnPage() {
  return (
    <Suspense
      fallback={
        <PageLoader label="Đang mở phần kiến thức..." />
      }
    >
      <LearnPageContent />
    </Suspense>
  )
}

/**
 * Địa chỉ của trang: `?theory=` bài đang đọc, `?chapter=` cành đang mở, `?grade=` lớp.
 * Ghi thẳng vào History API (Next đồng bộ `useSearchParams` theo): cả cây đã nằm sẵn trong
 * trang, đổi chương mà gọi lại máy chủ thì chậm vô ích.
 */
function writeUrl(patch: Record<string, string | null>, mode: 'push' | 'replace') {
  const params = new URLSearchParams(window.location.search)
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) params.delete(key)
    else params.set(key, value)
  }
  const url = params.size ? `/learn?${params}` : '/learn'
  if (mode === 'push') window.history.pushState(null, '', url)
  else window.history.replaceState(null, '', url)
}

function LearnPageContent() {
  const supabase = useMemo(() => createClient(), [])
  const searchParams = useSearchParams()
  const [theories, setTheories] = useState<TheoryRow[]>([])
  const [edges, setEdges] = useState<EdgeRow[]>([])
  const [progress, setProgress] = useState<Map<string, TheoryProgress>>(new Map())
  const [masteryByTheory, setMasteryByTheory] = useState<Map<string, MasteryStat>>(new Map())
  const [assignmentsByTheory, setAssignmentsByTheory] = useState<Map<string, TheoryAssignmentInfo[]>>(new Map())
  const [contents, setContents] = useState<Record<string, LessonContent | 'error'>>({})
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  /** Khối của chính học sinh (10/11/12), lấy qua RPC `get_my_grade`. `null` = chưa biết. */
  const [myGradeNumber, setMyGradeNumber] = useState<number | null>(null)
  /** Mốc thời gian dùng chung để phân loại bài tập còn hạn / hết hạn. */
  const now = useSyncExternalStore(subscribeToClock, getClockSnapshot, getClockServerSnapshot)
  const selectedId = searchParams.get('theory')

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      const [treeRes, edgeRes] = await Promise.all([
        supabase.rpc('get_sgk_tree'),
        supabase.from('theory_edges').select('from_theory_id, to_theory_id, relation_type'),
      ])
      if (treeRes.error) {
        logger.supabaseError('load sgk tree', treeRes.error)
        setLoadFailed(true)
      }
      /*
        Cả KHUNG SÁCH, gồm bài chưa có bài giảng (`is_published = false`), để học sinh
        thấy mình đang ở đâu trong chương. RPC đã sắp theo lớp, chương, bài; đừng sắp
        lại theo `theories.order_index`, cột đó chỉ là thứ tự trong một mục.
      */
      const tree = (treeRes.data || []) as SgkTreeRow[]
      const labels = sgkLessonLabels(tree)
      const rows = tree.map((row): TheoryRow => ({
        id: row.theory_id,
        title: labels.get(row.theory_id) || row.title,
        description: row.description,
        published: row.is_published,
        chapterId: row.category_id,
        chapter: row.category_name,
        grade: row.topic_name,
      }))
      setTheories(rows)
      setEdges((edgeRes.data || []) as EdgeRow[])

      if (user) {
        /* Khối của học sinh phải lấy qua RPC: `profiles.grade` gần như luôn NULL,
           còn `classes.grade` thì RLS không cho phiên học sinh đọc. Xem
           `supabase/migrations/20260908_get_my_grade.sql`.

           Chưa nạp migration thì RPC báo lỗi và `myGradeNumber` ở lại `null` —
           trang vẫn chạy, chỉ là không tự mở sẵn lớp nào. */
        const { data: gradeValue } = await supabase.rpc('get_my_grade')
        if (typeof gradeValue === 'number') setMyGradeNumber(gradeValue)

        // Toàn bộ việc quy gán bằng chứng nằm trong module dùng chung, để `/learn`
        // và `/student/analytics` không còn hai thang đo khác nhau.
        const data = await loadTheoryMastery(user.id)
        setProgress(data.progressByTheory)
        setMasteryByTheory(data.masteryByTheory)
        setAssignmentsByTheory(data.assignmentsByTheory)
      }
      setLoading(false)
    }
    void load()
  }, [supabase])

  const incoming = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const edge of edges.filter(edge => edge.relation_type === 'prerequisite')) map.set(edge.to_theory_id, [...(map.get(edge.to_theory_id) || []), edge.from_theory_id])
    return map
  }, [edges])

  const theoryById = useMemo(() => new Map(theories.map(theory => [theory.id, theory])), [theories])

  /**
   * Khóa mềm: mô tả tiên quyết, KHÔNG chặn.
   *
   * `met: null` nghĩa là chưa có bằng chứng nào để kết luận (bài tiên quyết chưa
   * được giao bài tập). Chỉ `met === false` mới được tính là "chưa đạt" — giáo
   * viên chưa phủ hết cây là chuyện bình thường, không nên vì thế mà cảnh báo.
   */
  const prerequisitesOf = useCallback((id: string): SkillTreePrerequisite[] => (incoming.get(id) || [])
    .map(prerequisiteId => {
      const theory = theoryById.get(prerequisiteId)
      const stat = masteryByTheory.get(prerequisiteId)
      return {
        id: prerequisiteId,
        title: theory?.title || 'Bài trước',
        group: theory?.chapter ?? 'Khác',
        met: stat ? isMasteryAchieved(stat.status) : null,
      }
    }),
  [incoming, masteryByTheory, theoryById])

  const items = useMemo<SkillTreeItem[]>(() => {
    return theories.map((theory): SkillTreeItem => {
      const value = progress.get(theory.id)
      const stat = masteryByTheory.get(theory.id)

      // Chưa đọc được đồng hồ (`now === null`, chỉ xảy ra trước lượt effect đầu)
      // thì coi mọi bài là còn mở — thà thừa một lời mời làm bài còn hơn báo hết
      // hạn oan cho một bài vẫn nộp được.
      const assignments = assignmentsByTheory.get(theory.id) || []
      const open = assignments.filter(assignment => (
        !assignment.deadline || now === null || new Date(assignment.deadline).getTime() >= now
      ))
      const withDeadline = open
        .filter((assignment): assignment is TheoryAssignmentInfo & { deadline: string } => Boolean(assignment.deadline))
        .sort((a, b) => a.deadline.localeCompare(b.deadline))
      const nextAssignment = withDeadline[0] || open[0] || null

      return {
        id: theory.id,
        title: theory.title,
        published: theory.published,
        chapterId: theory.chapterId,
        group: theory.chapter,
        grade: theory.grade,
        answered: value?.answered || 0,
        total: value?.total || 0,
        pending: value?.pending || 0,
        openAssignments: open.length,
        nextDeadline: withDeadline[0]?.deadline || null,
        nextAssignmentId: nextAssignment?.id || null,
        mastery: stat?.status || 'no_data',
        accuracy: stat ? stat.accuracy : null,
        prerequisites: prerequisitesOf(theory.id),
      }
    })
  }, [assignmentsByTheory, masteryByTheory, now, prerequisitesOf, progress, theories])

  const map = useMemo(() => buildMap(items), [items])
  const place = useMemo(() => findPlace(map, selectedId), [map, selectedId])

  /*
    Lớp và chương đang xem: bài đang đọc quyết định trước, rồi tới địa chỉ trang, cuối cùng là
    lớp của chính học sinh và chương nên mở sẵn. Khối khớp theo con số trong tên lớp chứ không
    ghép chuỗi `Toán ${n}`: đổi tên lớp trong `topics` thì vẫn chạy.
  */
  const gradeParam = searchParams.get('grade')
  const chapterParam = searchParams.get('chapter')
  const grade =
    place?.grade
    ?? map.find((item) => item.name === gradeParam)
    ?? map.find((item) => item.number === String(myGradeNumber))
    ?? map.at(-1)
    ?? null
  const chapter =
    place?.chapter
    ?? grade?.chapters.find((item) => item.id === chapterParam)
    ?? (grade && startChapter(grade))
    ?? null

  // ── Nội dung bài: tải cả chương một lượt, để bấm sang bài sau là có ngay ──
  const readingChapter = place?.chapter
  useEffect(() => {
    const ids = readingChapter?.lessons.filter((lesson) => lesson.published && !(lesson.id in contents)).map((lesson) => lesson.id)
    if (!ids?.length) return
    let active = true
    void (async () => {
      const [theoryRes, blockRes] = await Promise.all([
        supabase.from('theories').select('id, content_md').in('id', ids),
        supabase.from('knowledge_blocks').select('*').in('theory_id', ids).order('order_index'),
      ])
      if (!active) return
      const error = theoryRes.error || blockRes.error
      if (error) logger.supabaseError('load lesson content', error)
      const blocks = (blockRes.data || []) as KnowledgeBlock[]
      const markdown = new Map(((theoryRes.data || []) as Array<{ id: string; content_md: string | null }>).map((row) => [row.id, row.content_md]))
      setContents((current) => ({
        ...current,
        ...Object.fromEntries(ids.map((id): [string, LessonContent | 'error'] => [
          id,
          error ? 'error' : { blocks: blocks.filter((block) => block.theory_id === id), contentMd: markdown.get(id) ?? null },
        ])),
      }))
    })()
    return () => {
      active = false
    }
  }, [contents, readingChapter, supabase])

  const retryContent = () => setContents((current) => (
    Object.fromEntries(Object.entries(current).filter(([, value]) => value !== 'error'))
  ))

  // ── Đi lại giữa cây và bài ──
  const treeScroll = useRef(0)
  const lastRead = useRef<string | null>(null)
  const readingId = place?.lesson.id ?? null

  // `useLayoutEffect`: cuộn trước khi vẽ, nếu không trang mới nháy một khung ở chỗ cuộn cũ.
  useLayoutEffect(() => {
    if (readingId) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    } else if (lastRead.current) {
      window.scrollTo({ top: treeScroll.current, behavior: 'instant' })
      document.getElementById(lessonButtonId(lastRead.current))?.focus({ preventScroll: true })
    }
    lastRead.current = readingId
  }, [readingId])

  const openLesson = (id: string) => {
    const target = findPlace(map, id)
    if (!target) return
    if (!readingId) treeScroll.current = window.scrollY
    writeUrl({ theory: id, grade: target.grade.name, chapter: target.chapter.id }, 'push')
  }

  const closeLesson = () => writeUrl({ theory: null, grade: grade?.name ?? null, chapter: chapter?.id ?? null }, 'push')

  const showChapter = (id: string, gradeName = grade?.name ?? null) => {
    writeUrl({ grade: gradeName, chapter: id }, 'replace')
    // Cành phóng to nằm dưới cây; màn thấp thì phải đưa nó vào tầm nhìn, không thì bấm như không.
    requestAnimationFrame(() => document.getElementById('chapter-branch')?.scrollIntoView({ block: 'nearest' }))
  }

  return (
    <MathProvider>
      {loading ? (
        <PageLoader label="Đang mở cây tri thức..." className="min-h-[70vh]" />
      ) : loadFailed || !grade || !chapter ? (
        <p role="alert" className="bento-tile p-8 text-center text-slate-700 dark:text-slate-200">
          {loadFailed ? 'Không tải được cây tri thức. Em tải lại trang giúp nhé.' : 'Cây tri thức chưa có bài nào.'}
        </p>
      ) : place ? (
        <LessonReader
          place={place}
          description={theoryById.get(place.lesson.id)?.description ?? null}
          stat={masteryByTheory.get(place.lesson.id)}
          assignments={assignmentsByTheory.get(place.lesson.id) ?? []}
          now={now}
          content={contents[place.lesson.id]}
          onRetry={retryContent}
          onOpen={openLesson}
          onClose={closeLesson}
        />
      ) : (
        <div className="space-y-5">
          <KnowledgeTree
            grades={map}
            grade={grade}
            chapterId={chapter.id}
            onGrade={(name) => writeUrl({ grade: name, chapter: null }, 'replace')}
            onChapter={showChapter}
            onPick={(target) => (
              target.lesson.published ? openLesson(target.lesson.id) : showChapter(target.chapter.id, target.grade.name)
            )}
          />
          <ChapterBranch grade={grade} chapter={chapter} now={now} onChapter={showChapter} onOpen={openLesson} />
        </div>
      )}
    </MathProvider>
  )
}
