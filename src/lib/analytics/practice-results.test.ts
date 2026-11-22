/**
 * Test gom kết quả ôn tập theo đề × học sinh.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  arrangeExamsForScope,
  examOverview,
  formatRate,
  formatScore,
  isInScope,
  lastActivityByExam,
  parseScopeParam,
  rosterRows,
  rosterStats,
  scopeToParam,
  scoreBand,
  sortStudentRows,
  studentStatus,
  summarizeExamAttempts,
  type PracticeAttemptRow,
} from './practice-results.ts'

const EXAM = 'exam-on-tap'
let seq = 0
function attempt(partial: Partial<PracticeAttemptRow>): PracticeAttemptRow {
  seq += 1
  return {
    id: `a${seq}`,
    exam_id: EXAM,
    student_id: 'an',
    status: 'submitted',
    score: null,
    total_questions: 10,
    correct_answers: 0,
    start_time: `2026-11-0${Math.min(9, seq)}T08:00:00+07:00`,
    submit_time: `2026-11-0${Math.min(9, seq)}T08:30:00+07:00`,
    ...partial,
  }
}

test('nhiều lượt: lần gần nhất, lần tốt nhất, và chuỗi các lần theo thứ tự thời gian', () => {
  const rows = [
    attempt({ correct_answers: 5, score: 5, submit_time: '2026-11-01T08:00:00Z' }),
    attempt({ correct_answers: 9, score: 9, submit_time: '2026-11-02T08:00:00Z' }),
    attempt({ correct_answers: 7, score: 7, submit_time: '2026-11-03T08:00:00Z' }),
  ]
  const [an] = summarizeExamAttempts(EXAM, rows)
  assert.deepEqual(an.history.map((item) => item.correct), [5, 9, 7])
  assert.equal(an.latest?.correct, 7, 'gần nhất là lần nộp sau cùng, không phải lần tốt nhất')
  assert.equal(an.best?.correct, 9)
})

test('lần tốt nhất so theo TỈ LỆ, không theo số câu tuyệt đối — đề bị sửa giữa chừng', () => {
  const rows = [
    attempt({ correct_answers: 8, total_questions: 12, submit_time: '2026-11-01T08:00:00Z' }),
    attempt({ correct_answers: 7, total_questions: 8, submit_time: '2026-11-02T08:00:00Z' }),
  ]
  const [an] = summarizeExamAttempts(EXAM, rows)
  assert.equal(an.best?.correct, 7, '7/8 tốt hơn 8/12')
})

test('lượt đang làm dở hiện số câu đã trả lời, và không bị tính vào lượt đã nộp', () => {
  const open = attempt({ status: 'in_progress', submit_time: null, correct_answers: null })
  const done = attempt({ correct_answers: 6 })
  const [an] = summarizeExamAttempts(EXAM, [open, done], new Map([[open.id, 4]]))
  assert.equal(an.history.length, 1)
  assert.deepEqual(an.inProgress, { attemptId: open.id, answered: 4, total: 10, startedAt: open.start_time })
})

test('em chỉ mới làm dở: chưa có lần gần nhất, chưa có lần tốt nhất', () => {
  const open = attempt({ student_id: 'binh', status: 'in_progress', submit_time: null })
  const [binh] = summarizeExamAttempts(EXAM, [open])
  assert.equal(binh.latest, null)
  assert.equal(binh.best, null)
  assert.equal(binh.inProgress?.answered, 0, 'thiếu số đếm thì là 0, không phải undefined')
})

test('lượt của đề khác không lẫn vào', () => {
  const rows = [attempt({ exam_id: 'de-khac', correct_answers: 10 }), attempt({ correct_answers: 3 })]
  const [an] = summarizeExamAttempts(EXAM, rows)
  assert.deepEqual(an.history.map((item) => item.correct), [3])
})

test('tổng quan một đề: số em, số lượt, tỉ lệ đúng trung bình của lần gần nhất', () => {
  const rows = [
    attempt({ student_id: 'an', correct_answers: 4, submit_time: '2026-11-01T08:00:00Z' }),
    attempt({ student_id: 'an', correct_answers: 8, submit_time: '2026-11-02T08:00:00Z' }),
    attempt({ student_id: 'binh', correct_answers: 6, submit_time: '2026-11-03T08:00:00Z' }),
    attempt({ student_id: 'chi', status: 'in_progress', submit_time: null }),
  ]
  const overview = examOverview(EXAM, rows)
  assert.equal(overview.studentsSubmitted, 2)
  assert.equal(overview.submissions, 3)
  assert.equal(overview.inProgress, 1)
  // Lần gần nhất: An 8/10, Bình 6/10 → 70%.
  assert.equal(overview.averageLatestRate, 0.7)
  assert.equal(overview.lastSubmittedAt, '2026-11-03T08:00:00Z')
})

test('đề chưa ai làm: không chia cho 0', () => {
  const overview = examOverview(EXAM, [])
  assert.equal(overview.averageLatestRate, null)
  assert.equal(overview.submissions, 0)
  assert.equal(formatRate(0, 0), '–')
})

test('thứ tự dòng: đã nộp → đang làm dở → chưa làm, bất kể kiểu sắp xếp', () => {
  const [an] = summarizeExamAttempts(EXAM, [attempt({ student_id: 'an', correct_answers: 2 })])
  const [binh] = summarizeExamAttempts(EXAM, [attempt({ student_id: 'binh', status: 'in_progress', submit_time: null })])
  const rows = [
    { id: 'chi', name: 'Chi', summary: null },
    { id: 'binh', name: 'Bình', summary: binh },
    { id: 'an', name: 'An', summary: an },
  ]
  for (const sort of ['score-desc', 'score-asc', 'recent', 'name'] as const) {
    assert.deepEqual(sortStudentRows(rows, sort).map((row) => row.id), ['an', 'binh', 'chi'], sort)
  }
})

test('sắp theo điểm lần gần nhất, hai chiều; hoà thì theo tên tiếng Việt; chưa có điểm xuống cuối nhóm', () => {
  const make = (student: string, score: number | null) =>
    summarizeExamAttempts(EXAM, [attempt({ student_id: student, score, correct_answers: 5 })])[0]
  const rows = [
    { id: 'c', name: 'Đức', summary: make('c', 6) },
    { id: 'x', name: 'Xuân', summary: make('x', null) },
    { id: 'a', name: 'An', summary: make('a', 9) },
    { id: 'b', name: 'Bảo', summary: make('b', 6) },
  ]
  assert.deepEqual(sortStudentRows(rows, 'score-desc').map((row) => row.name), ['An', 'Bảo', 'Đức', 'Xuân'])
  assert.deepEqual(sortStudentRows(rows, 'score-asc').map((row) => row.name), ['Bảo', 'Đức', 'An', 'Xuân'])
  assert.deepEqual(sortStudentRows(rows, 'name').map((row) => row.name), ['An', 'Bảo', 'Đức', 'Xuân'])
})

test('tên A–Z theo kiểu danh sách lớp: theo tên trước, rồi họ và tên đệm', () => {
  const rows = ['Trần Thị Bình', 'Phạm Văn An', 'Lê Minh Chi', 'Nguyễn Văn An'].map((name) => ({ id: name, name, summary: null }))
  assert.deepEqual(sortStudentRows(rows, 'name').map((row) => row.name), [
    'Nguyễn Văn An',
    'Phạm Văn An',
    'Trần Thị Bình',
    'Lê Minh Chi',
  ])
})

test('sắp theo điểm dùng lần GẦN NHẤT, không phải lần tốt nhất', () => {
  const an = summarizeExamAttempts(EXAM, [
    attempt({ student_id: 'an', score: 9, submit_time: '2026-11-01T08:00:00Z' }),
    attempt({ student_id: 'an', score: 4, submit_time: '2026-11-02T08:00:00Z' }),
  ])[0]
  const binh = summarizeExamAttempts(EXAM, [attempt({ student_id: 'binh', score: 6 })])[0]
  const rows = [
    { id: 'an', name: 'An', summary: an },
    { id: 'binh', name: 'Bình', summary: binh },
  ]
  assert.deepEqual(sortStudentRows(rows, 'score-desc').map((row) => row.id), ['binh', 'an'])
})

test('trạng thái: đã nộp thắng đang làm lại; chỉ làm dở là đang làm; không gì là chưa làm', () => {
  const [both] = summarizeExamAttempts(EXAM, [
    attempt({ student_id: 'an', correct_answers: 5 }),
    attempt({ student_id: 'an', status: 'in_progress', submit_time: null }),
  ])
  const [open] = summarizeExamAttempts(EXAM, [attempt({ student_id: 'binh', status: 'in_progress', submit_time: null })])
  assert.equal(studentStatus(both), 'submitted')
  assert.equal(studentStatus(open), 'in_progress')
  assert.equal(studentStatus(null), 'not_started')
})

test('mức điểm: cận dưới tính vào mức trên', () => {
  assert.equal(scoreBand(10), 'gioi')
  assert.equal(scoreBand(8), 'gioi')
  assert.equal(scoreBand(7.99), 'kha')
  assert.equal(scoreBand(6.5), 'kha')
  assert.equal(scoreBand(6.49), 'trung-binh')
  assert.equal(scoreBand(5), 'trung-binh')
  assert.equal(scoreBand(4.99), 'yeu')
  assert.equal(scoreBand(0), 'yeu')
  assert.equal(scoreBand(null), null)
  assert.equal(scoreBand(Number.NaN), null)
})

test('điểm viết kiểu Việt Nam, cột thẳng hàng', () => {
  assert.equal(formatScore(8), '8,0')
  assert.equal(formatScore(6.67), '6,67')
  assert.equal(formatScore(6.5), '6,5')
  assert.equal(formatScore(null), '–')
})

test('danh sách lớp: em chưa làm có summary null, em lạ có lượt làm vẫn được giữ', () => {
  const summaries = summarizeExamAttempts(EXAM, [
    attempt({ student_id: 'an', correct_answers: 5 }),
    attempt({ student_id: 'la', correct_answers: 3 }),
  ])
  const rows = rosterRows([{ id: 'an', name: 'An' }, { id: 'binh', name: 'Bình' }], summaries)
  assert.deepEqual(rows.map((row) => [row.id, row.name, row.summary ? 'có' : 'không']), [
    ['an', 'An', 'có'],
    ['binh', 'Bình', 'không'],
    ['la', 'Không rõ tên', 'có'],
  ])
})

test('tổng hợp lớp: ba nhóm không chồng nhau, điểm tính trên lần gần nhất, lượt không điểm không vào trung bình', () => {
  const summaries = summarizeExamAttempts(EXAM, [
    attempt({ student_id: 'an', score: 4, submit_time: '2026-11-01T08:00:00Z' }),
    attempt({ student_id: 'an', score: 9, submit_time: '2026-11-02T08:00:00Z' }),
    attempt({ student_id: 'an', status: 'in_progress', submit_time: null }),
    attempt({ student_id: 'binh', score: 6, submit_time: '2026-11-03T08:00:00Z' }),
    attempt({ student_id: 'chi', score: null, submit_time: '2026-11-03T09:00:00Z' }),
    attempt({ student_id: 'dung', status: 'in_progress', submit_time: null }),
  ])
  const roster = ['an', 'binh', 'chi', 'dung', 'em'].map((id) => ({ id, name: id }))
  const stats = rosterStats(rosterRows(roster, summaries))
  assert.equal(stats.roster, 5)
  assert.equal(stats.submitted, 3, 'An đang làm lại vẫn là đã nộp')
  assert.equal(stats.inProgress, 1)
  assert.equal(stats.notStarted, 1)
  assert.equal(stats.scored, 2, 'Chi nộp nhưng chưa có điểm')
  assert.equal(stats.averageScore, 7.5, '(9 + 6) / 2 — lần gần nhất của An là 9')
  assert.equal(stats.highestScore, 9)
  assert.equal(stats.lowestScore, 6)
  assert.deepEqual(stats.bands, { gioi: 1, kha: 0, 'trung-binh': 1, yeu: 0 })
})

test('tổng hợp lớp chưa ai làm: không chia cho 0', () => {
  const stats = rosterStats(rosterRows([{ id: 'an', name: 'An' }], []))
  assert.equal(stats.notStarted, 1)
  assert.equal(stats.averageScore, null)
  assert.equal(stats.highestScore, null)
})

test('đề cho một lớp: đúng khối, không ghi khối, và đề khác khối mà lớp đã làm', () => {
  const exams = [
    { id: 'k12-cu', grade: 12, created_at: '2026-10-01T00:00:00Z' },
    { id: 'k12-moi', grade: 12, created_at: '2026-11-01T00:00:00Z' },
    { id: 'chung', grade: null, created_at: '2026-09-01T00:00:00Z' },
    { id: 'k11', grade: 11, created_at: '2026-11-05T00:00:00Z' },
    { id: 'k10-da-lam', grade: 10, created_at: '2026-08-01T00:00:00Z' },
  ]
  const activity = new Map([
    ['k12-cu', '2026-11-20T08:00:00Z'],
    ['k10-da-lam', '2026-11-10T08:00:00Z'],
  ])
  const { primary, others } = arrangeExamsForScope(exams, 12, activity)
  assert.deepEqual(primary.map((exam) => exam.id), ['k12-cu', 'k10-da-lam', 'k12-moi', 'chung'])
  assert.deepEqual(others.map((exam) => exam.id), ['k11'])

  const all = arrangeExamsForScope(exams, null, activity)
  assert.equal(all.others.length, 0, 'không rõ khối thì không giấu đề nào')
})

test('mốc hoạt động của đề: lần nộp, hoặc lần mở với lượt đang dở', () => {
  const activity = lastActivityByExam([
    attempt({ exam_id: 'a', submit_time: '2026-11-02T08:00:00Z' }),
    attempt({ exam_id: 'a', submit_time: '2026-11-04T08:00:00Z' }),
    attempt({ exam_id: 'b', status: 'in_progress', start_time: '2026-11-05T08:00:00Z', submit_time: null }),
  ])
  assert.equal(activity.get('a'), '2026-11-04T08:00:00Z')
  assert.equal(activity.get('b'), '2026-11-05T08:00:00Z')
  assert.equal(activity.get('c'), undefined)
})

test('phạm vi lớp trên URL: đi một vòng, và lớp không còn thì trả null', () => {
  const ids = new Set(['lop-12a1'])
  for (const scope of [{ kind: 'all' }, { kind: 'unassigned' }, { kind: 'class', classId: 'lop-12a1' }] as const) {
    assert.deepEqual(parseScopeParam(scopeToParam(scope), ids), scope)
  }
  assert.equal(parseScopeParam('lop-da-xoa', ids), null)
  assert.equal(parseScopeParam(null, ids), null)
  assert.equal(isInScope(null, { kind: 'unassigned' }), true)
  assert.equal(isInScope('lop-12a1', { kind: 'unassigned' }), false)
  assert.equal(isInScope('lop-12a1', { kind: 'class', classId: 'lop-12a1' }), true)
  assert.equal(isInScope('lop-11a2', { kind: 'class', classId: 'lop-12a1' }), false)
  assert.equal(isInScope('lop-11a2', { kind: 'all' }), true)
})

test('tỉ lệ làm tròn', () => {
  assert.equal(formatRate(7, 10), '70%')
  assert.equal(formatRate(2, 3), '67%')
})
