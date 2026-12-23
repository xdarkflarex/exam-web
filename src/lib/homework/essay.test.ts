import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  describeHomeworkEssayError,
  essayHomeworkState,
  essayScoreFromContent,
  formatPoints,
  parseEssayScore,
} from './essay.ts'

test('đọc điểm in ở đầu đề', () => {
  assert.equal(essayScoreFromContent('(2 điểm) Tính nguyên hàm'), 2)
  assert.equal(essayScoreFromContent('  **(1,5 điểm)** Cho hàm số'), 1.5)
  assert.equal(essayScoreFromContent('Câu 3. (0.5đ) Tìm'), 0.5)
  assert.equal(essayScoreFromContent('Câu 12: [1 điểm] Tìm'), 1)
  assert.equal(essayScoreFromContent('<p><strong>(2 điểm)</strong> Tính</p>'), 2)
})

test('không nhặt chữ "điểm" trong nghĩa hình học hoặc nằm giữa câu', () => {
  assert.equal(essayScoreFromContent('Cho mặt phẳng đi qua (3 điểm) A, B, C'), null)
  assert.equal(essayScoreFromContent('2 điểm A và B nằm trên đường thẳng'), null)
  assert.equal(essayScoreFromContent('(0 điểm) Tính'), null)
  assert.equal(essayScoreFromContent(''), null)
})

test('dịch mã lỗi của RPC, giấu message gốc của Postgres', () => {
  assert.equal(describeHomeworkEssayError('HOMEWORK_ATTEMPT_LOCKED').status, 409)
  assert.equal(describeHomeworkEssayError('ERROR: TOO_MANY_PAGES (P0001)').code, 'TOO_MANY_PAGES')
  const unknown = describeHomeworkEssayError('new row violates check constraint "homework_answers_x"')
  assert.equal(unknown.status, 500)
  assert.ok(!unknown.message.includes('constraint'))
  assert.equal(describeHomeworkEssayError(null).code, 'UNKNOWN')
})

test('trạng thái bài có tự luận', () => {
  assert.deepEqual(essayHomeworkState({ status: null, score: null, essayPending: 0 }), { kind: 'working' })
  assert.deepEqual(essayHomeworkState({ status: 'in_progress', score: null, essayPending: 3 }), { kind: 'working' })
  assert.deepEqual(essayHomeworkState({ status: 'submitted', score: null, essayPending: 2 }), { kind: 'waiting', pending: 2 })
  assert.deepEqual(essayHomeworkState({ status: 'graded', score: 8.75, essayPending: 0 }), { kind: 'graded', score: 8.75 })
})

test('số điểm hiện theo kiểu Việt Nam', () => {
  assert.equal(formatPoints(8.75), '8,75')
  assert.equal(formatPoints(10), '10')
})

test('ô nhập điểm khi chấm: nhận 0 và dấu phẩy, chặn vượt thang', () => {
  assert.equal(parseEssayScore('0', 2), 0)
  assert.equal(parseEssayScore(' 1,5 ', 2), 1.5)
  assert.equal(parseEssayScore('2', 2), 2)
  assert.equal(parseEssayScore('2,25', 2), null)
  assert.equal(parseEssayScore('-1', 2), null)
  assert.equal(parseEssayScore('1,555', 2), null)
  assert.equal(parseEssayScore('', 2), null)
  assert.equal(parseEssayScore('abc', 2), null)
})
