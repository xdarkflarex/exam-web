/**
 * Kết quả ÔN TẬP theo từng đề: em nào đã làm, đúng bao nhiêu câu, làm mấy lần,
 * đang làm dở tới đâu, em nào trong lớp chưa làm.
 *
 * VÌ SAO CẦN TRANG RIÊNG: số liệu ôn tập đang có ở hai chỗ, và cả hai đều không
 * trả lời được câu "đề này em X đúng mấy câu":
 *   - `/admin/students/[id]` gộp MỌI đề ôn tập của một em thành một độ chính xác.
 *   - `/admin/analytics` gộp MỌI em của một đề thành số người nộp + điểm trung vị.
 * Câu hỏi của giáo viên nằm ở giao điểm: một đề × từng em.
 *
 * NGUỒN SỐ: `exam_attempts`. `submit_practice_attempt` (`20260806`) ghi
 * `total_questions` = số câu của đề và `correct_answers` = số câu ĐÚNG HOÀN
 * TOÀN — câu Đúng/Sai chỉ tính khi đúng cả 4 ý, đúng 3/4 ý vẫn có điểm thành
 * phần nhưng không vào số câu đúng. Trang phải nói rõ điều đó, nếu không giáo
 * viên sẽ thấy "đúng 5/10 câu" mà điểm lại 6,5 và nghĩ hệ thống chấm sai.
 *
 * Đề ôn tập cho làm lại tuỳ ý (`20260906`), nên một em có thể có nhiều lượt:
 * hiện lần GẦN NHẤT (em đang ở đâu), lần TỐT NHẤT, và chuỗi các lần (em có
 * tiến bộ qua từng lần không — đó là toàn bộ ý nghĩa của ôn tập).
 */

export interface PracticeAttemptRow {
  id: string
  exam_id: string
  student_id: string
  status: string | null
  score: number | null
  total_questions: number | null
  correct_answers: number | null
  start_time: string | null
  submit_time: string | null
}

export interface AttemptResult {
  attemptId: string
  correct: number
  total: number
  /** Thang 10, có thể `null` với lượt cũ chưa chấm. */
  score: number | null
  submittedAt: string | null
}

export interface StudentPracticeSummary {
  studentId: string
  /** Các lượt đã nộp, CŨ → MỚI. */
  history: AttemptResult[]
  latest: AttemptResult | null
  best: AttemptResult | null
  /** Lượt đang làm dở (nếu có). `answered` đếm từ bản nháp tự lưu. */
  inProgress: { attemptId: string; answered: number; total: number | null; startedAt: string | null } | null
}

export interface ExamPracticeOverview {
  examId: string
  /** Số em đã nộp ít nhất một lượt. */
  studentsSubmitted: number
  /** Tổng số lượt đã nộp. */
  submissions: number
  /** Số em đang có lượt làm dở. */
  inProgress: number
  /** Tỉ lệ câu đúng trung bình của LẦN GẦN NHẤT mỗi em, 0..1; `null` khi chưa ai nộp. */
  averageLatestRate: number | null
  /** Lần nộp gần nhất của cả đề — để xếp đề nào đang được làm. */
  lastSubmittedAt: string | null
}

export function isSubmitted(status: string | null | undefined): boolean {
  return status === 'submitted' || status === 'graded'
}

function toResult(row: PracticeAttemptRow): AttemptResult {
  return {
    attemptId: row.id,
    correct: Math.max(0, row.correct_answers ?? 0),
    total: Math.max(0, row.total_questions ?? 0),
    score: typeof row.score === 'number' ? row.score : null,
    submittedAt: row.submit_time,
  }
}

function time(value: string | null | undefined): number {
  const parsed = value ? Date.parse(value) : Number.NaN
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * "Tốt nhất" so theo TỈ LỆ đúng, hoà thì theo điểm, hoà nữa thì lấy lần mới hơn.
 *
 * So theo số câu đúng tuyệt đối là sai khi đề bị sửa giữa chừng (thêm/bớt
 * câu): 8/12 không tốt hơn 7/8.
 */
function better(a: AttemptResult, b: AttemptResult): AttemptResult {
  const rateA = a.total > 0 ? a.correct / a.total : 0
  const rateB = b.total > 0 ? b.correct / b.total : 0
  if (rateA !== rateB) return rateA > rateB ? a : b
  if ((a.score ?? -1) !== (b.score ?? -1)) return (a.score ?? -1) > (b.score ?? -1) ? a : b
  return time(a.submittedAt) >= time(b.submittedAt) ? a : b
}

/**
 * Gom lượt làm của MỘT đề thành một dòng cho mỗi em.
 *
 * `answeredCounts`: attemptId → số câu đã trả lời, cho lượt đang làm dở (đọc
 * từ `student_answers` mà PracticeRunner tự lưu). Thiếu thì coi là 0.
 */
export function summarizeExamAttempts(
  examId: string,
  attempts: readonly PracticeAttemptRow[],
  answeredCounts: ReadonlyMap<string, number> = new Map()
): StudentPracticeSummary[] {
  const byStudent = new Map<string, PracticeAttemptRow[]>()
  for (const row of attempts) {
    if (row.exam_id !== examId) continue
    const list = byStudent.get(row.student_id) ?? []
    list.push(row)
    byStudent.set(row.student_id, list)
  }

  const summaries: StudentPracticeSummary[] = []
  for (const [studentId, rows] of byStudent) {
    const history = rows
      .filter((row) => isSubmitted(row.status))
      .map(toResult)
      .sort((a, b) => time(a.submittedAt) - time(b.submittedAt))

    // Lượt dở mới nhất. Bình thường chỉ có một (`start_exam_attempt` trả lại
    // lượt dở đang mở thay vì tạo mới), nhưng dữ liệu cũ có thể có nhiều.
    const open = rows
      .filter((row) => row.status === 'in_progress')
      .sort((a, b) => time(b.start_time) - time(a.start_time))[0]

    summaries.push({
      studentId,
      history,
      latest: history.at(-1) ?? null,
      best: history.length ? history.reduce(better) : null,
      inProgress: open
        ? {
            attemptId: open.id,
            answered: answeredCounts.get(open.id) ?? 0,
            total: open.total_questions,
            startedAt: open.start_time,
          }
        : null,
    })
  }
  return summaries
}

export function examOverview(
  examId: string,
  attempts: readonly PracticeAttemptRow[]
): ExamPracticeOverview {
  const summaries = summarizeExamAttempts(examId, attempts)
  const latestRates = summaries
    .map((summary) => summary.latest)
    .filter((latest): latest is AttemptResult => Boolean(latest && latest.total > 0))
    .map((latest) => latest.correct / latest.total)

  const lastSubmittedAt = summaries
    .flatMap((summary) => summary.history.map((item) => item.submittedAt))
    .filter((value): value is string => Boolean(value))
    .sort((a, b) => time(b) - time(a))[0] ?? null

  return {
    examId,
    studentsSubmitted: summaries.filter((summary) => summary.history.length > 0).length,
    submissions: summaries.reduce((sum, summary) => sum + summary.history.length, 0),
    inProgress: summaries.filter((summary) => summary.inProgress).length,
    averageLatestRate: latestRates.length
      ? latestRates.reduce((sum, rate) => sum + rate, 0) / latestRates.length
      : null,
    lastSubmittedAt,
  }
}

export type PracticeSort = 'score-desc' | 'score-asc' | 'recent' | 'name'

export interface StudentRowInput {
  id: string
  name: string
  summary: StudentPracticeSummary | null
}

/**
 * So tên theo kiểu danh sách lớp Việt Nam: theo TÊN (chữ cuối) trước, rồi họ
 * và tên đệm. Sắp theo chuỗi đầy đủ thì mọi em họ Nguyễn dồn thành một cục, và
 * không giáo viên nào tìm tên học sinh theo họ.
 */
export function compareVietnameseNames(a: string, b: string): number {
  const split = (name: string): [string, string] => {
    const parts = name.trim().split(/\s+/)
    const given = parts.pop() ?? ''
    return [given, parts.join(' ')]
  }
  const [givenA, restA] = split(a)
  const [givenB, restB] = split(b)
  return givenA.localeCompare(givenB, 'vi') || restA.localeCompare(restB, 'vi')
}

/**
 * Thứ tự dòng trong bảng. Ba nhóm luôn đi theo thứ tự: đã nộp → đang làm dở →
 * chưa làm. Trộn "chưa làm" lẫn vào giữa là giấu đúng những em giáo viên cần
 * nhắc nhất.
 *
 * Sắp theo điểm dùng điểm LẦN GẦN NHẤT — đúng con số trang hiện to nhất, nên
 * thứ tự khớp với cái người đọc thấy. Em đã nộp mà lượt đó không có điểm
 * (lượt cũ chưa chấm) xuống cuối nhóm ở cả hai chiều: "chưa có điểm" không
 * phải điểm 0.
 */
export function sortStudentRows(rows: readonly StudentRowInput[], sort: PracticeSort): StudentRowInput[] {
  const group = (row: StudentRowInput) =>
    row.summary?.latest ? 0 : row.summary?.inProgress ? 1 : 2
  const score = (row: StudentRowInput) => row.summary?.latest?.score ?? null
  return [...rows].sort((a, b) => {
    const byGroup = group(a) - group(b)
    if (byGroup !== 0) return byGroup
    if (sort === 'recent') {
      const diff = time(b.summary?.latest?.submittedAt) - time(a.summary?.latest?.submittedAt)
      if (diff !== 0) return diff
    }
    if (sort === 'score-desc' || sort === 'score-asc') {
      const scoreA = score(a)
      const scoreB = score(b)
      if (scoreA === null && scoreB !== null) return 1
      if (scoreB === null && scoreA !== null) return -1
      if (scoreA !== null && scoreB !== null && scoreA !== scoreB) {
        return sort === 'score-desc' ? scoreB - scoreA : scoreA - scoreB
      }
    }
    return compareVietnameseNames(a.name, b.name)
  })
}

/** `7/10` → `70%`. */
export function formatRate(correct: number, total: number): string {
  return total > 0 ? `${Math.round((correct / total) * 100)}%` : '–'
}

/**
 * Điểm thang 10 kiểu Việt Nam: dấu phẩy, ít nhất một chữ số thập phân để cột
 * điểm thẳng hàng (`8,0` cạnh `6,67`), tối đa hai như RPC làm tròn.
 */
export function formatScore(score: number | null | undefined): string {
  if (typeof score !== 'number' || !Number.isFinite(score)) return '–'
  return score.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 2 })
}

// ─────────────────────────────────────────────── một em, một đề: trạng thái

export type StudentStatus = 'submitted' | 'in_progress' | 'not_started'

/**
 * Đã nộp ít nhất một lượt là "đã nộp", kể cả khi em đang mở thêm một lượt làm
 * lại — với giáo viên, câu hỏi là "em có điểm chưa", và em đã có.
 */
export function studentStatus(summary: StudentPracticeSummary | null | undefined): StudentStatus {
  if (summary?.latest) return 'submitted'
  if (summary?.inProgress) return 'in_progress'
  return 'not_started'
}

// ─────────────────────────────────────────────────────────── mức điểm

export type ScoreBandKey = 'gioi' | 'kha' | 'trung-binh' | 'yeu'

export interface ScoreBand {
  key: ScoreBandKey
  label: string
  /** Khoảng điểm viết cho người đọc, thang 10. */
  range: string
  /** Cận dưới, tính cả cận. */
  min: number
}

/**
 * Bốn mức quen thuộc với giáo viên phổ thông, mốc 8 / 6,5 / 5. Thứ tự là thứ
 * tự đọc, cao xuống thấp — đừng sắp lại theo số em.
 */
export const SCORE_BANDS: readonly ScoreBand[] = [
  { key: 'gioi', label: 'Giỏi', range: 'từ 8 điểm', min: 8 },
  { key: 'kha', label: 'Khá', range: '6,5 – dưới 8', min: 6.5 },
  { key: 'trung-binh', label: 'Trung bình', range: '5 – dưới 6,5', min: 5 },
  { key: 'yeu', label: 'Yếu', range: 'dưới 5', min: Number.NEGATIVE_INFINITY },
]

export function scoreBand(score: number | null | undefined): ScoreBandKey | null {
  if (typeof score !== 'number' || !Number.isFinite(score)) return null
  return SCORE_BANDS.find((band) => score >= band.min)?.key ?? null
}

// ─────────────────────────────────────────────── một lớp, một đề: tổng hợp

export interface RosterStudent {
  id: string
  name: string
}

/**
 * Mỗi em trong phạm vi đang xem một dòng, em chưa làm có `summary: null`.
 *
 * Em có lượt làm mà không nằm trong danh sách (hồ sơ không đọc được — RLS,
 * hoặc đã xoá) vẫn được giữ, mang tên `unknownName`: bỏ đi là làm bài nộp biến
 * mất khỏi trang.
 */
export function rosterRows(
  roster: readonly RosterStudent[],
  summaries: readonly StudentPracticeSummary[],
  unknownName = 'Không rõ tên'
): StudentRowInput[] {
  const bySummary = new Map(summaries.map((summary) => [summary.studentId, summary]))
  const rows: StudentRowInput[] = roster.map((student) => ({
    id: student.id,
    name: student.name,
    summary: bySummary.get(student.id) ?? null,
  }))
  const listed = new Set(roster.map((student) => student.id))
  for (const summary of summaries) {
    if (!listed.has(summary.studentId)) rows.push({ id: summary.studentId, name: unknownName, summary })
  }
  return rows
}

export interface RosterStats {
  /** Số em trong phạm vi đang xem (một lớp, "chưa xếp lớp", hay tất cả). */
  roster: number
  submitted: number
  /** Chỉ những em CHƯA nộp lượt nào mà đang có lượt dở — ba nhóm không chồng nhau. */
  inProgress: number
  notStarted: number
  /** Em đã nộp mà lần gần nhất có điểm: mẫu số của điểm trung bình và phân bố. */
  scored: number
  averageScore: number | null
  highestScore: number | null
  lowestScore: number | null
  bands: Record<ScoreBandKey, number>
}

/** Tổng hợp theo điểm LẦN GẦN NHẤT của mỗi em — em đang ở đâu, không phải em từng đạt gì. */
export function rosterStats(rows: readonly StudentRowInput[]): RosterStats {
  const bands: Record<ScoreBandKey, number> = { gioi: 0, kha: 0, 'trung-binh': 0, yeu: 0 }
  const counts: Record<StudentStatus, number> = { submitted: 0, in_progress: 0, not_started: 0 }
  const scores: number[] = []
  for (const row of rows) {
    const status = studentStatus(row.summary)
    counts[status] += 1
    if (status !== 'submitted') continue
    const score = row.summary?.latest?.score
    const band = scoreBand(score)
    if (band && typeof score === 'number') {
      bands[band] += 1
      scores.push(score)
    }
  }
  return {
    roster: rows.length,
    submitted: counts.submitted,
    inProgress: counts.in_progress,
    notStarted: counts.not_started,
    scored: scores.length,
    averageScore: scores.length ? scores.reduce((sum, value) => sum + value, 0) / scores.length : null,
    highestScore: scores.length ? Math.max(...scores) : null,
    lowestScore: scores.length ? Math.min(...scores) : null,
    bands,
  }
}

// ──────────────────────────────────────────────── đề nào hiện cho lớp nào

export interface ExamListItem {
  id: string
  grade: number | null
  created_at: string | null
}

/**
 * Tách đề thành hai nhóm cho một phạm vi:
 *   - `primary`: đề đúng khối của lớp, đề không ghi khối (`exams.grade` NULL là
 *     ĐỀ CHO MỌI LỚP — xem `AssessmentListPage`), và đề khác khối mà phạm vi đã
 *     có lượt làm (giấu nó là giấu bài em đã nộp).
 *   - `others`: phần còn lại, gấp lại cho gọn.
 * `grade` null (lớp chưa ghi khối, "chưa xếp lớp", "tất cả"): mọi đề là `primary`.
 *
 * Mỗi nhóm: đề có hoạt động gần nhất trong phạm vi lên đầu, đề chưa ai đụng
 * tới xếp theo ngày tạo mới nhất.
 */
export function arrangeExamsForScope<T extends ExamListItem>(
  exams: readonly T[],
  grade: number | null,
  lastActivity: ReadonlyMap<string, string | null>
): { primary: T[]; others: T[] } {
  const order = (a: T, b: T) => {
    const diff = time(lastActivity.get(b.id)) - time(lastActivity.get(a.id))
    if (diff !== 0) return diff
    return time(b.created_at) - time(a.created_at)
  }
  const primary: T[] = []
  const others: T[] = []
  for (const exam of exams) {
    const fits = grade === null || exam.grade === null || exam.grade === grade || Boolean(lastActivity.get(exam.id))
    ;(fits ? primary : others).push(exam)
  }
  return { primary: primary.sort(order), others: others.sort(order) }
}

/** Mốc hoạt động mới nhất của mỗi đề: lần nộp, hoặc lần mở đề với lượt đang dở. */
export function lastActivityByExam(attempts: readonly PracticeAttemptRow[]): Map<string, string | null> {
  const latest = new Map<string, string | null>()
  for (const attempt of attempts) {
    const moment = attempt.submit_time ?? attempt.start_time
    if (!moment) continue
    if (time(moment) > time(latest.get(attempt.exam_id))) latest.set(attempt.exam_id, moment)
  }
  return latest
}

// ────────────────────────────────────────────────── phạm vi lớp trên URL

export type ClassScope =
  | { kind: 'class'; classId: string }
  | { kind: 'unassigned' }
  | { kind: 'all' }

/** Giá trị `?lop=` cho hai phạm vi không phải lớp. Id lớp là UUID nên không va. */
export const SCOPE_PARAM_ALL = 'tat-ca'
export const SCOPE_PARAM_UNASSIGNED = 'chua-xep-lop'

export function scopeToParam(scope: ClassScope): string {
  if (scope.kind === 'class') return scope.classId
  return scope.kind === 'all' ? SCOPE_PARAM_ALL : SCOPE_PARAM_UNASSIGNED
}

/** `null` khi tham số trống hoặc trỏ tới lớp không còn (hay không được xem). */
export function parseScopeParam(value: string | null | undefined, classIds: ReadonlySet<string>): ClassScope | null {
  if (!value) return null
  if (value === SCOPE_PARAM_ALL) return { kind: 'all' }
  if (value === SCOPE_PARAM_UNASSIGNED) return { kind: 'unassigned' }
  return classIds.has(value) ? { kind: 'class', classId: value } : null
}

export function isInScope(classId: string | null | undefined, scope: ClassScope): boolean {
  if (scope.kind === 'all') return true
  if (scope.kind === 'unassigned') return !classId
  return classId === scope.classId
}
