/**
 * `next` đến thẳng từ URL — test ở đây chủ yếu là các ngả chuyển hướng ra ngoài.
 * Mỗi ca bị chặn là một cách có thật để biến link đăng nhập của thầy thành
 * link dẫn sang trang khác.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  NEXT_PARAM,
  OAUTH_NEXT_COOKIE,
  OAUTH_NEXT_COOKIE_MAX_AGE_SECONDS,
  OAUTH_NEXT_COOKIE_PATH,
  nextPathFromSearch,
  nextPathFromUrl,
  oauthNextCookieString,
  resolvePostLoginPath,
  sanitizeNextPath,
  withNextParam,
} from './next-path.ts'

test('nhận đường dẫn nội bộ, giữ query và hash', () => {
  assert.equal(sanitizeNextPath('/exam/prepare/abc'), '/exam/prepare/abc')
  assert.equal(sanitizeNextPath('/student/exams?tab=hk1#de'), '/student/exams?tab=hk1#de')
  assert.equal(sanitizeNextPath('/'), '/')
})

test('không phải chuỗi hoặc rỗng thì bỏ', () => {
  for (const value of [null, undefined, 42, {}, [], '']) {
    assert.equal(sanitizeNextPath(value), null, String(value))
  }
})

test('chặn mọi ngả ra khỏi trang', () => {
  const outside = [
    'https://evil.example',
    'http://evil.example/exam/prepare/abc',
    '//evil.example',
    '//evil.example/exam/prepare/abc',
    '/\\evil.example',
    '\\\\evil.example',
    '/exam\\..\\..\\evil',
    '/\t/evil.example',
    '/\n/evil.example',
    '/\r\n/evil.example',
    '/\u0000/evil.example',
    'javascript:alert(1)',
    'exam/prepare/abc',
    ' /exam/prepare/abc',
  ]
  for (const value of outside) {
    assert.equal(sanitizeNextPath(value), null, JSON.stringify(value))
  }
})

test('dấu gạch chéo đã mã hoá vẫn là đường dẫn cùng trang', () => {
  const result = sanitizeNextPath('/%2F%2Fevil.example')
  assert.ok(result !== null)
  assert.ok(result.startsWith('/') && !result.startsWith('//'))
})

test('quá dài thì bỏ', () => {
  assert.equal(sanitizeNextPath(`/${'a'.repeat(600)}`), null)
})

test('không quay về trang đăng nhập/đăng ký/API — kể cả lách bằng .. hay chữ hoa', () => {
  const loops = [
    '/login',
    '/login?next=/exam/prepare/abc',
    '/LOGIN',
    '/signup',
    '/auth/callback',
    '/api/enrollments',
    '/change-password',
    '/complete-profile',
    '/admin/verify-otp',
    '/exam/../login',
    '/student/%2E%2E/login',
  ]
  for (const value of loops) {
    assert.equal(sanitizeNextPath(value), null, value)
  }
})

test('chỉ chặn đúng trang, không chặn trang trùng tiền tố', () => {
  assert.equal(sanitizeNextPath('/login-help'), '/login-help')
  assert.equal(sanitizeNextPath('/apiary'), '/apiary')
})

test('chuẩn hoá .. trước khi trả về', () => {
  assert.equal(sanitizeNextPath('/student/../exam/prepare/abc'), '/exam/prepare/abc')
})

test('chỉ học sinh đi theo next; quản trị về chỗ mặc định', () => {
  const next = '/exam/prepare/abc'
  assert.equal(resolvePostLoginPath('student', next), next)
  assert.equal(resolvePostLoginPath('student', 'https://evil.example'), '/student')
  assert.equal(resolvePostLoginPath('student', null), '/student')
  assert.equal(resolvePostLoginPath('admin', next), '/admin')
  assert.equal(resolvePostLoginPath('teacher', next), '/admin')
  assert.equal(resolvePostLoginPath(null, next), '/login')
})

test('withNextParam gắn đúng dấu nối và mã hoá', () => {
  assert.equal(
    withNextParam('/login', '/exam/prepare/abc'),
    `/login?${NEXT_PARAM}=%2Fexam%2Fprepare%2Fabc`,
  )
  assert.equal(
    withNextParam('/login?signup=success', '/exam/prepare/abc'),
    `/login?signup=success&${NEXT_PARAM}=%2Fexam%2Fprepare%2Fabc`,
  )
  assert.equal(withNextParam('/login', '//evil.example'), '/login')
  assert.equal(withNextParam('/login', null), '/login')
})

test('nextPathFromUrl bỏ _rsc, giữ query khác', () => {
  assert.equal(
    nextPathFromUrl(new URL('https://site.example/exam/prepare/abc?_rsc=1x2y')),
    '/exam/prepare/abc',
  )
  assert.equal(
    nextPathFromUrl(new URL('https://site.example/student/exams?_rsc=1&tab=hk1')),
    '/student/exams?tab=hk1',
  )
  assert.equal(nextPathFromUrl(new URL('https://site.example/login')), null)
})

test('nextPathFromSearch đọc và lọc next trong query string', () => {
  assert.equal(nextPathFromSearch('?next=%2Fexam%2Fprepare%2Fabc'), '/exam/prepare/abc')
  assert.equal(nextPathFromSearch('next=%2Fstudent'), '/student')
  assert.equal(nextPathFromSearch('?next=https%3A%2F%2Fevil.example'), null)
  assert.equal(nextPathFromSearch('?foo=1'), null)
  assert.equal(nextPathFromSearch(''), null)
})

test('oauthNextCookieString: next hợp lệ thì ghi, giải mã lại đúng giá trị', () => {
  const next = '/exam/prepare/abc?x=1;2&y=a b'
  const cookie = oauthNextCookieString(next, true)
  const [pair, ...attributes] = cookie.split('; ')
  const value = pair.slice(`${OAUTH_NEXT_COOKIE}=`.length)
  assert.ok(pair.startsWith(`${OAUTH_NEXT_COOKIE}=`))
  assert.ok(!value.includes(';') && !value.includes(' '), 'giá trị cookie không được chứa ; hay khoảng trắng')
  assert.equal(decodeURIComponent(value), sanitizeNextPath(next))
  assert.deepEqual(attributes, [
    `Max-Age=${OAUTH_NEXT_COOKIE_MAX_AGE_SECONDS}`,
    `Path=${OAUTH_NEXT_COOKIE_PATH}`,
    'SameSite=Lax',
    'Secure',
  ])
  assert.ok(!oauthNextCookieString(next, false).includes('Secure'))
})

test('oauthNextCookieString: next xấu hoặc không có thì xoá cookie cũ', () => {
  for (const raw of [null, undefined, '', 'https://evil.example', '//evil.example', '/login']) {
    const cookie = oauthNextCookieString(raw, false)
    assert.ok(cookie.startsWith(`${OAUTH_NEXT_COOKIE}=;`), String(raw))
    assert.ok(cookie.includes('Max-Age=0'), String(raw))
    assert.ok(cookie.includes(`Path=${OAUTH_NEXT_COOKIE_PATH}`), String(raw))
  }
})

test('nextPathFromUrl: trang đăng nhập không làm đích nhưng chuyển tiếp next của nó', () => {
  assert.equal(
    nextPathFromUrl(
      new URL('https://site.example/change-password?next=%2Fexam%2Fprepare%2Fabc'),
    ),
    '/exam/prepare/abc',
  )
  // next chuyển tiếp vẫn bị lọc như mọi next khác
  assert.equal(
    nextPathFromUrl(new URL('https://site.example/complete-profile?next=%2F%2Fevil.example')),
    null,
  )
  assert.equal(
    nextPathFromUrl(new URL('https://site.example/change-password?next=%2Flogin')),
    null,
  )
})
