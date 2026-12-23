/**
 * Test phần tính của trang Thống kê. Mọi test cố định `NOW`.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  activityBuckets,
  attemptsInWindow,
  examRows,
  findBlankAttempts,
  formatScore,
  hardestQuestions,
  homeworkRows,
  median,
  periodWindow,
  scoreDistribution,
  studentRows,
  summarize,
  topicRows,
  typeRows,
  type StatsAnswer,
  type StatsAttempt,
  type StatsExam,
  type StatsStudent,
} from './class-stats.ts'

const NOW = Date.parse('2026-12-23T10:00:00+07:00')
const NONE: ReadonlySet<string> = new Set()

let seq = 0
function attempt(partial: Partial<StatsAttempt> = {}): StatsAttempt {
  seq += 1
  return {
    id: `a${seq}`,
    examId: 'e1',
    studentId: 'an',
    mode: 'simulation',
    status: 'submitted',
    score: 6,
    gradingStatus: 'completed',
    pendingEssays: 0,
    totalQuestions: 10,
    correctAnswers: 6,
    startedAt: '2026-12-20T08:00:00+07:00',
    submittedAt: '2026-12-20T09:00:00+07:00',
    ...partial,
  }
}

function student(id: string, classId: string | null = 'c1'): StatsStudent {
  return { id, name: id.toUpperCase(), email: null, classId, className: classId ? 'Lớp 12' : null }
}

function answersFor(attemptId: string, credits: Array<number | null>, answered = true): StatsAnswer[] {
  return credits.map((credit, index) => ({
    attemptId,
    questionId: `q${index + 1}`,
    type: 'multiple_choice',
    credit,
    answered,
  }))
}

test('bài bỏ trắng: trả lời không quá 10% số câu', () => {
  const empty = attempt()
  const oneOfTen = attempt()
  const twoOfTen = attempt()
  const open = attempt({ status: 'in_progress', submittedAt: null })
  const rows = (id: string, answered: number): StatsAnswer[] =>
    Array.from({ length: 10 }, (_, index) => ({
      attemptId: id,
      questionId: `q${index}`,
      type: 'multiple_choice',
      credit: 0,
      answered: index < answered,
    }))
  const blank = findBlankAttempts(
    [empty, oneOfTen, twoOfTen, open],
    [...rows(empty.id, 0), ...rows(oneOfTen.id, 1), ...rows(twoOfTen.id, 2), ...rows(open.id, 0)]
  )
  assert.deepEqual([...blank], [empty.id, oneOfTen.id], 'lượt đang làm dở không phải bài bỏ trắng')
})

test('không đọc được câu trả lời thì KHÔNG kết luận là bỏ trắng', () => {
  assert.equal(findBlankAttempts([attempt()], []).size, 0)
})

test('bỏ trắng vẫn là một lượt nộp nhưng không kéo trung vị và tỉ lệ đúng', () => {
  const good = attempt({ score: 8, correctAnswers: 8 })
  const blankOne = attempt({ score: 0, correctAnswers: 0 })
  const blankTwo = attempt({ score: 0, correctAnswers: 0 })
  const blank = new Set([blankOne.id, blankTwo.id])
  const summary = summarize([student('an'), student('binh')], [good, blankOne, blankTwo], blank)
  assert.equal(summary.submissions, 3)
  assert.equal(summary.blank, 2)
  assert.equal(summary.medianScore, 8)
  assert.equal(summary.accuracy, 0.8)
  assert.equal(summary.activeStudents, 1)
  assert.equal(summary.rosterSize, 2)
})

test('lượt chờ duyệt tự luận chưa có điểm cuối nên không vào trung vị', () => {
  const pending = attempt({ score: 2, gradingStatus: 'pending_review', pendingEssays: 3 })
  const summary = summarize([student('an')], [pending], NONE)
  assert.equal(summary.medianScore, null)
  assert.equal(summary.accuracy, null)
  assert.equal(summary.pendingAttempts, 1)
  assert.equal(summary.pendingEssays, 3)
})

test('không có dữ liệu thì là null, không phải 0', () => {
  const summary = summarize([], [], NONE)
  assert.equal(summary.medianScore, null)
  assert.equal(summary.accuracy, null)
  assert.equal(median([]), null)
  assert.equal(formatScore(null), '—')
  assert.equal(formatScore(6.25), '6,3')
})

test('kỳ 7 ngày gồm hôm nay và 6 ngày trước, tính theo giờ Việt Nam', () => {
  const { current, previous } = periodWindow('7d', NOW)
  assert.equal(new Date(current.from as number).toISOString(), '2026-12-16T17:00:00.000Z')
  assert.equal(new Date(current.to).toISOString(), '2026-12-23T17:00:00.000Z')
  assert.equal(previous?.to, current.from, 'kỳ trước nối liền kỳ này, không chồng không hở')

  const firstMinute = attempt({ submittedAt: '2026-12-17T00:00:00+07:00' })
  const minuteBefore = attempt({ submittedAt: '2026-12-16T23:59:59+07:00' })
  const inside = attemptsInWindow([firstMinute, minuteBefore], current)
  assert.deepEqual(inside.map((item) => item.id), [firstMinute.id])
})

test('kỳ được lọc theo lúc NỘP, lượt dở thì theo lúc bắt đầu', () => {
  const { current } = periodWindow('7d', NOW)
  const startedLongAgo = attempt({ startedAt: '2026-11-01T00:00:00Z', submittedAt: '2026-12-22T00:00:00Z' })
  const openOld = attempt({ status: 'in_progress', startedAt: '2026-11-01T00:00:00Z', submittedAt: null })
  assert.deepEqual(attemptsInWindow([startedLongAgo, openOld], current).map((item) => item.id), [startedLongAgo.id])
})

test('nhịp làm bài: tổng các cột bằng tổng số lượt nộp của kỳ, ngày không ai làm vẫn có cột 0', () => {
  const list = [
    attempt({ submittedAt: '2026-12-22T23:30:00+07:00', mode: 'practice' }),
    attempt({ submittedAt: '2026-12-23T00:30:00+07:00', studentId: 'binh' }),
    attempt({ submittedAt: '2026-12-01T08:00:00+07:00' }),
    attempt({ status: 'in_progress', submittedAt: null, startedAt: '2026-12-23T08:00:00+07:00' }),
  ]
  const week = activityBuckets(list, NONE, '7d', NOW)
  assert.equal(week.length, 7)
  assert.deepEqual(week.map((bucket) => bucket.submissions), [0, 0, 0, 0, 0, 1, 1])
  assert.equal(week[6].label, 'Thứ Tư, 23/12/2026')
  assert.equal(week[5].practice, 1)

  const twelveWeeks = activityBuckets(list, NONE, '12w', NOW)
  assert.equal(twelveWeeks.length, 12)
  assert.equal(twelveWeeks[11].label, '17/12 – 23/12')
  assert.equal(twelveWeeks.reduce((sum, bucket) => sum + bucket.submissions, 0), 3)
})

test('mọi thời gian: gom theo tháng, đi qua cuối năm và không thiếu tháng trống', () => {
  const list = [
    attempt({ submittedAt: '2025-11-30T23:00:00+07:00' }),
    attempt({ submittedAt: '2026-02-01T00:30:00+07:00' }),
  ]
  const months = activityBuckets(list, NONE, 'all', Date.parse('2026-02-10T00:00:00Z'))
  assert.deepEqual(months.map((bucket) => bucket.label), ['Tháng 11/2025', 'Tháng 12/2025', 'Tháng 1/2026', 'Tháng 2/2026'])
  assert.deepEqual(months.map((bucket) => bucket.submissions), [1, 0, 0, 1])
})

test('phổ điểm: điểm 10 nằm ở khoảng cuối, điểm nguyên thuộc khoảng bắt đầu bằng nó', () => {
  const bins = scoreDistribution([0, 5, 9, 10])
  assert.equal(bins.length, 10)
  assert.equal(bins[0].count, 1)
  assert.equal(bins[5].count, 1)
  assert.equal(bins[9].count, 2)
})

test('câu Đúng/Sai đúng 3/4 ý tính điểm từng phần, câu chưa chấm không tính là sai', () => {
  const rows = typeRows(
    [
      { attemptId: 'x', questionId: 'q1', type: 'true_false', credit: 0.5, answered: true },
      { attemptId: 'x', questionId: 'q2', type: 'true_false', credit: 1, answered: true },
      { attemptId: 'x', questionId: 'q3', type: 'essay', credit: null, answered: true },
      { attemptId: 'x', questionId: 'q4', type: 'multiple_choice', credit: 0, answered: false },
    ],
    NONE
  )
  assert.deepEqual(rows.map((row) => row.type), ['multiple_choice', 'true_false', 'essay'])
  assert.equal(rows[1].credit, 0.75)
  assert.equal(rows[2].credit, null)
  assert.equal(rows[0].skippedShare, 1)
})

test('chương yếu nhất đứng đầu, chương ít dữ liệu xếp sau dù mức đạt thấp hơn', () => {
  const topicOf = new Map<string, { id: string; name: string }>()
  const answers: StatsAnswer[] = []
  const add = (topic: string, count: number, credit: number) => {
    for (let index = 0; index < count; index += 1) {
      const questionId = `${topic}-${index}`
      topicOf.set(questionId, { id: topic, name: topic })
      answers.push({ attemptId: 'x', questionId, type: 'multiple_choice', credit, answered: true })
    }
  }
  add('khá', 12, 0.8)
  add('yếu', 12, 0.3)
  add('ít', 3, 0)
  answers.push({ attemptId: 'x', questionId: 'không-phân-loại', type: 'multiple_choice', credit: 0, answered: true })
  const rows = topicRows(answers, NONE, new Map([['x', 'an']]), topicOf)
  assert.deepEqual(rows.map((row) => row.name), ['yếu', 'khá', 'ít'])
  assert.deepEqual(rows.map((row) => row.enough), [true, true, false])
  assert.equal(rows[0].students, 1)
})

test('câu nhiều em sai: mỗi em tính một lần (lần gần nhất), dưới 3 em thì không xếp hạng', () => {
  const an1 = attempt({ studentId: 'an', submittedAt: '2026-12-01T00:00:00Z' })
  const an2 = attempt({ studentId: 'an', submittedAt: '2026-12-02T00:00:00Z' })
  const binh = attempt({ studentId: 'binh' })
  const chi = attempt({ studentId: 'chi' })
  const attempts = [an1, an2, binh, chi]
  const answers = [
    // An sai lần đầu, đúng lần sau: không còn là "em làm sai".
    ...answersFor(an1.id, [0, 0]),
    ...answersFor(an2.id, [1, 0]),
    ...answersFor(binh.id, [0]),
    ...answersFor(chi.id, [0]),
  ]
  const rows = hardestQuestions(answers, NONE, attempts)
  assert.equal(rows.length, 1, 'q2 chỉ có một em làm')
  assert.equal(rows[0].questionId, 'q1')
  assert.equal(rows[0].students, 3)
  assert.equal(rows[0].missed, 2)
})

test('bảng theo đề: chỉ hiện đề có người làm, tỉ lệ đạt để trống khi đề không đặt điểm đạt', () => {
  const exam = (id: string, passingScore: number | null): StatsExam => ({
    id,
    title: id,
    mode: 'simulation',
    grade: 12,
    durationMinutes: 90,
    passingScore,
    isPublished: true,
    createdAt: null,
  })
  const rows = examRows(
    [exam('e1', 5), exam('e2', null), exam('chưa-ai-làm', 5)],
    [attempt({ score: 4 }), attempt({ score: 7, studentId: 'binh' }), attempt({ examId: 'e2' })],
    NONE
  )
  assert.equal(rows.length, 2)
  const first = rows.find((row) => row.exam.id === 'e1')
  assert.equal(first?.passShare, 0.5)
  assert.equal(first?.students, 2)
  assert.equal(first?.medianScore, 5.5)
  assert.equal(first?.lowestScore, 4)
  assert.equal(rows.find((row) => row.exam.id === 'e2')?.passShare, null)

  // 20261225: cùng một đề, lượt Ôn tập đứng dòng riêng và không kéo điểm Thi thử lên.
  const both = examRows(
    [exam('e1', 5)],
    [attempt({ score: 4 }), attempt({ score: 10, mode: 'practice' })],
    NONE
  )
  assert.equal(both.length, 2)
  assert.equal(both.find((row) => row.mode === 'simulation')?.medianScore, 4)
  assert.equal(both.find((row) => row.mode === 'practice')?.medianScore, 10)
})

test('xếp nhóm học sinh nói đúng lý do', () => {
  const blankAttempt = attempt({ studentId: 'trang', score: 0 })
  const old = attempt({ studentId: 'vang', submittedAt: '2026-10-01T00:00:00Z' })
  const inPeriod = [
    attempt({ studentId: 'yeu', score: 3 }),
    attempt({ studentId: 'gioi', score: 9 }),
    attempt({ studentId: 'gioi', score: 8.5 }),
    attempt({ studentId: 'mot-lan', score: 9 }),
    attempt({ studentId: 'cho', gradingStatus: 'pending_review' }),
    blankAttempt,
  ]
  const rows = studentRows(
    ['yeu', 'gioi', 'mot-lan', 'cho', 'trang', 'vang', 'moi'].map((id) => student(id)),
    inPeriod,
    [...inPeriod, old],
    new Set([blankAttempt.id])
  )
  const of = (id: string) => rows.find((row) => row.student.id === id)
  assert.equal(of('yeu')?.standing, 'needs_support')
  assert.equal(of('gioi')?.standing, 'standout')
  assert.equal(of('mot-lan')?.standing, 'stable', 'một lượt chưa đủ để gọi là nổi bật')
  assert.equal(of('cho')?.standing, 'unclear')
  assert.equal(of('trang')?.reason, 'Nộp bài trắng')
  assert.equal(of('vang')?.reason, 'Không nộp bài nào trong kỳ')
  assert.equal(of('vang')?.latestAttemptId, old.id, 'lần cuối tính mọi thời gian')
  assert.equal(of('moi')?.reason, 'Chưa từng làm bài')
  assert.equal(rows[0].standing, 'needs_support', 'em cần hỗ trợ đứng đầu bảng')
})

test('bài tập về nhà: giao cả lớp lẫn từng em chỉ đếm một lần, quá hạn chỉ tính em chưa nộp', () => {
  const students = [student('an'), student('binh'), student('chi', 'c2')]
  const [row, ...rest] = homeworkRows(
    [
      { id: 'h1', homeworkId: 'hw', title: 'Bài 1', deadline: '2026-12-20T00:00:00Z', createdAt: null },
      { id: 'h2', homeworkId: 'hw', title: 'Giao cho người ngoài phạm vi', deadline: null, createdAt: null },
    ],
    [
      { assignmentId: 'h1', classId: 'c1', studentId: null },
      { assignmentId: 'h1', classId: null, studentId: 'an' },
      { assignmentId: 'h2', classId: null, studentId: 'người-lạ' },
    ],
    [
      { assignmentId: 'h1', studentId: 'an', status: 'submitted', score: 7, submittedAt: null },
      { assignmentId: 'h1', studentId: 'binh', status: 'in_progress', score: null, submittedAt: null },
      { assignmentId: 'h1', studentId: 'chi', status: 'submitted', score: 1, submittedAt: null },
    ],
    students,
    NOW
  )
  assert.equal(rest.length, 0)
  assert.equal(row.assigned, 2)
  assert.equal(row.started, 2)
  assert.equal(row.submitted, 1)
  assert.equal(row.overdue, 1)
  assert.equal(row.medianScore, 7, 'em ngoài danh sách giao không lọt vào điểm')
  assert.deepEqual(row.missing.map((item) => item.id), ['binh'])
  assert.equal(row.awaitingGrading, 0)
})

test('bài tập có câu tự luận chưa chấm: đã nộp, chưa có điểm, không kéo trung vị về 0', () => {
  const [row] = homeworkRows(
    [{ id: 'h1', homeworkId: 'hw', title: 'Bài 1', deadline: null, createdAt: null }],
    [{ assignmentId: 'h1', classId: 'c1', studentId: null }],
    [
      { assignmentId: 'h1', studentId: 'an', status: 'submitted', score: null, submittedAt: null },
      { assignmentId: 'h1', studentId: 'binh', status: 'graded', score: 8, submittedAt: null },
    ],
    [student('an'), student('binh'), student('chi')],
    NOW
  )
  assert.equal(row.submitted, 2)
  assert.equal(row.awaitingGrading, 1)
  assert.equal(row.medianScore, 8)
  assert.deepEqual(row.missing.map((item) => item.id), ['chi'])
})
