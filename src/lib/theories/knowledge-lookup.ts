/**
 * Cây tri thức thu gọn cho khung tra cứu lúc làm bài tập (`KnowledgePanel`).
 *
 * Chỉ giữ bài đã có bài giảng: khung này để đọc ngay, một dòng "chưa có bài giảng" ở đây
 * chỉ làm học sinh mất thêm một lần bấm. Cây đầy đủ cả khung sách nằm ở `/learn`.
 */

import { sgkLessonLabels, type SgkTreeRow } from './sgk-tree.ts'

export interface LookupLesson {
  id: string
  title: string
}

export interface LookupChapter {
  id: string
  name: string
  lessons: LookupLesson[]
}

export interface LookupGrade {
  id: string
  name: string
  chapters: LookupChapter[]
}

export interface LookupHit {
  lesson: LookupLesson
  chapter: LookupChapter
  grade: LookupGrade
}

/** Giữ nguyên thứ tự của RPC `get_sgk_tree()`: lớp, chương, bài. */
export function buildLookupTree(rows: readonly SgkTreeRow[]): LookupGrade[] {
  // Nhãn tính trên cả cây: một mục có hai bài mà một bài chưa xuất bản thì tên vẫn phải giống `/learn`.
  const labels = sgkLessonLabels(rows)
  const grades = new Map<string, LookupGrade>()
  const chapters = new Map<string, LookupChapter>()
  for (const row of rows) {
    if (!row.is_published) continue
    let grade = grades.get(row.topic_id)
    if (!grade) {
      grade = { id: row.topic_id, name: row.topic_name, chapters: [] }
      grades.set(row.topic_id, grade)
    }
    let chapter = chapters.get(row.category_id)
    if (!chapter) {
      chapter = { id: row.category_id, name: row.category_name, lessons: [] }
      chapters.set(row.category_id, chapter)
      grade.chapters.push(chapter)
    }
    chapter.lessons.push({ id: row.theory_id, title: labels.get(row.theory_id) || row.title })
  }
  return [...grades.values()]
}

const allLessons = (tree: readonly LookupGrade[]): LookupHit[] =>
  tree.flatMap((grade) =>
    grade.chapters.flatMap((chapter) => chapter.lessons.map((lesson) => ({ lesson, chapter, grade })))
  )

export function findLesson(tree: readonly LookupGrade[], lessonId: string | null | undefined): LookupHit | null {
  return (lessonId && allLessons(tree).find((hit) => hit.lesson.id === lessonId)) || null
}

/** Khối (10, 11, 12) khớp theo con số trong tên lớp, như `/learn`. */
export function gradeOfNumber(tree: readonly LookupGrade[], grade: number | null): LookupGrade | null {
  return (grade !== null && tree.find((item) => item.name.includes(String(grade)))) || null
}

export function foldVietnamese(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/gi, 'd').toLowerCase()
}

/** Mọi từ gõ vào phải có trong tên bài hoặc tên chương; bài khớp ở tên bài đứng trước. */
export function searchLessons(tree: readonly LookupGrade[], query: string): LookupHit[] {
  const words = foldVietnamese(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const byTitle: LookupHit[] = []
  const byChapter: LookupHit[] = []
  for (const hit of allLessons(tree)) {
    const title = foldVietnamese(hit.lesson.title)
    if (words.every((word) => title.includes(word))) byTitle.push(hit)
    else {
      const both = `${title} ${foldVietnamese(hit.chapter.name)}`
      if (words.every((word) => both.includes(word))) byChapter.push(hit)
    }
  }
  return [...byTitle, ...byChapter]
}
