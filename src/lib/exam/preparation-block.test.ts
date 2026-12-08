import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classifyPreparationBlock } from './preparation-block.ts'

test('rớt mạng không bị đọc thành "đề không dành cho bạn"', () => {
  assert.equal(
    classifyPreparationBlock({ errorMessage: 'Failed to fetch', role: 'student', hasSimulation: false }),
    'load_failed',
  )
})

test('tài khoản quản trị', () => {
  for (const role of ['admin', 'teacher', null, undefined]) {
    assert.equal(
      classifyPreparationBlock({ errorMessage: 'EXAM_NOT_AVAILABLE', role, hasSimulation: false }),
      'not_student',
      String(role),
    )
  }
})

test('học sinh gói cơ bản chưa mở thi thử', () => {
  assert.equal(
    classifyPreparationBlock({ errorMessage: 'EXAM_NOT_AVAILABLE', role: 'student', hasSimulation: false }),
    'feature_locked',
  )
})

test('chỉ đổ cho gói khi server trả lời là không', () => {
  assert.equal(
    classifyPreparationBlock({ errorMessage: 'EXAM_NOT_AVAILABLE', role: 'student', hasSimulation: null }),
    'unavailable',
  )
  assert.equal(
    classifyPreparationBlock({ errorMessage: 'EXAM_NOT_AVAILABLE', role: 'student', hasSimulation: true }),
    'unavailable',
  )
})

test('RPC trả về rỗng mà không có lỗi', () => {
  assert.equal(
    classifyPreparationBlock({ errorMessage: null, role: 'student', hasSimulation: true }),
    'unavailable',
  )
})
