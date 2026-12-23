import assert from 'node:assert/strict'
import { test } from 'node:test'
import { oauthErrorMessage, passwordErrorMessage } from './login-messages.ts'

test('không có ?error= thì không báo gì', () => {
  assert.equal(oauthErrorMessage(null), '')
})

test('mỗi mã của /auth/callback đều có lời báo', () => {
  for (const code of ['no_code', 'oauth_failed', 'no_user']) assert.match(oauthErrorMessage(code), /Google/)
})

test('chữ lạ trên URL không bao giờ hiện nguyên văn', () => {
  const message = oauthErrorMessage('Gọi số 0900 để nhận lại tài khoản')
  assert.equal(message.includes('0900'), false)
  assert.ok(message)
})

test('lỗi mật khẩu nói bằng tiếng Việt, không lộ câu tiếng Anh của máy chủ', () => {
  const cases: [Parameters<typeof passwordErrorMessage>[0], RegExp][] = [
    [{ message: 'Invalid login credentials', status: 400 }, /không đúng/],
    [{ message: 'x', code: 'invalid_credentials' }, /không đúng/],
    [{ message: 'Email not confirmed' }, /xác minh/],
    [{ message: 'User is banned', code: 'user_banned' }, /khoá/],
    [{ message: 'Request rate limit reached', status: 429 }, /vài phút/],
    [{ message: 'Failed to fetch', name: 'AuthRetryableFetchError', status: 0 }, /mạng/],
    [{ message: '{}', status: 503 }, /mạng/],
    [{ message: 'Some new error', status: 400 }, /Chưa đăng nhập được/],
  ]
  for (const [error, expected] of cases) assert.match(passwordErrorMessage(error), expected)
})
