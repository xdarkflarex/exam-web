import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  isAnswered,
  parsePracticeResult,
  parsePracticeSet,
  parsePracticeSummary,
  toPracticePayload,
  type PracticeQuestion,
} from './lesson-practice.ts'

const option = (order_index: number) => ({ id: `a${order_index}`, content: 'x', order_index })
const mc: PracticeQuestion = { id: 'm', content: '', question_type: 'multiple_choice', tikz_image_url: null, answers: [option(0), option(1)] }
const tf: PracticeQuestion = { ...mc, id: 't', question_type: 'true_false', answers: [0, 1, 2, 3].map(option) }
const sa: PracticeQuestion = { ...mc, id: 's', question_type: 'short_answer', answers: [] }

test('Đúng/Sai chỉ tính đã làm khi chọn đủ bốn ý', () => {
  assert.equal(isAnswered(tf, { selectedAnswers: { 0: true, 1: false, 2: true } }), false)
  assert.equal(isAnswered(tf, { selectedAnswers: { 0: true, 1: false, 2: true, 3: false } }), true)
  assert.equal(isAnswered(sa, { textAnswer: '  ' }), false)
  assert.equal(isAnswered(mc, undefined), false)
})

test('bài nộp gồm cả câu bỏ trống và chỉ mang đúng các khoá RPC nhận', () => {
  assert.deepEqual(toPracticePayload([mc, tf, sa], { m: { selectedAnswer: 'a1' } }), [
    { question_id: 'm', selected_answer: 'a1' },
    { question_id: 't', selected_answers: {} },
    { question_id: 's', text_answer: null },
  ])
})

test('dữ liệu lạ trả null thay vì làm hỏng trang', () => {
  assert.equal(parsePracticeSummary(null), null)
  assert.equal(parsePracticeSet({}), null)
  assert.equal(parsePracticeSet([{ id: 'x', content: '', question_type: 'essay', answers: [] }]), null)
  assert.equal(parsePracticeResult({ correct: 1, total: 1 }), null)
  assert.deepEqual(parsePracticeSummary({ available: 7, last: null }), { available: 7, last: null })
})

test('đọc kết quả chấm theo từng câu', () => {
  const result = parsePracticeResult({ correct: 1, total: 2, results: [{ question_id: 'm', is_correct: true, key: [] }, { question_id: 's', is_correct: false }] })
  assert.equal(result?.byQuestion.m.isCorrect, true)
  assert.deepEqual(result?.byQuestion.s, { isCorrect: false, key: [] })
})
