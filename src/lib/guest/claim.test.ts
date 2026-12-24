import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sanitizeNextPath } from '../auth/next-path.ts'
import { GUEST_RETURN_PATH, parseGuestReturn, serializeGuestReturn } from './claim.ts'

const TOKEN = 'a'.repeat(32)
const CODE = 'b'.repeat(32)
const NOW = 1_800_000_000_000

test('cất rồi đọc lại ra đúng token và mã', () => {
  const raw = serializeGuestReturn({ token: TOKEN, code: CODE }, NOW)
  assert.deepEqual(parseGuestReturn(raw, NOW + 1000), { token: TOKEN, code: CODE })
})

test('người xem không phải người làm bài: có token, không có mã', () => {
  const raw = serializeGuestReturn({ token: TOKEN, code: null }, NOW)
  assert.deepEqual(parseGuestReturn(raw, NOW), { token: TOKEN, code: null })
})

test('quá 3 ngày, token lạ hoặc chuỗi hỏng đều bỏ', () => {
  const raw = serializeGuestReturn({ token: TOKEN, code: CODE }, NOW)
  assert.equal(parseGuestReturn(raw, NOW + 3 * 24 * 3600 * 1000 + 1), null)
  assert.equal(parseGuestReturn(serializeGuestReturn({ token: '../admin', code: CODE }, NOW), NOW), null)
  for (const bad of [null, '', '{', 'null', '[]', '{"token":1}']) assert.equal(parseGuestReturn(bad, NOW), null)
})

test('đường quay lại đi lọt bộ lọc `next` và không chứa token', () => {
  assert.equal(sanitizeNextPath(GUEST_RETURN_PATH), GUEST_RETURN_PATH)
})
