/**
 * Token Turnstile đi từ trình duyệt qua route đăng ký tới Supabase. Ca nào ở đây
 * hỏng thì hoặc rác lọt sang Supabase, hoặc học sinh thấy thông điệp tiếng Anh
 * khó hiểu thay vì "đợi ô kiểm tra báo thành công".
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CAPTCHA_TOKEN_MAX_LENGTH,
  isCaptchaError,
  readCaptchaToken,
  turnstileSiteKey,
  withCaptchaToken,
} from './captcha.ts'

test('site key: rỗng, khoảng trắng hoặc thiếu là tắt', () => {
  assert.equal(turnstileSiteKey(undefined), null)
  assert.equal(turnstileSiteKey(null), null)
  assert.equal(turnstileSiteKey(''), null)
  assert.equal(turnstileSiteKey('   '), null)
  assert.equal(turnstileSiteKey(' 1x00000000000000000000AA \n'), '1x00000000000000000000AA')
})

test('token từ body: chỉ nhận chuỗi khác rỗng, không dài quá trần', () => {
  assert.equal(readCaptchaToken(undefined), null)
  assert.equal(readCaptchaToken(null), null)
  assert.equal(readCaptchaToken(42), null)
  assert.equal(readCaptchaToken({ token: 'x' }), null)
  assert.equal(readCaptchaToken(['x']), null)
  assert.equal(readCaptchaToken(''), null)
  assert.equal(readCaptchaToken('  '), null)
  assert.equal(readCaptchaToken(' abc.DEF-123_ '), 'abc.DEF-123_')
  assert.equal(readCaptchaToken('a'.repeat(CAPTCHA_TOKEN_MAX_LENGTH)), 'a'.repeat(CAPTCHA_TOKEN_MAX_LENGTH))
  assert.equal(readCaptchaToken('a'.repeat(CAPTCHA_TOKEN_MAX_LENGTH + 1)), null)
})

test('options: có token thì gắn, không có thì để nguyên', () => {
  const data = { data: { full_name: 'Nguyễn Văn A' } }
  assert.deepEqual(withCaptchaToken(data, 'tok'), { data: { full_name: 'Nguyễn Văn A' }, captchaToken: 'tok' })
  assert.deepEqual(withCaptchaToken(data, null), data)
  assert.deepEqual(withCaptchaToken(data, ''), data)
  assert.deepEqual(withCaptchaToken({}, undefined), {})
  assert.equal('captchaToken' in withCaptchaToken({}, '   '), false)
  // Không sửa object gốc.
  withCaptchaToken(data, 'tok')
  assert.equal('captchaToken' in data, false)
})

test('nhận ra lỗi CAPTCHA của Supabase, không nhận nhầm lỗi khác', () => {
  assert.equal(isCaptchaError({ code: 'captcha_failed', message: 'whatever' }), true)
  assert.equal(isCaptchaError({ message: 'captcha protection: request disallowed (timeout-or-duplicate)' }), true)
  assert.equal(isCaptchaError({ message: 'Captcha verification process failed' }), true)
  assert.equal(isCaptchaError({ message: 'Invalid login credentials' }), false)
  assert.equal(isCaptchaError({ message: 'User already registered', code: 'user_already_exists' }), false)
  assert.equal(isCaptchaError({ message: null, code: null }), false)
  assert.equal(isCaptchaError(null), false)
  assert.equal(isCaptchaError(undefined), false)
})
