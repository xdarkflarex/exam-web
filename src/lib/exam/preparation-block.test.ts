import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classifyPreparationBlock, PREPARATION_BLOCK_COPY } from './preparation-block.ts'

test('rớt mạng không bị đọc thành "đề không dành cho bạn"', () => {
  assert.equal(
    classifyPreparationBlock({ errorMessage: 'Failed to fetch', role: 'student', canOpenPrivate: false }),
    'load_failed',
  )
})

test('tài khoản quản trị', () => {
  for (const role of ['admin', 'teacher', null, undefined]) {
    assert.equal(
      classifyPreparationBlock({ errorMessage: 'EXAM_NOT_AVAILABLE', role, canOpenPrivate: false }),
      'not_student',
      String(role),
    )
  }
})

test('tài khoản không mở được đề Riêng (gói cơ bản)', () => {
  assert.equal(
    classifyPreparationBlock({ errorMessage: 'EXAM_NOT_AVAILABLE', role: 'student', canOpenPrivate: false }),
    'private_exam',
  )
})

test('chỉ nói "đề Riêng" khi server trả lời là không', () => {
  assert.equal(
    classifyPreparationBlock({ errorMessage: 'EXAM_NOT_AVAILABLE', role: 'student', canOpenPrivate: null }),
    'unavailable',
  )
  // Học sinh trong nhóm của thầy mở được mọi đề Riêng: bị chặn là vì lý do khác.
  assert.equal(
    classifyPreparationBlock({ errorMessage: 'EXAM_NOT_AVAILABLE', role: 'student', canOpenPrivate: true }),
    'unavailable',
  )
})

test('RPC trả về rỗng mà không có lỗi', () => {
  assert.equal(
    classifyPreparationBlock({ errorMessage: null, role: 'student', canOpenPrivate: true }),
    'unavailable',
  )
})

test('không còn câu nào đổ cho gói thi thử (20261210)', () => {
  // Từ 20261210 công tắc gói không khoá đề nào; câu "chưa được mở phần thi
  // thử" là sai và đẩy học sinh đi nhắn thầy một việc thầy không cần làm.
  for (const { title, body } of Object.values(PREPARATION_BLOCK_COPY)) {
    assert.ok(!/phần thi thử|gói/i.test(`${title} ${body}`), `${title}: ${body}`)
  }
})
