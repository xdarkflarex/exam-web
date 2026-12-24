import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildLookupTree, findLesson, gradeOfNumber, searchLessons } from './knowledge-lookup.ts'
import type { SgkTreeRow } from './sgk-tree.ts'

const row = (theory_id: string, section_name: string, chapter: string, grade: number, is_published = true): SgkTreeRow => ({
  theory_id, title: section_name, description: null, difficulty_level: 1, theory_order: 1, is_published,
  section_id: `s-${theory_id}`, section_name, section_order: 1,
  category_id: `c-${grade}-${chapter}`, category_name: chapter, category_order: 1,
  topic_id: `g${grade}`, topic_name: `Toán ${grade}`, topic_order: grade,
  question_count: null, low_confidence_count: null,
})

const tree = buildLookupTree([
  row('a', 'Bài 1. Mệnh đề', 'Chương I. Mệnh đề và tập hợp', 10),
  row('b', 'Bài 2. Tập hợp', 'Chương I. Mệnh đề và tập hợp', 10),
  row('c', 'Bài 3. Chưa soạn', 'Chương I. Mệnh đề và tập hợp', 10, false),
  row('d', 'Bài 11. Nguyên hàm', 'Chương IV. Nguyên hàm và tích phân', 12),
  row('e', 'Bài 12. Tích phân', 'Chương IV. Nguyên hàm và tích phân', 12),
  row('f', 'Bài 20. Chưa soạn', 'Chương VII', 11, false),
])

test('cây tra cứu chỉ có bài đã xuất bản, bỏ chương và lớp rỗng, giữ thứ tự', () => {
  assert.deepEqual(tree.map((grade) => grade.name), ['Toán 10', 'Toán 12'])
  assert.deepEqual(tree[0].chapters[0].lessons.map((lesson) => lesson.id), ['a', 'b'])
})

test('tìm không cần dấu, khớp tên bài đứng trước khớp tên chương', () => {
  assert.deepEqual(searchLessons(tree, 'tich phan').map((hit) => hit.lesson.id), ['e', 'd'])
  assert.deepEqual(searchLessons(tree, 'MỆNH đề').map((hit) => hit.lesson.id), ['a', 'b'])
  assert.deepEqual(searchLessons(tree, '   '), [])
  assert.deepEqual(searchLessons(tree, 'hình trụ'), [])
})

test('tìm bài theo mã và lớp theo khối', () => {
  assert.equal(findLesson(tree, 'e')?.grade.name, 'Toán 12')
  assert.equal(findLesson(tree, 'c'), null)
  assert.equal(findLesson(tree, null), null)
  assert.equal(gradeOfNumber(tree, 12)?.id, 'g12')
  assert.equal(gradeOfNumber(tree, 11), null)
})
