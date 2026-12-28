/**
 * Test cho phần đọc nguyên nhân khi dịch vụ chấm hỏng.
 *
 * Hai điều phải giữ: nhật ký nói được nguyên nhân (hết tiền không lẫn vào
 * `unknown`, mã HTTP luôn hiện), và không chữ nào của bài làm lọt vào nhật ký.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ProviderError, type ProviderErrorKind } from './contracts.ts'
import { classifyProviderStatus, describeProviderFailure } from './provider-failure.ts'

function providerError(
  kind: ProviderErrorKind,
  statusCode?: number,
  message = 'Dịch vụ chấm hỏng.'
): ProviderError {
  return new ProviderError({ provider: 'deepseek', kind, message, retryable: false, statusCode })
}

test('402 là hết tiền, không lẫn vào unknown', () => {
  assert.equal(classifyProviderStatus(402), 'insufficient_balance')
})

test('401, 403, 429 và 5xx có loại riêng', () => {
  assert.equal(classifyProviderStatus(401), 'auth')
  assert.equal(classifyProviderStatus(403), 'auth')
  assert.equal(classifyProviderStatus(429), 'rate_limit')
  for (const status of [500, 502, 503, 504]) {
    assert.equal(classifyProviderStatus(status), 'network', `HTTP ${status}`)
  }
})

test('mã 4xx còn lại là unknown nhưng nhật ký vẫn hiện mã', () => {
  for (const status of [400, 404, 422]) {
    const kind = classifyProviderStatus(status)
    assert.equal(kind, 'unknown')
    assert.equal(describeProviderFailure(providerError(kind, status)), `unknown (HTTP ${status})`)
  }
})

test('dòng nhật ký gồm loại lỗi và mã HTTP nếu có', () => {
  assert.equal(
    describeProviderFailure(providerError('insufficient_balance', 402)),
    'insufficient_balance (HTTP 402)'
  )
  // Hết giờ chờ và không kết nối được thì chưa có phản hồi nào để lấy mã.
  assert.equal(describeProviderFailure(providerError('timeout')), 'timeout')
})

test('nhật ký không chép message của lỗi, vì message có thể mang bài làm', () => {
  const work = 'Ta có x = 2 hoặc x = 3'

  // Đường rò có thật: JSON hỏng thì V8 trích nguyên văn nội dung vào message.
  let parseError: unknown
  try {
    JSON.parse(work)
  } catch (error) {
    parseError = error
  }
  assert.ok(parseError instanceof SyntaxError && parseError.message.includes('Ta có'))

  assert.equal(describeProviderFailure(parseError), 'unknown (SyntaxError)')
  assert.equal(describeProviderFailure(providerError('unknown', 400, work)), 'unknown (HTTP 400)')
  assert.equal(describeProviderFailure(work), 'unknown (string)')
})
