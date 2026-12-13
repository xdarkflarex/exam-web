import assert from 'node:assert/strict'
import { test } from 'node:test'

import { ESSAY_PART_NUMBER, displayPartNumber, partNumberForType } from './parts.ts'

test('tạo đề: phần LƯU luôn trong 1–3 vì database chặn số khác', () => {
  assert.equal(partNumberForType('multiple_choice'), 1)
  assert.equal(partNumberForType('true_false'), 2)
  assert.equal(partNumberForType('short_answer'), 3)
  assert.equal(partNumberForType('essay'), 3)
})

test('tự luận lưu ở phần 3 hiện ở Phần 4', () => {
  assert.equal(ESSAY_PART_NUMBER, 4)
  assert.equal(displayPartNumber('essay', partNumberForType('essay')), 4)
})

test('dạng khác giữ nguyên phần đã lưu', () => {
  assert.equal(displayPartNumber('short_answer', 3), 3)
  assert.equal(displayPartNumber('multiple_choice', 1), 1)
  // Đề nháp nhập lệch (mọi câu ở phần 1) không bị âm thầm xếp lại.
  assert.equal(displayPartNumber('short_answer', 1), 1)
})
