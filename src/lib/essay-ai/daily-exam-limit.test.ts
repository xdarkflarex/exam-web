import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  attemptAllowedToday,
  nextVietnamDay,
  readDailyExamLimit,
  startOfVietnamDay,
} from './daily-exam-limit.ts'

test('readDailyExamLimit: mặc định 1, 0 là bỏ giới hạn, rác về mặc định, có trần', () => {
  assert.equal(readDailyExamLimit({}), 1)
  assert.equal(readDailyExamLimit({ ESSAY_AI_MAX_ATTEMPTS_PER_EXAM_PER_DAY: '' }), 1)
  assert.equal(readDailyExamLimit({ ESSAY_AI_MAX_ATTEMPTS_PER_EXAM_PER_DAY: '0' }), 0)
  assert.equal(readDailyExamLimit({ ESSAY_AI_MAX_ATTEMPTS_PER_EXAM_PER_DAY: ' 2 ' }), 2)
  assert.equal(readDailyExamLimit({ ESSAY_AI_MAX_ATTEMPTS_PER_EXAM_PER_DAY: '-1' }), 1)
  assert.equal(readDailyExamLimit({ ESSAY_AI_MAX_ATTEMPTS_PER_EXAM_PER_DAY: '1.5' }), 1)
  assert.equal(readDailyExamLimit({ ESSAY_AI_MAX_ATTEMPTS_PER_EXAM_PER_DAY: 'abc' }), 1)
  assert.equal(readDailyExamLimit({ ESSAY_AI_MAX_ATTEMPTS_PER_EXAM_PER_DAY: '5000' }), 50)
})

test('startOfVietnamDay: 0 giờ Việt Nam là 17 giờ UTC hôm trước', () => {
  // 06:59 sáng 15/12 giờ VN = 23:59 UTC 14/12 -> vẫn là ngày 15/12 ở VN.
  assert.equal(
    startOfVietnamDay(new Date('2026-12-14T23:59:00Z')).toISOString(),
    '2026-12-14T17:00:00.000Z'
  )
  // 23:30 đêm 14/12 giờ VN = 16:30 UTC 14/12 -> ngày 14/12 ở VN.
  assert.equal(
    startOfVietnamDay(new Date('2026-12-14T16:30:00Z')).toISOString(),
    '2026-12-13T17:00:00.000Z'
  )
  // Đúng 0 giờ VN thuộc về ngày mới.
  assert.equal(
    startOfVietnamDay(new Date('2026-12-14T17:00:00Z')).toISOString(),
    '2026-12-14T17:00:00.000Z'
  )
  assert.equal(
    nextVietnamDay(new Date('2026-12-14T16:30:00Z')).toISOString(),
    '2026-12-14T17:00:00.000Z'
  )
})

test('attemptAllowedToday: lượt đầu trong ngày được chấm, lượt thứ hai phải chờ', () => {
  assert.equal(attemptAllowedToday('a1', [], 1), true)
  assert.equal(attemptAllowedToday('a2', ['a1'], 1), false)
  // Nhiều dòng usage của cùng một lượt (nhiều câu tự luận) vẫn là một lượt.
  assert.equal(attemptAllowedToday('a2', ['a1', 'a1', 'a1'], 2), true)
  assert.equal(attemptAllowedToday('a3', ['a1', 'a2'], 2), false)
})

test('attemptAllowedToday: lượt đã được chấm một phần hôm nay luôn được chấm tiếp', () => {
  assert.equal(attemptAllowedToday('a1', ['a1'], 1), true)
  assert.equal(attemptAllowedToday('a1', ['a2', 'a1'], 1), true)
})

test('attemptAllowedToday: giới hạn 0 là không giới hạn', () => {
  assert.equal(attemptAllowedToday('a9', ['a1', 'a2', 'a3'], 0), true)
})
