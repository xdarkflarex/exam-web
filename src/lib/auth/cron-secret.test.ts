import assert from 'node:assert/strict'
import test from 'node:test'
import { checkCronSecret } from './cron-secret.ts'

test('đúng secret thì qua, không kể hoa thường của chữ Bearer và khoảng trắng thừa', () => {
  assert.equal(checkCronSecret('Bearer bi-mat', 'bi-mat'), 'ok')
  assert.equal(checkCronSecret('  bearer   bi-mat ', ' bi-mat\n'), 'ok')
})

test('sai, thiếu hoặc khác độ dài đều bị chặn', () => {
  for (const header of [null, '', 'Bearer', 'Bearer ', 'bi-mat', 'Basic bi-mat', 'Bearer bi-mat2', 'Bearer BI-MAT']) {
    assert.equal(checkCronSecret(header, 'bi-mat'), 'mismatch', String(header))
  }
})

test('chưa đặt secret thì khoá, kể cả khi người gọi gửi chuỗi rỗng', () => {
  for (const configured of [undefined, '', '   ']) {
    assert.equal(checkCronSecret('Bearer ', configured), 'not_configured')
    assert.equal(checkCronSecret('Bearer undefined', configured), 'not_configured')
  }
})
