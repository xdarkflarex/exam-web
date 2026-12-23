/**
 * Phần TÍNH của trang Thống kê (`/admin/analytics`), báo cáo và dải số ở trang
 * Tổng quan. Không đọc database ở đây: đọc nằm ở `class-stats-data.ts`.
 *
 * ĐỊNH NGHĨA (đổi ở đây thì đổi cả câu chú thích trên trang):
 *
 *   - Chế độ là của TỪNG LƯỢT (`exam_attempts.attempt_mode`, 20261225), không phải của đề:
 *     cùng một đề, lượt này có thể là Thi thử và lượt kia là Ôn tập.
 *   - Chỉ tính `simulation` (Thi thử) và `practice` (Ôn tập). Bài tập về nhà có
 *     thang đo khác nên có hàm riêng (`homeworkRows`) và KHÔNG bao giờ gộp vào
 *     các số của đề.
 *   - "Lượt nộp" = `status` là `submitted` hoặc `graded`. Giá trị `completed`
 *     không tồn tại ở cột này (trang báo cáo cũ lọc theo nó nên luôn rỗng).
 *   - Thời điểm của một lượt là lúc NỘP, không phải ngày tạo đề.
 *   - "Bỏ trắng" = trả lời không quá 10% số câu. Lượt như vậy không nói gì về
 *     năng lực, nên vẫn đếm là một lượt nộp nhưng đứng NGOÀI điểm trung vị, phổ
 *     điểm, tỉ lệ đúng và độ khó theo chương. Trước khi tách, hơn nửa số lượt
 *     thi thử là bỏ trắng và chúng kéo điểm trung vị của cả lớp về gần 0.
 *   - "Mức đạt" của một câu = điểm được / điểm tối đa, nên câu Đúng/Sai đúng 3/4
 *     ý không bị coi là sai hoàn toàn.
 *   - Ngày tính theo giờ Việt Nam (UTC+7, không có giờ mùa hè), để máy đặt múi
 *     giờ khác vẫn ra cùng một con số.
 */

export type StatsMode = 'simulation' | 'practice'
export type ModeFilter = 'all' | StatsMode
export type PeriodKey = '7d' | '30d' | '12w' | 'all'

export interface StatsStudent {
  id: string
  name: string
  email: string | null
  classId: string | null
  className: string | null
}

export interface StatsExam {
  id: string
  title: string
  mode: StatsMode
  grade: number | null
  durationMinutes: number | null
  passingScore: number | null
  isPublished: boolean
  createdAt: string | null
}

export interface StatsAttempt {
  id: string
  examId: string
  studentId: string
  mode: StatsMode
  status: string
  score: number | null
  gradingStatus: string | null
  pendingEssays: number
  totalQuestions: number
  correctAnswers: number
  startedAt: string | null
  submittedAt: string | null
}

export interface StatsAnswer {
  attemptId: string
  questionId: string
  type: string
  /** 0..1; `null` khi chưa chấm xong. */
  credit: number | null
  answered: boolean
}

const DAY_MS = 86_400_000
const VN_OFFSET_MS = 7 * 3_600_000

/** Trả lời không quá phần này của đề thì coi là bỏ trắng. */
export const BLANK_MAX_ANSWERED_SHARE = 0.1
/** Dưới số câu này thì mức đạt của một chương chưa nói lên điều gì. */
export const MIN_TOPIC_ANSWERS = 10
/** Một câu phải có ít nhất từng này em làm mới được gọi là câu khó chung. */
export const MIN_QUESTION_STUDENTS = 3
export const SUPPORT_BELOW = 5
export const STANDOUT_FROM = 8

// ── Thời gian ────────────────────────────────────────────────────────────────

/** Số thứ tự ngày theo giờ Việt Nam. */
export function vnDay(ms: number): number {
  return Math.floor((ms + VN_OFFSET_MS) / DAY_MS)
}

function dayStart(day: number): number {
  return day * DAY_MS - VN_OFFSET_MS
}

/** `Date` mà các hàm `getUTC*` trả về đúng ngày giờ Việt Nam. */
function vnDate(ms: number): Date {
  return new Date(ms + VN_OFFSET_MS)
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function dayMonth(day: number): string {
  const date = new Date(day * DAY_MS)
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}`
}

const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']

export function parseTime(value: string | null | undefined): number | null {
  if (!value) return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function attemptTime(attempt: Pick<StatsAttempt, 'startedAt' | 'submittedAt'>): number | null {
  return parseTime(attempt.submittedAt) ?? parseTime(attempt.startedAt)
}

export interface TimeWindow {
  /** `null` = từ đầu. */
  from: number | null
  /** Không gồm chính nó. */
  to: number
}

const PERIOD_DAYS: Record<Exclude<PeriodKey, 'all'>, number> = { '7d': 7, '30d': 30, '12w': 84 }

/** Kỳ đang xem và kỳ liền trước dài bằng đúng như vậy (để so sánh). */
export function periodWindow(
  period: PeriodKey,
  now: number
): { current: TimeWindow; previous: TimeWindow | null } {
  const to = dayStart(vnDay(now) + 1)
  if (period === 'all') return { current: { from: null, to }, previous: null }
  const from = to - PERIOD_DAYS[period] * DAY_MS
  return {
    current: { from, to },
    previous: { from: from - PERIOD_DAYS[period] * DAY_MS, to: from },
  }
}

export function inWindow(time: number | null, window: TimeWindow): boolean {
  if (time === null) return false
  return (window.from === null || time >= window.from) && time < window.to
}

export function attemptsInWindow(attempts: readonly StatsAttempt[], window: TimeWindow): StatsAttempt[] {
  return attempts.filter((attempt) => inWindow(attemptTime(attempt), window))
}

// ── Số học nhỏ ───────────────────────────────────────────────────────────────

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
}

function mean(values: readonly number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
}

export function formatScore(score: number | null): string {
  if (score === null) return '—'
  return (Math.round(score * 10) / 10).toLocaleString('vi-VN', { maximumFractionDigits: 1 })
}

export function formatShare(share: number | null): string {
  return share === null ? '—' : `${Math.round(share * 100)}%`
}

// ── Phân loại lượt làm ───────────────────────────────────────────────────────

export function isSubmittedStatus(status: string | null | undefined): boolean {
  return status === 'submitted' || status === 'graded'
}

/**
 * Các lượt đã nộp mà gần như không trả lời câu nào.
 *
 * Lượt không có dòng câu trả lời nào được tải về thì KHÔNG kết luận là bỏ
 * trắng: mọi lượt nộp đều sinh đủ dòng cho từng câu, nên "không có dòng nào"
 * nghĩa là không đọc được, không phải học sinh bỏ trắng.
 */
export function findBlankAttempts(
  attempts: readonly StatsAttempt[],
  answers: readonly StatsAnswer[]
): Set<string> {
  const counts = new Map<string, { rows: number; answered: number }>()
  for (const answer of answers) {
    const entry = counts.get(answer.attemptId) ?? { rows: 0, answered: 0 }
    entry.rows += 1
    if (answer.answered) entry.answered += 1
    counts.set(answer.attemptId, entry)
  }

  const blank = new Set<string>()
  for (const attempt of attempts) {
    if (!isSubmittedStatus(attempt.status)) continue
    const entry = counts.get(attempt.id)
    if (!entry) continue
    const total = Math.max(attempt.totalQuestions, entry.rows)
    if (entry.answered / total <= BLANK_MAX_ANSWERED_SHARE) blank.add(attempt.id)
  }
  return blank
}

/** Lượt có điểm CUỐI CÙNG và đủ bài làm để điểm đó có nghĩa. */
function finalScore(attempt: StatsAttempt, blank: ReadonlySet<string>): number | null {
  if (!isSubmittedStatus(attempt.status) || blank.has(attempt.id)) return null
  if (attempt.totalQuestions <= 0 || attempt.score === null) return null
  if (attempt.gradingStatus === 'pending_review' || attempt.gradingStatus === 'failed') return null
  return attempt.score
}

function accuracyOf(attempts: readonly StatsAttempt[], blank: ReadonlySet<string>): number | null {
  let correct = 0
  let total = 0
  for (const attempt of attempts) {
    if (!isSubmittedStatus(attempt.status) || blank.has(attempt.id)) continue
    // Còn câu tự luận chờ duyệt thì số câu đúng chưa phải số cuối cùng.
    if (attempt.gradingStatus === 'pending_review') continue
    correct += Math.max(0, attempt.correctAnswers)
    total += Math.max(0, attempt.totalQuestions)
  }
  return total > 0 ? correct / total : null
}

export function finalScores(attempts: readonly StatsAttempt[], blank: ReadonlySet<string>): number[] {
  return attempts
    .map((attempt) => finalScore(attempt, blank))
    .filter((score): score is number => score !== null)
}

// ── Dải số đầu trang ─────────────────────────────────────────────────────────

export interface StatsSummary {
  rosterSize: number
  /** Số em nộp ít nhất một lượt. */
  activeStudents: number
  submissions: number
  blank: number
  /** Số lượt có điểm cuối cùng, tức cỡ mẫu của điểm trung vị. */
  scored: number
  medianScore: number | null
  accuracy: number | null
  pendingAttempts: number
  pendingEssays: number
  /** Lượt mở ra mà chưa nộp (đang làm hoặc bỏ dở). */
  unfinished: number
}

export function summarize(
  students: readonly StatsStudent[],
  attempts: readonly StatsAttempt[],
  blank: ReadonlySet<string>
): StatsSummary {
  const submitted = attempts.filter((attempt) => isSubmittedStatus(attempt.status))
  const scores = finalScores(submitted, blank)
  const pending = submitted.filter((attempt) => attempt.gradingStatus === 'pending_review')
  return {
    rosterSize: students.length,
    activeStudents: new Set(submitted.map((attempt) => attempt.studentId)).size,
    submissions: submitted.length,
    blank: submitted.filter((attempt) => blank.has(attempt.id)).length,
    scored: scores.length,
    medianScore: median(scores),
    accuracy: accuracyOf(submitted, blank),
    pendingAttempts: pending.length,
    pendingEssays: pending.reduce((sum, attempt) => sum + attempt.pendingEssays, 0),
    unfinished: attempts.length - submitted.length,
  }
}

// ── Nhịp làm bài ─────────────────────────────────────────────────────────────

export interface ActivityBucket {
  key: string
  /** Nhãn ngắn dưới cột. */
  shortLabel: string
  /** Nhãn đầy đủ ở phần đọc số. */
  label: string
  submissions: number
  students: number
  simulation: number
  practice: number
  blank: number
  medianScore: number | null
}

interface BucketRange {
  key: string
  shortLabel: string
  label: string
  from: number
  to: number
}

function bucketRanges(period: PeriodKey, now: number, earliest: number | null): BucketRange[] {
  const today = vnDay(now)
  if (period === '7d' || period === '30d') {
    const days = PERIOD_DAYS[period]
    return Array.from({ length: days }, (_, index) => {
      const day = today - days + 1 + index
      const date = new Date(day * DAY_MS)
      return {
        key: `d${day}`,
        shortLabel: dayMonth(day),
        label: `${WEEKDAYS[date.getUTCDay()]}, ${dayMonth(day)}/${date.getUTCFullYear()}`,
        from: dayStart(day),
        to: dayStart(day + 1),
      }
    })
  }

  if (period === '12w') {
    // Tuần cuộn, kết thúc ở hôm nay: cột cuối luôn đủ 7 ngày nên không trông
    // như "tuần này tụt" chỉ vì mới thứ Ba.
    return Array.from({ length: 12 }, (_, index) => {
      const start = today - 7 * (12 - index) + 1
      return {
        key: `w${start}`,
        shortLabel: dayMonth(start),
        label: `${dayMonth(start)} – ${dayMonth(start + 6)}`,
        from: dayStart(start),
        to: dayStart(start + 7),
      }
    })
  }

  const end = vnDate(now)
  const start = vnDate(earliest ?? now)
  const ranges: BucketRange[] = []
  let year = start.getUTCFullYear()
  let month = start.getUTCMonth()
  while (year < end.getUTCFullYear() || (year === end.getUTCFullYear() && month <= end.getUTCMonth())) {
    const nextYear = month === 11 ? year + 1 : year
    const nextMonth = (month + 1) % 12
    ranges.push({
      key: `m${year}-${month + 1}`,
      shortLabel: `T${month + 1}`,
      label: `Tháng ${month + 1}/${year}`,
      from: Date.UTC(year, month, 1) - VN_OFFSET_MS,
      to: Date.UTC(nextYear, nextMonth, 1) - VN_OFFSET_MS,
    })
    year = nextYear
    month = nextMonth
  }
  return ranges
}

/** `attempts` đã được lọc theo lớp và loại đề; hàm này tự lọc theo kỳ. */
export function activityBuckets(
  attempts: readonly StatsAttempt[],
  blank: ReadonlySet<string>,
  period: PeriodKey,
  now: number
): ActivityBucket[] {
  const submitted = attempts
    .filter((attempt) => isSubmittedStatus(attempt.status))
    .map((attempt) => ({ attempt, time: attemptTime(attempt) }))
    .filter((item): item is { attempt: StatsAttempt; time: number } => item.time !== null && item.time <= now)
  const earliest = submitted.reduce<number | null>(
    (min, item) => (min === null || item.time < min ? item.time : min),
    null
  )

  return bucketRanges(period, now, earliest).map((range) => {
    const inside = submitted
      .filter((item) => item.time >= range.from && item.time < range.to)
      .map((item) => item.attempt)
    return {
      key: range.key,
      shortLabel: range.shortLabel,
      label: range.label,
      submissions: inside.length,
      students: new Set(inside.map((attempt) => attempt.studentId)).size,
      simulation: inside.filter((attempt) => attempt.mode === 'simulation').length,
      practice: inside.filter((attempt) => attempt.mode === 'practice').length,
      blank: inside.filter((attempt) => blank.has(attempt.id)).length,
      medianScore: median(finalScores(inside, blank)),
    }
  })
}

// ── Phổ điểm ─────────────────────────────────────────────────────────────────

export interface ScoreBin {
  key: string
  label: string
  count: number
}

/** Mười khoảng [0;1), [1;2)… và [9;10], điểm 10 nằm ở khoảng cuối. */
export function scoreDistribution(scores: readonly number[]): ScoreBin[] {
  const bins = Array.from({ length: 10 }, (_, index) => ({
    key: `s${index}`,
    label: `${index}–${index + 1}`,
    count: 0,
  }))
  for (const score of scores) {
    bins[Math.min(9, Math.max(0, Math.floor(score)))].count += 1
  }
  return bins
}

// ── Theo loại câu và theo chương ─────────────────────────────────────────────

const TYPE_LABELS: Record<string, string> = {
  multiple_choice: 'Trắc nghiệm',
  true_false: 'Đúng / Sai',
  short_answer: 'Trả lời ngắn',
  essay: 'Tự luận',
}
const TYPE_ORDER = ['multiple_choice', 'true_false', 'short_answer', 'essay']

export interface TypeRow {
  type: string
  label: string
  answers: number
  /** Trung bình mức đạt của các câu đã chấm, 0..1. */
  credit: number | null
  skippedShare: number
}

function measuredAnswers(answers: readonly StatsAnswer[], blank: ReadonlySet<string>): StatsAnswer[] {
  return answers.filter((answer) => !blank.has(answer.attemptId))
}

export function typeRows(answers: readonly StatsAnswer[], blank: ReadonlySet<string>): TypeRow[] {
  const groups = new Map<string, StatsAnswer[]>()
  for (const answer of measuredAnswers(answers, blank)) {
    const list = groups.get(answer.type) ?? []
    list.push(answer)
    groups.set(answer.type, list)
  }
  const rank = (type: string) => {
    const index = TYPE_ORDER.indexOf(type)
    return index === -1 ? TYPE_ORDER.length : index
  }
  return [...groups]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([type, list]) => ({
      type,
      label: TYPE_LABELS[type] ?? 'Loại khác',
      answers: list.length,
      credit: mean(list.map((answer) => answer.credit).filter((value): value is number => value !== null)),
      skippedShare: list.filter((answer) => !answer.answered).length / list.length,
    }))
}

export interface TopicRow {
  topicId: string
  name: string
  answers: number
  students: number
  credit: number
  enough: boolean
}

/**
 * Mức đạt theo chương, yếu nhất trước. Chương ít dữ liệu xếp sau cùng và mang
 * cờ `enough: false` thay vì bị giấu: giấu đi thì giáo viên tưởng chưa ai làm.
 */
export function topicRows(
  answers: readonly StatsAnswer[],
  blank: ReadonlySet<string>,
  studentOfAttempt: ReadonlyMap<string, string>,
  topicOfQuestion: ReadonlyMap<string, { id: string; name: string }>
): TopicRow[] {
  const groups = new Map<string, { name: string; credits: number[]; students: Set<string> }>()
  for (const answer of measuredAnswers(answers, blank)) {
    const topic = topicOfQuestion.get(answer.questionId)
    if (!topic || answer.credit === null) continue
    const group = groups.get(topic.id) ?? { name: topic.name, credits: [], students: new Set<string>() }
    group.credits.push(answer.credit)
    const student = studentOfAttempt.get(answer.attemptId)
    if (student) group.students.add(student)
    groups.set(topic.id, group)
  }
  return [...groups]
    .map(([topicId, group]) => ({
      topicId,
      name: group.name,
      answers: group.credits.length,
      students: group.students.size,
      credit: mean(group.credits) ?? 0,
      enough: group.credits.length >= MIN_TOPIC_ANSWERS,
    }))
    .sort(
      (a, b) =>
        Number(b.enough) - Number(a.enough) || a.credit - b.credit || b.answers - a.answers || a.name.localeCompare(b.name, 'vi')
    )
}

export interface HardQuestionRow {
  questionId: string
  type: string
  typeLabel: string
  students: number
  /** Số em chưa đạt trọn điểm ở câu này trong LẦN GẦN NHẤT của mình. */
  missed: number
  credit: number
}

/**
 * Câu nhiều em làm sai nhất, để chữa chung trên lớp.
 *
 * Mỗi em chỉ tính lần gần nhất: đề ôn tập cho làm lại tuỳ ý, một em làm sai một
 * câu sáu lần không phải là sáu em sai.
 */
export function hardestQuestions(
  answers: readonly StatsAnswer[],
  blank: ReadonlySet<string>,
  attempts: readonly StatsAttempt[],
  limit = 5
): HardQuestionRow[] {
  const attemptById = new Map(attempts.map((attempt) => [attempt.id, attempt]))
  const latest = new Map<string, Map<string, { time: number; answer: StatsAnswer }>>()
  for (const answer of measuredAnswers(answers, blank)) {
    if (answer.credit === null) continue
    const attempt = attemptById.get(answer.attemptId)
    if (!attempt) continue
    const time = attemptTime(attempt) ?? 0
    const byStudent = latest.get(answer.questionId) ?? new Map<string, { time: number; answer: StatsAnswer }>()
    const seen = byStudent.get(attempt.studentId)
    if (!seen || time >= seen.time) byStudent.set(attempt.studentId, { time, answer })
    latest.set(answer.questionId, byStudent)
  }

  const rows: HardQuestionRow[] = []
  for (const [questionId, byStudent] of latest) {
    if (byStudent.size < MIN_QUESTION_STUDENTS) continue
    const items = [...byStudent.values()].map((item) => item.answer)
    const missed = items.filter((answer) => (answer.credit ?? 0) < 1).length
    if (missed === 0) continue
    rows.push({
      questionId,
      type: items[0].type,
      typeLabel: TYPE_LABELS[items[0].type] ?? 'Loại khác',
      students: items.length,
      missed,
      credit: mean(items.map((answer) => answer.credit ?? 0)) ?? 0,
    })
  }
  return rows
    .sort((a, b) => a.credit - b.credit || b.students - a.students || a.questionId.localeCompare(b.questionId))
    .slice(0, limit)
}

// ── Theo đề ──────────────────────────────────────────────────────────────────

export interface ExamStatsRow {
  exam: StatsExam
  /**
   * Cách làm của các lượt trong dòng này. Từ `20261225` một đề thi làm được cả Thi thử lẫn
   * Ôn tập, nên một đề có thể chiếm HAI dòng: gộp lại thì điểm trung vị là số trộn giữa bài
   * có giờ và bài không giờ, không nói lên điều gì.
   */
  mode: StatsMode
  students: number
  submissions: number
  blank: number
  unfinished: number
  scored: number
  medianScore: number | null
  bestScore: number | null
  lowestScore: number | null
  /** Phần lượt có điểm đạt từ `passingScore` trở lên; `null` khi đề không đặt điểm đạt. */
  passShare: number | null
  accuracy: number | null
  pendingAttempts: number
  lastAt: number | null
}

export function examRows(
  exams: readonly StatsExam[],
  attempts: readonly StatsAttempt[],
  blank: ReadonlySet<string>
): ExamStatsRow[] {
  const examById = new Map(exams.map((exam) => [exam.id, exam]))
  const groups = new Map<string, { exam: StatsExam; mode: StatsMode; list: StatsAttempt[] }>()
  for (const attempt of attempts) {
    const exam = examById.get(attempt.examId)
    if (!exam) continue
    const key = `${exam.id}:${attempt.mode}`
    const group = groups.get(key) ?? { exam, mode: attempt.mode, list: [] }
    group.list.push(attempt)
    groups.set(key, group)
  }
  return [...groups.values()]
    .map(({ exam, mode, list }) => {
      const submitted = list.filter((attempt) => isSubmittedStatus(attempt.status))
      const scores = finalScores(submitted, blank)
      const passing = exam.passingScore
      return {
        exam,
        mode,
        students: new Set(submitted.map((attempt) => attempt.studentId)).size,
        submissions: submitted.length,
        blank: submitted.filter((attempt) => blank.has(attempt.id)).length,
        unfinished: list.length - submitted.length,
        scored: scores.length,
        medianScore: median(scores),
        bestScore: scores.length ? Math.max(...scores) : null,
        lowestScore: scores.length ? Math.min(...scores) : null,
        passShare:
          passing === null || scores.length === 0
            ? null
            : scores.filter((score) => score >= passing).length / scores.length,
        accuracy: accuracyOf(submitted, blank),
        pendingAttempts: submitted.filter((attempt) => attempt.gradingStatus === 'pending_review').length,
        lastAt: list.reduce<number | null>((max, attempt) => {
          const time = attemptTime(attempt)
          return time !== null && (max === null || time > max) ? time : max
        }, null),
      }
    })
    .sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0))
}

// ── Theo học sinh ────────────────────────────────────────────────────────────

export type Standing = 'needs_support' | 'inactive' | 'unclear' | 'stable' | 'standout'

export interface StudentStatsRow {
  student: StatsStudent
  submissions: number
  blank: number
  unfinished: number
  medianScore: number | null
  accuracy: number | null
  pendingAttempts: number
  /** Điểm các lượt có nghĩa trong kỳ, CŨ → MỚI. */
  trail: number[]
  standing: Standing
  /** Vì sao xếp như vậy, viết cho giáo viên đọc. */
  reason: string
  /** Lần làm bài gần nhất, tính MỌI thời gian (không chỉ trong kỳ). */
  lastAt: number | null
  latestAttemptId: string | null
}

const STANDING_ORDER: Record<Standing, number> = {
  needs_support: 0,
  inactive: 1,
  unclear: 2,
  stable: 3,
  standout: 4,
}

/**
 * `periodAttempts` là các lượt trong kỳ; `allAttempts` là mọi lượt cùng bộ lọc
 * lớp/loại đề, chỉ dùng để biết em làm bài lần cuối khi nào.
 */
export function studentRows(
  students: readonly StatsStudent[],
  periodAttempts: readonly StatsAttempt[],
  allAttempts: readonly StatsAttempt[],
  blank: ReadonlySet<string>
): StudentStatsRow[] {
  const inPeriod = groupByStudent(periodAttempts)
  const ever = groupByStudent(allAttempts)

  return students
    .map((student) => {
      const list = inPeriod.get(student.id) ?? []
      const submitted = list
        .filter((attempt) => isSubmittedStatus(attempt.status))
        .sort((a, b) => (attemptTime(a) ?? 0) - (attemptTime(b) ?? 0))
      const trail = finalScores(submitted, blank)
      const blankCount = submitted.filter((attempt) => blank.has(attempt.id)).length
      const pendingAttempts = submitted.filter((attempt) => attempt.gradingStatus === 'pending_review').length
      const medianScore = median(trail)
      const unfinished = list.length - submitted.length

      const last = (ever.get(student.id) ?? []).reduce<{ time: number; id: string } | null>((best, attempt) => {
        const time = attemptTime(attempt)
        return time !== null && (!best || time > best.time) ? { time, id: attempt.id } : best
      }, null)

      let standing: Standing
      let reason: string
      if (submitted.length === 0) {
        standing = 'inactive'
        reason = unfinished > 0 ? 'Mở đề nhưng chưa nộp' : last ? 'Không nộp bài nào trong kỳ' : 'Chưa từng làm bài'
      } else if (blankCount === submitted.length) {
        standing = 'needs_support'
        reason = blankCount > 1 ? `Cả ${blankCount} lượt đều bỏ trắng` : 'Nộp bài trắng'
      } else if (medianScore === null) {
        standing = 'unclear'
        reason = pendingAttempts > 0 ? 'Đang chờ duyệt tự luận' : 'Chưa có điểm cuối cùng'
      } else if (medianScore < SUPPORT_BELOW) {
        standing = 'needs_support'
        reason = `Trung vị ${formatScore(medianScore)}, dưới ${SUPPORT_BELOW}`
      } else if (medianScore >= STANDOUT_FROM && trail.length >= 2) {
        standing = 'standout'
        reason = `Trung vị ${formatScore(medianScore)} qua ${trail.length} lượt`
      } else {
        standing = 'stable'
        reason = `Trung vị ${formatScore(medianScore)}`
      }

      return {
        student,
        submissions: submitted.length,
        blank: blankCount,
        unfinished,
        medianScore,
        accuracy: accuracyOf(submitted, blank),
        pendingAttempts,
        trail,
        standing,
        reason,
        lastAt: last?.time ?? null,
        latestAttemptId: last?.id ?? null,
      }
    })
    .sort(
      (a, b) =>
        STANDING_ORDER[a.standing] - STANDING_ORDER[b.standing] ||
        (a.medianScore ?? -1) - (b.medianScore ?? -1) ||
        a.student.name.localeCompare(b.student.name, 'vi')
    )
}

function groupByStudent(attempts: readonly StatsAttempt[]): Map<string, StatsAttempt[]> {
  const groups = new Map<string, StatsAttempt[]>()
  for (const attempt of attempts) {
    const list = groups.get(attempt.studentId) ?? []
    list.push(attempt)
    groups.set(attempt.studentId, list)
  }
  return groups
}

// ── Bài tập về nhà (thang đo riêng) ──────────────────────────────────────────

export interface HomeworkAssignment {
  id: string
  homeworkId: string
  title: string
  deadline: string | null
  createdAt: string | null
}

export interface HomeworkRecipient {
  assignmentId: string
  classId: string | null
  studentId: string | null
}

export interface HomeworkAttempt {
  assignmentId: string
  studentId: string
  status: string
  score: number | null
  submittedAt: string | null
}

export interface HomeworkRow {
  assignment: HomeworkAssignment
  assigned: number
  started: number
  submitted: number
  /** Đã quá hạn mà chưa nộp. */
  overdue: number
  /**
   * Đã nộp mà chưa có điểm: còn câu tự luận chờ chấm (`submit_homework_attempt`,
   * 20261222, để `score` NULL tới khi chấm xong). Không phải điểm 0, nên đứng
   * ngoài trung vị.
   */
  awaitingGrading: number
  medianScore: number | null
  missing: StatsStudent[]
}

/**
 * Giao cho lớp thì tính theo sĩ số HIỆN TẠI của lớp. Một em vừa được giao trực
 * tiếp vừa thuộc lớp được giao chỉ tính một lần.
 */
export function homeworkRows(
  assignments: readonly HomeworkAssignment[],
  recipients: readonly HomeworkRecipient[],
  attempts: readonly HomeworkAttempt[],
  students: readonly StatsStudent[],
  now: number
): HomeworkRow[] {
  const byId = new Map(students.map((student) => [student.id, student]))
  const rows: HomeworkRow[] = []
  for (const assignment of assignments) {
    const assigned = new Set<string>()
    for (const recipient of recipients) {
      if (recipient.assignmentId !== assignment.id) continue
      if (recipient.studentId && byId.has(recipient.studentId)) assigned.add(recipient.studentId)
      if (recipient.classId) {
        for (const student of students) if (student.classId === recipient.classId) assigned.add(student.id)
      }
    }
    if (assigned.size === 0) continue

    const own = attempts.filter(
      (attempt) => attempt.assignmentId === assignment.id && assigned.has(attempt.studentId)
    )
    const done = own.filter((attempt) => isSubmittedStatus(attempt.status))
    const submitted = new Set(done.map((attempt) => attempt.studentId))
    const missing = [...assigned]
      .filter((id) => !submitted.has(id))
      .map((id) => byId.get(id))
      .filter((student): student is StatsStudent => Boolean(student))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
    const deadline = parseTime(assignment.deadline)
    rows.push({
      assignment,
      assigned: assigned.size,
      started: new Set(own.map((attempt) => attempt.studentId)).size,
      submitted: submitted.size,
      overdue: deadline !== null && deadline < now ? missing.length : 0,
      awaitingGrading: done.filter((attempt) => attempt.status === 'submitted' && attempt.score === null).length,
      medianScore: median(
        done.map((attempt) => attempt.score).filter((score): score is number => score !== null)
      ),
      missing,
    })
  }
  return rows.sort(
    (a, b) =>
      (parseTime(b.assignment.deadline) ?? parseTime(b.assignment.createdAt) ?? 0) -
      (parseTime(a.assignment.deadline) ?? parseTime(a.assignment.createdAt) ?? 0)
  )
}
