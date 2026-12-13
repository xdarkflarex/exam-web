import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TURNSTILE_VERIFY_URL, turnstileSecret, verifyTurnstileToken } from './turnstile-verify.ts'

function fakeFetch(result: { ok?: boolean; json?: unknown; throws?: boolean }) {
  const calls: { url: string; body: URLSearchParams }[] = []
  const impl = async (url: string, init: { body: URLSearchParams }) => {
    calls.push({ url, body: init.body })
    if (result.throws) throw new Error('network down')
    return { ok: result.ok ?? true, json: async () => result.json }
  }
  return { impl, calls }
}

test('turnstileSecret: rỗng là tắt', () => {
  assert.equal(turnstileSecret({}), null)
  assert.equal(turnstileSecret({ TURNSTILE_SECRET_KEY: '   ' }), null)
  assert.equal(turnstileSecret({ TURNSTILE_SECRET_KEY: ' abc ' }), 'abc')
})

test('verifyTurnstileToken: thiếu token thì từ chối, không gọi Cloudflare', async () => {
  const { impl, calls } = fakeFetch({ json: { success: true } })
  const verdict = await verifyTurnstileToken({ token: null, secret: 's', fetchImpl: impl })
  assert.deepEqual(verdict, { ok: false, reason: 'missing_token' })
  assert.equal(calls.length, 0)
})

test('verifyTurnstileToken: gửi đúng secret, token, IP và nhận success', async () => {
  const { impl, calls } = fakeFetch({ json: { success: true, action: 'enrollment' } })
  const verdict = await verifyTurnstileToken({
    token: 'tok',
    secret: 'sec',
    remoteIp: '1.2.3.4',
    expectedAction: 'enrollment',
    fetchImpl: impl,
  })
  assert.deepEqual(verdict, { ok: true })
  assert.equal(calls[0].url, TURNSTILE_VERIFY_URL)
  assert.equal(calls[0].body.get('secret'), 'sec')
  assert.equal(calls[0].body.get('response'), 'tok')
  assert.equal(calls[0].body.get('remoteip'), '1.2.3.4')
})

test('verifyTurnstileToken: token của form khác (sai action) bị từ chối', async () => {
  const { impl } = fakeFetch({ json: { success: true, action: 'login' } })
  const verdict = await verifyTurnstileToken({ token: 't', secret: 's', expectedAction: 'enrollment', fetchImpl: impl })
  assert.deepEqual(verdict, { ok: false, reason: 'rejected' })
})

test('verifyTurnstileToken: Cloudflare báo sai, trả lỗi HTTP hoặc mất mạng đều là từ chối', async () => {
  assert.deepEqual(
    await verifyTurnstileToken({ token: 't', secret: 's', fetchImpl: fakeFetch({ json: { success: false } }).impl }),
    { ok: false, reason: 'rejected' }
  )
  assert.deepEqual(
    await verifyTurnstileToken({ token: 't', secret: 's', fetchImpl: fakeFetch({ ok: false, json: {} }).impl }),
    { ok: false, reason: 'unreachable' }
  )
  assert.deepEqual(
    await verifyTurnstileToken({ token: 't', secret: 's', fetchImpl: fakeFetch({ throws: true }).impl }),
    { ok: false, reason: 'unreachable' }
  )
  // IP "unknown" không gửi đi.
  const { impl, calls } = fakeFetch({ json: { success: true } })
  await verifyTurnstileToken({ token: 't', secret: 's', remoteIp: 'unknown', fetchImpl: impl })
  assert.equal(calls[0].body.has('remoteip'), false)
})
