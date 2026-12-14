/**
 * Link làm bài cho khách (`20261213_guest_exam_links`): đọc trạng thái link,
 * chuẩn hoá tên, đổi mã lỗi của RPC thành câu tiếng Việt.
 *
 * Module THUẦN (chỉ import tương đối `.ts`), để test chạy bằng
 * `node --experimental-strip-types` không cần `node_modules`.
 */
import { describeAttemptError, readAttemptErrorCode } from '../exam/attempt-errors.ts'

/** Token link: uuid không gạch, 32 ký tự hex thường. Cùng regex với CHECK trong migration. */
const TOKEN_PATTERN = /^[0-9a-f]{32}$/

export function isGuestLinkToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_PATTERN.test(value)
}

export function guestLinkPath(token: string): string {
  return `/l/${token}`
}

/** Trang khách tự vào một đề Công khai. */
export function guestStartPath(examId: string): string {
  return `/l/new?exam=${encodeURIComponent(examId)}`
}

/**
 * Trang đăng nhập nhận `next=/exam/prepare/<id>` khi học sinh bấm một đề ở trang
 * chủ. Trả đường dẫn "làm thử với tư cách khách" cho đúng đề đó, hoặc `null`.
 * Không kiểm đề có Công khai không: trang `/l/new` tự kiểm và báo.
 */
export function guestStartPathFromNext(next: string | null | undefined): string | null {
  if (!next) return null
  const match = /^\/exam\/prepare\/([A-Za-z0-9_-]{1,100})$/.exec(next)
  return match ? guestStartPath(match[1]) : null
}

export const GUEST_NAME_MIN = 2
export const GUEST_NAME_MAX = 80

/** Gộp khoảng trắng, cắt hai đầu — y như `ensure_guest_profile_internal`. */
export function normalizeGuestName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

/** `null` = hợp lệ; chuỗi = lời nhắc cho người dùng. */
export function guestNameProblem(raw: string): string | null {
  const name = normalizeGuestName(raw)
  if (name.length < GUEST_NAME_MIN) return 'Nhập họ và tên của bạn.'
  if (name.length > GUEST_NAME_MAX) return `Họ tên dài quá ${GUEST_NAME_MAX} ký tự.`
  return null
}

export const GUEST_LINK_STATES = [
  'not_found',
  'unused',
  'in_progress',
  'submitted',
  'expired',
  'revoked',
  'view_expired',
  'closed',
] as const

export type GuestLinkStateName = (typeof GUEST_LINK_STATES)[number]

export interface GuestLinkState {
  state: GuestLinkStateName
  kind: 'teacher' | 'self' | null
  exam: {
    id: string
    title: string
    duration: number | null
    subject: string | null
    questionCount: number | null
  } | null
  studentLabel: string | null
  guestName: string | null
  /** Phiên hiện tại là người đã nhận link. */
  isOwner: boolean
  /** Chỉ có khi `isOwner`. */
  attemptId: string | null
  expiresAt: string | null
  viewExpiresAt: string | null
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/**
 * Đọc kết quả `get_guest_link_state`. Hình dạng lạ trả `null` (nơi gọi báo lỗi
 * tải), không đoán.
 */
export function parseGuestLinkState(raw: unknown): GuestLinkState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const data = raw as Record<string, unknown>
  const state = data.state
  if (typeof state !== 'string' || !(GUEST_LINK_STATES as readonly string[]).includes(state)) {
    return null
  }

  const examRaw = data.exam
  let exam: GuestLinkState['exam'] = null
  if (examRaw && typeof examRaw === 'object' && !Array.isArray(examRaw)) {
    const e = examRaw as Record<string, unknown>
    const id = str(e.id)
    if (id) {
      exam = {
        id,
        title: str(e.title) ?? 'Đề thi',
        duration: num(e.duration),
        subject: str(e.subject),
        questionCount: num(e.question_count),
      }
    }
  }

  const kind = data.kind === 'teacher' || data.kind === 'self' ? data.kind : null
  const isOwner = data.is_owner === true

  return {
    state: state as GuestLinkStateName,
    kind,
    exam,
    studentLabel: str(data.student_label),
    guestName: str(data.guest_name),
    isOwner,
    attemptId: isOwner ? str(data.attempt_id) : null,
    expiresAt: str(data.expires_at),
    viewExpiresAt: str(data.view_expires_at),
  }
}

/** Mã lỗi của các RPC link, kèm câu hiện cho người dùng. */
const LINK_MESSAGES: Record<string, string> = {
  LINK_NOT_FOUND: 'Link không tồn tại. Kiểm tra lại link giáo viên gửi.',
  LINK_REVOKED: 'Link này đã bị giáo viên thu hồi.',
  LINK_EXPIRED: 'Link đã hết hạn. Nhờ giáo viên gửi link mới.',
  LINK_IN_USE: 'Link này đang được dùng trên một thiết bị khác.',
  LINK_NOT_CLAIMABLE: 'Link này không dùng để bắt đầu bài mới.',
  GUEST_SESSION_REQUIRED:
    'Bạn đang đăng nhập bằng tài khoản. Link làm bài chỉ dành cho khách: đăng xuất rồi mở lại link.',
  INVALID_GUEST_NAME: 'Họ tên cần từ 2 đến 80 ký tự.',
  RESULT_NOT_READY: 'Bài chưa nộp nên chưa có kết quả.',
  VIEW_EXPIRED: 'Kết quả của bài làm khách chỉ xem được trong 3 ngày sau khi nộp.',
}

export function readGuestLinkErrorCode(error: unknown): string | null {
  const text =
    typeof error === 'string'
      ? error
      : error && typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : ''
  if (!text) return null
  for (const code of Object.keys(LINK_MESSAGES)) {
    if (text.includes(code)) return code
  }
  return null
}

/**
 * Câu hiện cho một lỗi bất kỳ của luồng khách. Mã của link trước, rồi tới mã
 * của `start_exam_attempt` (khách tự vào đi qua hàm đó: hết lượt, chưa mở...).
 */
export function describeGuestLinkError(error: unknown): string {
  const code = readGuestLinkErrorCode(error)
  if (code) return LINK_MESSAGES[code]
  if (readAttemptErrorCode(error)) return describeAttemptError(error)
  return 'Không mở được bài. Kiểm tra mạng rồi thử lại; vẫn không được thì báo giáo viên.'
}

/** Câu cho các trạng thái không làm bài được nữa. */
export function describeClosedGuestLink(state: GuestLinkStateName): string | null {
  switch (state) {
    case 'not_found':
      return LINK_MESSAGES.LINK_NOT_FOUND
    case 'revoked':
      return LINK_MESSAGES.LINK_REVOKED
    case 'expired':
      return LINK_MESSAGES.LINK_EXPIRED
    case 'view_expired':
      return LINK_MESSAGES.VIEW_EXPIRED
    case 'closed':
      return 'Bài làm của link này đã đóng.'
    default:
      return null
  }
}

export type AdminLinkStatus = 'revoked' | 'expired' | 'unused' | 'in_progress' | 'submitted' | 'closed'

/**
 * Trạng thái một link cho bảng quản lý của giáo viên. Cùng luật với
 * `get_guest_link_state`, trừ hạn xem 3 ngày của link tự vào (giáo viên luôn xem được).
 */
export function adminLinkStatus(
  row: {
    revoked_at: string | null
    expires_at: string | null
    attempt_id: string | null
    attempt_status: string | null
  },
  now: number = Date.now()
): AdminLinkStatus {
  if (row.revoked_at) return 'revoked'
  if (!row.attempt_id) {
    if (row.expires_at && Date.parse(row.expires_at) <= now) return 'expired'
    return 'unused'
  }
  if (row.attempt_status === 'in_progress') return 'in_progress'
  if (row.attempt_status === 'submitted' || row.attempt_status === 'graded') return 'submitted'
  return 'closed'
}

export const ADMIN_LINK_STATUS_LABEL: Record<AdminLinkStatus, string> = {
  revoked: 'Đã thu hồi',
  expired: 'Hết hạn, chưa dùng',
  unused: 'Chưa dùng',
  in_progress: 'Đang làm',
  submitted: 'Đã nộp',
  closed: 'Đã đóng',
}
