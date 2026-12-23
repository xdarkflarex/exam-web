import assert from 'node:assert/strict'
import test from 'node:test'
import {
  attemptPath,
  attemptsLeft,
  practiceBlocker,
  readAttemptMode,
  readAvailableModes,
  readStartedAttempt,
  summarizeAttempts,
} from './attempt-mode.ts'

const row = (
  attempt_mode: string,
  score: number | string | null,
  extra: { status?: string; grading_status?: string } = {}
) => ({
  attempt_mode,
  score,
  status: extra.status ?? 'submitted',
  grading_status: extra.grading_status ?? 'completed',
})

test('chế độ lạ không được đoán thành một chế độ thật', () => {
  assert.equal(readAttemptMode('simulation'), 'simulation')
  assert.equal(readAttemptMode('practice'), 'practice')
  assert.equal(readAttemptMode('homework'), null)
  assert.equal(readAttemptMode(undefined), null)
  assert.deepEqual(readAvailableModes(['simulation', 'practice', 'practice', 'x']), ['simulation', 'practice'])
  assert.deepEqual(readAvailableModes(null), [])
})

test('dẫn đường theo chế độ server trả về, không theo chế độ đã xin', () => {
  // Đang có lượt Thi thử dở mà bấm Ôn tập: server trả lại lượt Thi thử. Mở nhầm
  // /practice là trang báo lỗi, hoặc tệ hơn là làm bài thi không đồng hồ.
  const started = readStartedAttempt({ attempt_id: 'a1', attempt_mode: 'simulation' }, 'practice')
  assert.deepEqual(started, { attemptId: 'a1', mode: 'simulation' })
  assert.equal(attemptPath(started!.attemptId, started!.mode), '/exam/a1')
  assert.equal(attemptPath('b2', 'practice'), '/practice/b2')
})

test('database chưa có attempt_mode thì dùng chế độ đã xin; thiếu id thì null', () => {
  assert.deepEqual(readStartedAttempt({ attempt_id: 'a1' }, 'simulation'), { attemptId: 'a1', mode: 'simulation' })
  assert.equal(readStartedAttempt({ attempt_id: '' }, 'simulation'), null)
  assert.equal(readStartedAttempt(null, 'practice'), null)
})

test('điểm Ôn tập không bao giờ thành điểm Thi thử', () => {
  const summary = summarizeAttempts([row('practice', 10), row('simulation', '6.5')], { resultsReleased: true })
  assert.deepEqual(summary, { submitted: 2, bestSimulation: 6.5, bestPractice: 10, waiting: false })
})

test('0 điểm khác chưa có điểm', () => {
  assert.equal(summarizeAttempts([row('simulation', 0)], { resultsReleased: true }).bestSimulation, 0)
  const pending = summarizeAttempts([row('simulation', null, { grading_status: 'pending_review' })], { resultsReleased: true })
  assert.equal(pending.bestSimulation, null)
  assert.equal(pending.waiting, true)
  assert.equal(pending.submitted, 1)
})

test('đề chưa công bố kết quả thì không lộ điểm Thi thử', () => {
  const summary = summarizeAttempts([row('simulation', 9)], { resultsReleased: false })
  assert.equal(summary.bestSimulation, null)
  assert.equal(summary.waiting, true)
})

test('lượt đang làm và lượt đã bỏ không tính vào số lượt', () => {
  const summary = summarizeAttempts(
    [row('simulation', null, { status: 'in_progress' }), row('practice', null, { status: 'abandoned' })],
    { resultsReleased: true }
  )
  assert.equal(summary.submitted, 0)
  assert.equal(summary.waiting, false)
})

test('số lượt còn lại khớp cổng của start_exam_attempt', () => {
  assert.equal(attemptsLeft({ exam_mode: 'simulation', max_attempts: 2 }, 1), 1)
  assert.equal(attemptsLeft({ exam_mode: 'simulation', max_attempts: 2 }, 5), 0)
  assert.equal(attemptsLeft({ exam_mode: 'simulation', max_attempts: null }, 0), 1)
  assert.equal(attemptsLeft({ exam_mode: 'simulation', max_attempts: 0 }, 9), null)
  assert.equal(attemptsLeft({ exam_mode: 'practice', max_attempts: 1 }, 9), null)
})

test('practiceBlocker: chỉ mở Ôn tập khi đề không còn gì phải giữ kín', () => {
  const open = { showResults: true, allowReview: true, hasSchedule: false }
  assert.equal(practiceBlocker(open), null)
  assert.match(practiceBlocker({ ...open, showResults: false }) ?? '', /Hiện kết quả ngay/)
  assert.match(practiceBlocker({ ...open, allowReview: false }) ?? '', /Cho phép xem lại/)
  assert.match(practiceBlocker({ ...open, hasSchedule: true }) ?? '', /khung giờ/)
})
