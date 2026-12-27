import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildMap,
  findPlace,
  formatDeadline,
  lessonNeighbours,
  searchMap,
  splitChapterName,
  splitLessonTitle,
  startChapter,
} from './knowledge-map.ts'
import type { SkillTreeItem } from '@/types/skill-tree'

function lesson(id: string, title: string, chapterId: string, group: string, grade: string, extra: Partial<SkillTreeItem> = {}): SkillTreeItem {
  return {
    id, title, chapterId, group, grade,
    published: true, answered: 0, total: 0, pending: 0,
    openAssignments: 0, nextDeadline: null, nextAssignmentId: null,
    mastery: 'no_data', accuracy: null, prerequisites: [],
    ...extra,
  }
}

const ITEMS = [
  lesson('a1', 'Bài 1. Mệnh đề', '10-1', 'Chương I. Mệnh đề và tập hợp', 'Toán 10'),
  lesson('b1', 'Bài 1. Tính đơn điệu của hàm số', '12-1', 'Chương I. Ứng dụng đạo hàm', 'Toán 12'),
  lesson('b2', 'Bài tập cuối chương I', '12-1', 'Chương I. Ứng dụng đạo hàm', 'Toán 12', { published: false }),
  lesson('b3', 'Bài 11. Nguyên hàm', '12-4', 'Chương IV. Nguyên hàm và tích phân', 'Toán 12'),
  lesson('b4', 'Bài 12. Tích phân', '12-4', 'Chương IV. Nguyên hàm và tích phân', 'Toán 12'),
]

const with12 = (patch: Record<string, Partial<SkillTreeItem>>) =>
  buildMap(ITEMS.map((item) => ({ ...item, ...patch[item.id] }))).find((grade) => grade.number === '12')!

test('tách tên chương và tên bài', () => {
  assert.deepEqual(splitChapterName('Chương IV. Vectơ'), { badge: 'IV', label: 'Chương IV', title: 'Vectơ' })
  assert.deepEqual(splitChapterName('Chương II. Dãy số. Cấp số cộng'), { badge: 'II', label: 'Chương II', title: 'Dãy số. Cấp số cộng' })
  assert.deepEqual(splitChapterName('Phụ lục. Kiến thức nền'), { badge: 'PL', label: 'Phụ lục', title: 'Kiến thức nền' })
  assert.equal(splitChapterName('Chuyên đề học tập Toán 12').badge, 'CĐ')

  assert.deepEqual(splitLessonTitle('Bài 5. Giá trị lượng giác'), { label: 'Bài 5', number: '5', name: 'Giá trị lượng giác', review: false })
  assert.equal(splitLessonTitle('Bài tập cuối chương I').review, true)
  assert.equal(splitLessonTitle('Ôn tập đạo hàm').review, false)
})

test('hai lớp cùng có Chương I vẫn là hai chương riêng, giữ thứ tự trong sách', () => {
  const map = buildMap(ITEMS)
  assert.deepEqual(map.map((grade) => [grade.number, grade.chapters.map((chapter) => chapter.badge)]), [['10', ['I']], ['12', ['I', 'IV']]])
  assert.deepEqual(map[1].chapters[0].lessons.map((item) => item.id), ['b1', 'b2'])
})

test('chương mở sẵn: bài gần hạn, rồi bài yếu, rồi chỗ đã học tới, rồi chương đầu', () => {
  assert.equal(startChapter(with12({}))?.id, '12-1')
  assert.equal(startChapter(with12({ b3: { mastery: 'stable' } }))?.id, '12-4')
  assert.equal(startChapter(with12({ b1: { mastery: 'needs_work' }, b3: { mastery: 'stable' } }))?.id, '12-1')
  assert.equal(startChapter(with12({ b1: { mastery: 'needs_work' }, b4: { openAssignments: 1 } }))?.id, '12-4')
  assert.equal(
    startChapter(with12({
      b1: { openAssignments: 1, nextDeadline: '2026-12-29T10:00:00Z' },
      b4: { openAssignments: 1, nextDeadline: '2026-12-28T10:00:00Z' },
    }))?.id,
    '12-4',
  )
})

test('bài trước và bài sau đi xuyên chương, bỏ bài chưa có bài giảng', () => {
  const grade = with12({})
  assert.equal(lessonNeighbours(grade, 'b1').previous, null)
  assert.equal(lessonNeighbours(grade, 'b1').next?.id, 'b3')
  assert.equal(lessonNeighbours(grade, 'b3').previous?.id, 'b1')
  assert.equal(lessonNeighbours(grade, 'b4').next, null)
  assert.equal(findPlace(buildMap(ITEMS), 'b4')?.chapter.badge, 'IV')
  assert.equal(findPlace(buildMap(ITEMS), 'khong-co'), null)
})

test('tìm không dấu trong cả ba lớp, bài khớp tên đứng trước', () => {
  const map = buildMap(ITEMS)
  assert.deepEqual(searchMap(map, 'tich phan').map((hit) => hit.lesson.id), ['b4', 'b3'])
  assert.deepEqual(searchMap(map, 'MENH de').map((hit) => hit.lesson.id), ['a1'])
  assert.deepEqual(searchMap(map, '   '), [])
})

test('hạn nộp đếm theo ngày lịch', () => {
  const now = new Date(2026, 11, 27, 21, 0).getTime()
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString()
  assert.match(formatDeadline(at(27, 23), now)!.text, /^Hạn hôm nay/)
  assert.match(formatDeadline(at(28, 7), now)!.text, /^Hạn ngày mai/)
  assert.match(formatDeadline(at(26, 7), now)!.text, /^Quá hạn/)
  assert.deepEqual(formatDeadline(at(31, 7), now), { text: 'Còn 4 ngày, hạn 31/12', urgent: false })
  assert.equal(formatDeadline('hỏng', now), null)
})
