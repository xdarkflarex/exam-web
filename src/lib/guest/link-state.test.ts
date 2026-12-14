import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  adminLinkStatus,
  describeClosedGuestLink,
  describeGuestLinkError,
  guestLinkPath,
  guestNameProblem,
  guestStartPath,
  guestStartPathFromNext,
  isGuestLinkToken,
  normalizeGuestName,
  parseGuestLinkState,
  readGuestLinkErrorCode,
} from './link-state.ts'

const TOKEN = '0123456789abcdef0123456789abcdef'

test('isGuestLinkToken: đúng 32 ký tự hex thường', () => {
  assert.equal(isGuestLinkToken(TOKEN), true)
  assert.equal(isGuestLinkToken(TOKEN.toUpperCase()), false)
  assert.equal(isGuestLinkToken(TOKEN.slice(1)), false)
  assert.equal(isGuestLinkToken(`${TOKEN}0`), false)
  assert.equal(isGuestLinkToken('0123456789abcdef-0123456789abcde'), false)
  assert.equal(isGuestLinkToken(null), false)
})

test('đường dẫn link', () => {
  assert.equal(guestLinkPath(TOKEN), `/l/${TOKEN}`)
  assert.equal(guestStartPath('de 1&x'), '/l/new?exam=de%201%26x')
})

test('guestStartPathFromNext: chỉ nhận next trỏ đúng trang chuẩn bị đề', () => {
  assert.equal(guestStartPathFromNext('/exam/prepare/abc-123'), '/l/new?exam=abc-123')
  assert.equal(guestStartPathFromNext('/exam/prepare/abc/../x'), null)
  assert.equal(guestStartPathFromNext('/student/exams'), null)
  assert.equal(guestStartPathFromNext('//evil.example/exam/prepare/a'), null)
  assert.equal(guestStartPathFromNext(null), null)
})

test('tên khách: gộp khoảng trắng, 2–80 ký tự', () => {
  assert.equal(normalizeGuestName('  Nguyễn   Văn\tA  '), 'Nguyễn Văn A')
  assert.equal(guestNameProblem('Nguyễn Văn A'), null)
  assert.notEqual(guestNameProblem(' a '), null)
  assert.notEqual(guestNameProblem('x'.repeat(81)), null)
  assert.equal(guestNameProblem('x'.repeat(80)), null)
})

test('parseGuestLinkState: đọc đủ trường, attempt_id chỉ khi là chủ', () => {
  const state = parseGuestLinkState({
    state: 'in_progress',
    kind: 'teacher',
    exam: { id: 'e1', title: 'Đề 1', duration: 90, subject: 'Toán', question_count: 25 },
    student_label: 'Lan',
    guest_name: 'Trần Thị Lan',
    is_owner: true,
    attempt_id: 'a1',
    expires_at: null,
    view_expires_at: null,
  })
  assert.deepEqual(state, {
    state: 'in_progress',
    kind: 'teacher',
    exam: { id: 'e1', title: 'Đề 1', duration: 90, subject: 'Toán', questionCount: 25 },
    studentLabel: 'Lan',
    guestName: 'Trần Thị Lan',
    isOwner: true,
    attemptId: 'a1',
    expiresAt: null,
    viewExpiresAt: null,
  })

  const notOwner = parseGuestLinkState({ state: 'in_progress', is_owner: false, attempt_id: 'a1' })
  assert.equal(notOwner?.attemptId, null)
})

test('parseGuestLinkState: trạng thái lạ hoặc hình dạng lạ trả null', () => {
  assert.equal(parseGuestLinkState({ state: 'hacked' }), null)
  assert.equal(parseGuestLinkState(null), null)
  assert.equal(parseGuestLinkState([]), null)
  assert.deepEqual(parseGuestLinkState({ state: 'not_found' })?.exam, null)
})

test('describeGuestLinkError: mã của link trước, rồi mã của start_exam_attempt', () => {
  assert.equal(readGuestLinkErrorCode({ message: 'LINK_IN_USE' }), 'LINK_IN_USE')
  assert.match(describeGuestLinkError({ message: 'LINK_IN_USE' }), /thiết bị khác/)
  assert.match(describeGuestLinkError('GUEST_SESSION_REQUIRED'), /đăng xuất/)
  assert.match(describeGuestLinkError({ message: 'MAX_ATTEMPTS_REACHED' }), /hết số lượt/)
  assert.match(describeGuestLinkError(new Error('fetch failed')), /Kiểm tra mạng/)
})

test('describeClosedGuestLink: chỉ các trạng thái hết làm được', () => {
  assert.notEqual(describeClosedGuestLink('revoked'), null)
  assert.notEqual(describeClosedGuestLink('view_expired'), null)
  assert.equal(describeClosedGuestLink('unused'), null)
  assert.equal(describeClosedGuestLink('submitted'), null)
})

test('adminLinkStatus: thu hồi thắng mọi trạng thái, hết hạn chỉ khi chưa dùng', () => {
  const now = Date.parse('2026-12-13T10:00:00Z')
  const base = { revoked_at: null, expires_at: '2026-12-20T00:00:00Z', attempt_id: null, attempt_status: null }
  assert.equal(adminLinkStatus(base, now), 'unused')
  assert.equal(adminLinkStatus({ ...base, expires_at: '2026-12-13T09:00:00Z' }, now), 'expired')
  assert.equal(adminLinkStatus({ ...base, revoked_at: '2026-12-13T08:00:00Z', attempt_id: 'a', attempt_status: 'submitted' }, now), 'revoked')
  assert.equal(adminLinkStatus({ ...base, expires_at: '2026-12-13T09:00:00Z', attempt_id: 'a', attempt_status: 'in_progress' }, now), 'in_progress')
  assert.equal(adminLinkStatus({ ...base, attempt_id: 'a', attempt_status: 'graded' }, now), 'submitted')
  assert.equal(adminLinkStatus({ ...base, attempt_id: 'a', attempt_status: 'abandoned' }, now), 'closed')
})
