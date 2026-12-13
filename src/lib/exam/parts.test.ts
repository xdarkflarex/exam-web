import assert from 'node:assert/strict'
import { test } from 'node:test'

import { ESSAY_PART_NUMBER, displayPartNumber, partNumberForType } from './parts.ts'

test('tạo đề: mỗi dạng câu vào đúng một phần, tự luận tách khỏi trả lời ngắn', () => {
  assert.equal(partNumberForType('multiple_choice'), 1)
  assert.equal(partNumberForType('true_false'), 2)
  assert.equal(partNumberForType('short_answer'), 3)
  assert.equal(partNumberForType('essay'), ESSAY_PART_NUMBER)
  assert.equal(ESSAY_PART_NUMBER, 4)
})

test('đề cũ lưu tự luận ở phần 3 vẫn hiện ở Phần 4', () => {
  assert.equal(displayPartNumber('essay', 3), 4)
  assert.equal(displayPartNumber('essay', 4), 4)
})

test('dạng khác giữ nguyên phần đã lưu', () => {
  assert.equal(displayPartNumber('short_answer', 3), 3)
  assert.equal(displayPartNumber('multiple_choice', 1), 1)
  // Đề nháp nhập lệch (mọi câu ở phần 1) không bị âm thầm xếp lại.
  assert.equal(displayPartNumber('short_answer', 1), 1)
})
