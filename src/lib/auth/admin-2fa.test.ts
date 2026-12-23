/**
 * Bước hai của admin: thử mọi cách ĐI VÒNG trước, đường đúng sau.
 *
 * 401/403 và luồng gửi, nhập mã qua HTTP nằm ở `requireAdmin()` và hai route; ở
 * đây là phần quyết định "tin hay không tin".
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ADMIN_2FA_TTL_MS,
  OTP_MAX_ATTEMPTS,
  escapeHtml,
  generateOtp,
  isTwoFactorValid,
  maskEmail,
  otpMatches,
  parseSealedOtp,
  readOtp,
  sealOtp,
  sessionIdFromAccessToken,
  signTwoFactor,
  spendAttempt,
} from './admin-2fa.ts'

const SECRET = 'khoa-thu-nghiem'
const ADMIN = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const SESSION = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const NOW = Date.parse('2026-12-23T03:00:00Z')
const EXPIRES = '2026-12-23T03:05:00.123Z'
const subject = { userId: ADMIN, sessionId: SESSION }

test('cookie tự gõ, kiểu cũ hay hỏng dạng đều bị từ chối', async () => {
  const forged = `v1.${NOW + 1000}.${'A'.repeat(43)}`
  for (const value of [undefined, '', 'true', '1', 'v1', 'v1..', forged, `${forged}.x`]) {
    assert.equal(await isTwoFactorValid(SECRET, value, subject, NOW), false, String(value))
  }
})

test('cookie chỉ dùng được cho đúng người và đúng phiên đã xác thực', async () => {
  const cookie = await signTwoFactor(SECRET, subject, NOW)
  assert.equal(await isTwoFactorValid(SECRET, cookie, subject, NOW + 1000), true)
  assert.equal(await isTwoFactorValid(SECRET, cookie, { ...subject, userId: OTHER }, NOW + 1000), false)
  // Đăng xuất rồi đăng nhập lại là phiên mới: phải nhập mã mới.
  assert.equal(await isTwoFactorValid(SECRET, cookie, { ...subject, sessionId: OTHER }, NOW + 1000), false)
  assert.equal(await isTwoFactorValid(SECRET, cookie, { ...subject, sessionId: null }, NOW + 1000), false)
})

test('cookie hết hạn đúng giờ, và sửa giờ thì chữ ký hỏng', async () => {
  const cookie = await signTwoFactor(SECRET, subject, NOW)
  assert.equal(await isTwoFactorValid(SECRET, cookie, subject, NOW + ADMIN_2FA_TTL_MS - 1), true)
  assert.equal(await isTwoFactorValid(SECRET, cookie, subject, NOW + ADMIN_2FA_TTL_MS), false)
  const [version, expires, signature] = cookie.split('.')
  const extended = [version, Number(expires) + 60_000, signature].join('.')
  assert.equal(await isTwoFactorValid(SECRET, extended, subject, NOW + 120_000), false)
})

test('thiếu khoá hoặc khác khoá thì KHOÁ, không mở', async () => {
  const cookie = await signTwoFactor(SECRET, subject, NOW)
  assert.equal(await isTwoFactorValid(undefined, cookie, subject, NOW), false)
  assert.equal(await isTwoFactorValid('', cookie, subject, NOW), false)
  assert.equal(await isTwoFactorValid('khoa-khac', cookie, subject, NOW), false)
})

test('mã lưu trong bảng không đọc ra được và buộc vào người, giờ hết hạn', async () => {
  const binding = { userId: ADMIN, expiresAt: EXPIRES }
  const stored = await sealOtp(SECRET, '042917', binding)
  assert.equal(stored.includes('042917'), false)
  const sealed = parseSealedOtp(stored)
  assert.ok(sealed)
  assert.equal(sealed.attemptsLeft, OTP_MAX_ATTEMPTS)
  assert.equal(await otpMatches(SECRET, '042917', sealed, binding), true)
  // Postgres trả lại cùng thời điểm ở cách viết khác.
  assert.equal(await otpMatches(SECRET, '042917', sealed, { ...binding, expiresAt: '2026-12-23T03:05:00.123+00:00' }), true)
  assert.equal(await otpMatches(SECRET, '042918', sealed, binding), false)
  assert.equal(await otpMatches(SECRET, '042917', sealed, { ...binding, userId: OTHER }), false)
  assert.equal(await otpMatches(SECRET, '042917', sealed, { ...binding, expiresAt: '2026-12-23T04:05:00Z' }), false)
})

test('mỗi lần thử trừ một lượt, về 0 thì dừng', async () => {
  let stored = await sealOtp(SECRET, '123456', { userId: ADMIN, expiresAt: EXPIRES })
  for (let left = OTP_MAX_ATTEMPTS; left > 0; left -= 1) {
    const sealed = parseSealedOtp(stored)
    assert.equal(sealed?.attemptsLeft, left)
    stored = spendAttempt(sealed!)
  }
  assert.equal(parseSealedOtp(stored)?.attemptsLeft, 0)
})

test('mã kiểu cũ lưu trần không còn dùng được', () => {
  for (const stored of ['123456', '', 'v1:9:abc', `v1:-1:${'A'.repeat(43)}`]) assert.equal(parseSealedOtp(stored), null)
})

test('mã luôn đủ sáu chữ số, kể cả khi bắt đầu bằng 0', () => {
  const codes = Array.from({ length: 2000 }, generateOtp)
  assert.ok(codes.every((code) => /^\d{6}$/.test(code)))
  assert.ok(codes.some((code) => code.startsWith('0')))
  assert.ok(new Set(codes).size > 1900)
})

test('đọc mã người dùng gõ hoặc dán', () => {
  assert.equal(readOtp(' 123 456 '), '123456')
  for (const value of [null, 123456, '12345', '1234567', '12345a', '１２３４５６', '1'.repeat(1000)]) {
    assert.equal(readOtp(value), null, String(value).slice(0, 12))
  }
})

test('đọc session_id từ access token, token hỏng thì null', () => {
  const token = (claims: unknown) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`
  assert.equal(sessionIdFromAccessToken(token({ session_id: SESSION, name: 'Thử Nghiệm' })), SESSION)
  for (const bad of [undefined, null, '', 'a.b', 'a.%%%.c', token(null), token({}), token({ session_id: 5 })]) {
    assert.equal(sessionIdFromAccessToken(bad), null)
  }
})

test('che email và chặn HTML trong tên người nhận', () => {
  assert.equal(maskEmail('minhthu@example.test'), 'mi•••@example.test')
  assert.equal(maskEmail('a@example.test'), 'a•••@example.test')
  assert.equal(maskEmail('ab@example.test'), 'a•••@example.test')
  assert.equal(maskEmail(''), 'email của bạn')
  assert.equal(escapeHtml('<img src=x onerror="1">'), '&#60;img src=x onerror=&#34;1&#34;&#62;')
})
