/**
 * CÂY TRI THỨC của `/learn`: gom bài thành lớp và chương, chọn chương mở sẵn, tìm bài, bài
 * trước và bài sau, hạn nộp. Module thuần, không import React hay Supabase, để test được.
 */

import { foldVietnamese } from './knowledge-lookup.ts'
import type { SkillTreeItem } from '@/types/skill-tree'

export interface MapChapter {
  id: string
  /** Tên đầy đủ, ví dụ "Chương IV. Vectơ". */
  name: string
  /** Chữ trong vòng tròn đầu nhánh: "IV", "PL", "CĐ". */
  badge: string
  /** Phần đứng trước tên: "Chương IV". Rỗng khi tên không theo khuôn. */
  label: string
  /** Tên đã bỏ phần đứng trước: "Vectơ". */
  title: string
  lessons: SkillTreeItem[]
  /** Số bài ổn định hoặc thành thạo. */
  solid: number
  /** Số bài cần củng cố hoặc đang tiến bộ. */
  weak: number
  /** Số bài tập còn hạn. */
  open: number
}

export interface MapGrade {
  name: string
  /** Con số trong tên lớp ("12"); tên không có số thì là cả tên. */
  number: string
  chapters: MapChapter[]
}

export function splitChapterName(name: string): Pick<MapChapter, 'badge' | 'label' | 'title'> {
  const chapter = name.match(/^Chương\s+([IVXLC]+|\d+)\s*[.:]\s*(.+)$/)
  if (chapter) return { badge: chapter[1], label: `Chương ${chapter[1]}`, title: chapter[2] }
  const appendix = name.match(/^Phụ lục\s*[.:]\s*(.+)$/)
  if (appendix) return { badge: 'PL', label: 'Phụ lục', title: appendix[1] }
  if (/^Chuyên đề/.test(name)) return { badge: 'CĐ', label: '', title: name }
  return { badge: '•', label: '', title: name }
}

export interface LessonName {
  /** "Bài 3"; `null` khi bài không đánh số. */
  label: string | null
  number: string | null
  name: string
  /** Bài tập cuối chương và bài tập tự luận: ga cuối của nhánh, vẽ khác bài học. */
  review: boolean
}

export function splitLessonTitle(title: string): LessonName {
  const numbered = title.match(/^(Bài|Chuyên đề)\s+(\d+)\s*[.:]\s*(.+)$/)
  if (numbered) {
    return { label: `${numbered[1]} ${numbered[2]}`, number: numbered[2], name: numbered[3], review: false }
  }
  return { label: null, number: null, name: title, review: /^Bài tập/i.test(title) }
}

/** Giữ nguyên thứ tự của `items` (RPC đã sắp lớp, chương, bài). */
export function buildMap(items: readonly SkillTreeItem[]): MapGrade[] {
  const grades = new Map<string, Map<string, MapChapter>>()
  for (const item of items) {
    const gradeName = item.grade ?? 'Khác'
    const chapters = grades.get(gradeName) ?? new Map<string, MapChapter>()
    grades.set(gradeName, chapters)
    const chapter = chapters.get(item.chapterId) ?? {
      id: item.chapterId,
      name: item.group,
      ...splitChapterName(item.group),
      lessons: [],
      solid: 0,
      weak: 0,
      open: 0,
    }
    chapters.set(item.chapterId, chapter)
    chapter.lessons.push(item)
    if (item.mastery === 'stable' || item.mastery === 'mastered') chapter.solid += 1
    if (item.mastery === 'needs_work' || item.mastery === 'building') chapter.weak += 1
    chapter.open += item.openAssignments
  }
  return [...grades].map(([name, chapters]) => ({
    name,
    number: name.match(/\d+/)?.[0] ?? name,
    chapters: [...chapters.values()],
  }))
}

/**
 * Chương mở sẵn khi học sinh chưa chọn: chương có bài tập gần hạn nhất, rồi chương có bài
 * cần củng cố, rồi chương xa nhất đã có câu được chấm, cuối cùng là chương đầu.
 */
export function startChapter(grade: MapGrade): MapChapter | null {
  let due: { chapter: MapChapter; at: string } | null = null
  for (const chapter of grade.chapters) {
    for (const lesson of chapter.lessons) {
      if (lesson.nextDeadline && (!due || lesson.nextDeadline < due.at)) due = { chapter, at: lesson.nextDeadline }
    }
  }
  return (
    due?.chapter ??
    grade.chapters.find((chapter) => chapter.open > 0) ??
    grade.chapters.find((chapter) => chapter.lessons.some((lesson) => lesson.mastery === 'needs_work')) ??
    grade.chapters.findLast((chapter) => chapter.lessons.some((lesson) => lesson.mastery !== 'no_data')) ??
    grade.chapters[0] ??
    null
  )
}

export interface LessonPlace {
  grade: MapGrade
  chapter: MapChapter
  lesson: SkillTreeItem
}

export function findPlace(grades: readonly MapGrade[], lessonId: string | null): LessonPlace | null {
  if (!lessonId) return null
  for (const grade of grades) {
    for (const chapter of grade.chapters) {
      const lesson = chapter.lessons.find((item) => item.id === lessonId)
      if (lesson) return { grade, chapter, lesson }
    }
  }
  return null
}

/** Bài liền trước và liền sau trong cùng lớp, đi xuyên qua chương, bỏ bài chưa có bài giảng. */
export function lessonNeighbours(
  grade: MapGrade,
  lessonId: string,
): { previous: SkillTreeItem | null; next: SkillTreeItem | null } {
  const lessons = grade.chapters.flatMap((chapter) => chapter.lessons)
  const index = lessons.findIndex((lesson) => lesson.id === lessonId)
  if (index < 0) return { previous: null, next: null }
  return {
    previous: lessons.slice(0, index).findLast((lesson) => lesson.published) ?? null,
    next: lessons.slice(index + 1).find((lesson) => lesson.published) ?? null,
  }
}

/** Tìm không dấu trong cả ba lớp: mọi từ gõ vào phải có trong tên bài hoặc tên chương. */
export function searchMap(grades: readonly MapGrade[], query: string): LessonPlace[] {
  const words = foldVietnamese(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const byTitle: LessonPlace[] = []
  const byChapter: LessonPlace[] = []
  for (const grade of grades) {
    for (const chapter of grade.chapters) {
      const chapterName = foldVietnamese(chapter.name)
      for (const lesson of chapter.lessons) {
        const title = foldVietnamese(lesson.title)
        if (words.every((word) => title.includes(word))) byTitle.push({ grade, chapter, lesson })
        else if (words.every((word) => `${title} ${chapterName}`.includes(word))) byChapter.push({ grade, chapter, lesson })
      }
    }
  }
  return [...byTitle, ...byChapter]
}

const DAY_MS = 86_400_000

function startOfDay(value: Date): number {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
}

/**
 * Đếm theo NGÀY LỊCH, không theo số mili-giây chia 24 giờ: hạn 23h hôm nay mà chia cho một
 * ngày rồi làm tròn lên sẽ thành "hạn ngày mai".
 *
 * `now` được truyền vào để dùng đúng mốc mà `/learn` đã dùng khi đếm bài tập còn hạn.
 */
export function formatDeadline(iso: string, now: number): { text: string; urgent: boolean } | null {
  const target = new Date(iso)
  if (Number.isNaN(target.getTime())) return null

  // Tự ghép: `toLocaleDateString('vi-VN')` ra "31/12" hay "31-12" tuỳ bản ICU của máy.
  const date = [target.getDate(), target.getMonth() + 1].map((part) => String(part).padStart(2, '0')).join('/')
  const days = Math.round((startOfDay(target) - startOfDay(new Date(now))) / DAY_MS)

  if (days < 0) return { text: `Quá hạn ${date}`, urgent: true }
  if (days === 0) return { text: `Hạn hôm nay, ${date}`, urgent: true }
  if (days === 1) return { text: `Hạn ngày mai, ${date}`, urgent: true }
  return { text: `Còn ${days} ngày, hạn ${date}`, urgent: days <= 3 }
}
