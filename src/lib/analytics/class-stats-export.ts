/** Cột của các bảng xuất ra Excel/CSV, dùng chung cho Thống kê và Báo cáo. */

import type { ExportColumn } from '@/lib/export/table-export'
import type {
  ExamStatsRow,
  HomeworkRow,
  StatsAttempt,
  StatsExam,
  StatsStudent,
  StudentStatsRow,
} from './class-stats'

const round = (value: number | null, digits = 2) =>
  value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits
const percent = (share: number | null) => (share === null ? null : Math.round(share * 100))

export function formatVnDateTime(value: string | number | null): string | null {
  if (value === null) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' })
}

const modeLabel = (mode: StatsExam['mode']) => (mode === 'simulation' ? 'Thi thử' : 'Ôn tập')

export interface AttemptExportRow {
  attempt: StatsAttempt
  student: StatsStudent
  exam: StatsExam
  blank: boolean
}

export function attemptNote({ attempt, blank }: Pick<AttemptExportRow, 'attempt' | 'blank'>): string | null {
  if (blank) return 'Bỏ trắng'
  if (attempt.gradingStatus === 'pending_review') return `Chờ duyệt ${attempt.pendingEssays || ''} câu tự luận`.replace('  ', ' ')
  if (attempt.gradingStatus === 'failed') return 'Chấm lỗi'
  return null
}

export const attemptColumns: ExportColumn<AttemptExportRow>[] = [
  { header: 'Họ tên', value: (row) => row.student.name, width: 26 },
  { header: 'Lớp', value: (row) => row.student.className, width: 14 },
  { header: 'Email', value: (row) => row.student.email, width: 28 },
  { header: 'Đề', value: (row) => row.exam.title, width: 40 },
  { header: 'Loại', value: (row) => modeLabel(row.exam.mode), width: 10 },
  { header: 'Điểm', value: (row) => round(row.attempt.score), width: 8 },
  { header: 'Số câu đúng', value: (row) => row.attempt.correctAnswers, width: 12 },
  { header: 'Tổng số câu', value: (row) => row.attempt.totalQuestions, width: 12 },
  { header: 'Nộp lúc', value: (row) => formatVnDateTime(row.attempt.submittedAt), width: 18 },
  { header: 'Ghi chú', value: (row) => attemptNote(row), width: 26 },
]

export function studentColumns(standingLabel: (row: StudentStatsRow) => string): ExportColumn<StudentStatsRow>[] {
  return [
    { header: 'Họ tên', value: (row) => row.student.name, width: 26 },
    { header: 'Lớp', value: (row) => row.student.className, width: 14 },
    { header: 'Email', value: (row) => row.student.email, width: 28 },
    { header: 'Lượt nộp', value: (row) => row.submissions, width: 10 },
    { header: 'Bỏ trắng', value: (row) => row.blank, width: 10 },
    { header: 'Chưa nộp xong', value: (row) => row.unfinished, width: 14 },
    { header: 'Điểm trung vị', value: (row) => round(row.medianScore), width: 13 },
    { header: 'Câu đúng (%)', value: (row) => percent(row.accuracy), width: 13 },
    { header: 'Nhóm', value: standingLabel, width: 14 },
    { header: 'Lý do', value: (row) => row.reason, width: 30 },
    { header: 'Làm bài gần nhất', value: (row) => formatVnDateTime(row.lastAt), width: 18 },
  ]
}

export const examColumns: ExportColumn<ExamStatsRow>[] = [
  { header: 'Đề', value: (row) => row.exam.title, width: 40 },
  { header: 'Loại', value: (row) => modeLabel(row.exam.mode), width: 10 },
  { header: 'Khối', value: (row) => row.exam.grade, width: 7 },
  { header: 'Thời gian (phút)', value: (row) => row.exam.durationMinutes, width: 15 },
  { header: 'Số em nộp', value: (row) => row.students, width: 11 },
  { header: 'Lượt nộp', value: (row) => row.submissions, width: 10 },
  { header: 'Bỏ trắng', value: (row) => row.blank, width: 10 },
  { header: 'Điểm trung vị', value: (row) => round(row.medianScore), width: 13 },
  { header: 'Cao nhất', value: (row) => round(row.bestScore), width: 10 },
  { header: 'Thấp nhất', value: (row) => round(row.lowestScore), width: 10 },
  { header: 'Tỉ lệ đạt (%)', value: (row) => percent(row.passShare), width: 13 },
  { header: 'Câu đúng (%)', value: (row) => percent(row.accuracy), width: 13 },
  { header: 'Chờ duyệt', value: (row) => row.pendingAttempts, width: 10 },
]

export const homeworkColumns: ExportColumn<HomeworkRow>[] = [
  { header: 'Bài tập', value: (row) => row.assignment.title, width: 40 },
  { header: 'Hạn nộp', value: (row) => formatVnDateTime(row.assignment.deadline), width: 18 },
  { header: 'Số em được giao', value: (row) => row.assigned, width: 16 },
  { header: 'Đã bắt đầu', value: (row) => row.started, width: 11 },
  { header: 'Đã nộp', value: (row) => row.submitted, width: 9 },
  { header: 'Quá hạn chưa nộp', value: (row) => row.overdue, width: 17 },
  { header: 'Chờ chấm tự luận', value: (row) => row.awaitingGrading, width: 16 },
  { header: 'Điểm trung vị', value: (row) => round(row.medianScore), width: 13 },
  { header: 'Em chưa nộp', value: (row) => row.missing.map((student) => student.name).join('; '), width: 60 },
]
