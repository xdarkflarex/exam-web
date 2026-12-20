import { test } from 'node:test'
import assert from 'node:assert/strict'
import { internalPathOrRoot, navigateWithFullReload, type FullReloadLocation } from './full-reload.ts'

function fakeLocation() {
  const calls: Array<[string, string]> = []
  const location: FullReloadLocation = {
    assign: (url) => calls.push(['assign', url]),
    replace: (url) => calls.push(['replace', url]),
  }
  return { calls, location }
}

test('internalPathOrRoot: giữ nguyên đường dẫn nội bộ, kể cả query và hash', () => {
  assert.equal(internalPathOrRoot('/student'), '/student')
  assert.equal(internalPathOrRoot('/learn'), '/learn')
  assert.equal(internalPathOrRoot('/login?next=%2Flearn'), '/login?next=%2Flearn')
  assert.equal(internalPathOrRoot('/login?expired=true&reason=idle'), '/login?expired=true&reason=idle')
  assert.equal(internalPathOrRoot('/admin/verify-otp'), '/admin/verify-otp')
  assert.equal(internalPathOrRoot('/#benefits'), '/#benefits')
})

test('internalPathOrRoot: chặn mọi đường ra site khác', () => {
  for (const bad of [
    '',
    'student',
    'https://evil.example/',
    'javascript:alert(1)',
    '//evil.example',
    '/\\evil.example',
    '/\tevil',
    '/student\n',
    '/a\u007f',
  ]) {
    assert.equal(internalPathOrRoot(bad), '/', JSON.stringify(bad))
  }
})

test('navigateWithFullReload: replace khi được yêu cầu, assign mặc định', () => {
  const a = fakeLocation()
  navigateWithFullReload('/student', { replace: true, location: a.location })
  assert.deepEqual(a.calls, [['replace', '/student']])

  const b = fakeLocation()
  navigateWithFullReload('/login', { location: b.location })
  assert.deepEqual(b.calls, [['assign', '/login']])
})

test('navigateWithFullReload: đường dẫn xấu thành về trang chủ', () => {
  const a = fakeLocation()
  navigateWithFullReload('//evil.example/login', { replace: true, location: a.location })
  assert.deepEqual(a.calls, [['replace', '/']])
})
