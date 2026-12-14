import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_GUEST_AI_LIMITS,
  MAX_GUEST_AI_LIMIT,
  clientIpFromHeaders,
  guestAiDeniedMessage,
  guestAiSlotAllows,
  parseGuestAiSlotCode,
  readGuestAiLimits,
} from './quota.ts'

test('readGuestAiLimits: thiếu biến thì dùng ngưỡng đã chốt 2 / 5 / 100', () => {
  assert.deepEqual(readGuestAiLimits({}), { perGuest: 2, perIpPerDay: 5, sitePerDay: 100 })
  assert.deepEqual(readGuestAiLimits({}), DEFAULT_GUEST_AI_LIMITS)
})

test('readGuestAiLimits: giá trị hợp lệ được dùng, 0 là tắt', () => {
  assert.deepEqual(
    readGuestAiLimits({
      GUEST_AI_MAX_PER_GUEST: '0',
      GUEST_AI_MAX_PER_IP_PER_DAY: ' 7 ',
      GUEST_AI_MAX_PER_DAY: '250',
    }),
    { perGuest: 0, perIpPerDay: 7, sitePerDay: 250 }
  )
})

test('readGuestAiLimits: giá trị sai không làm lỏng hạn mức', () => {
  const limits = readGuestAiLimits({
    GUEST_AI_MAX_PER_GUEST: '-1',
    GUEST_AI_MAX_PER_IP_PER_DAY: '3.5',
    GUEST_AI_MAX_PER_DAY: 'vô hạn',
  })
  assert.deepEqual(limits, DEFAULT_GUEST_AI_LIMITS)
})

test('readGuestAiLimits: gõ thừa số 0 bị kẹp ở trần', () => {
  assert.equal(readGuestAiLimits({ GUEST_AI_MAX_PER_DAY: '1000000000' }).sitePerDay, MAX_GUEST_AI_LIMIT)
})

test('parseGuestAiSlotCode: chỉ nhận mã đã biết', () => {
  assert.equal(parseGuestAiSlotCode('GRANTED'), 'GRANTED')
  assert.equal(parseGuestAiSlotCode('IP_LIMIT'), 'IP_LIMIT')
  assert.equal(parseGuestAiSlotCode('granted'), null)
  assert.equal(parseGuestAiSlotCode(null), null)
  assert.equal(parseGuestAiSlotCode(1), null)
})

test('guestAiSlotAllows: được cấp, đã có lượt, không phải khách, link giáo viên', () => {
  for (const code of ['GRANTED', 'ALREADY_GRANTED', 'NOT_GUEST', 'TEACHER_LINK'] as const) {
    assert.equal(guestAiSlotAllows(code), true, code)
  }
})

test('guestAiSlotAllows: vượt ngưỡng, không thấy bài, hoặc mã lạ thì chặn', () => {
  for (const code of ['USER_LIMIT', 'IP_LIMIT', 'GLOBAL_LIMIT', 'ATTEMPT_NOT_FOUND', null] as const) {
    assert.equal(guestAiSlotAllows(code), false, String(code))
  }
})

test('guestAiDeniedMessage: nói rõ bài vẫn được giữ, không lộ ngưỡng', () => {
  const grade = guestAiDeniedMessage('IP_LIMIT', 'grade')
  assert.match(grade, /giáo viên chấm/)
  assert.doesNotMatch(grade, /\d/)
  assert.match(guestAiDeniedMessage('USER_LIMIT', 'ocr'), /Ảnh đã lưu/)
  assert.match(guestAiDeniedMessage(null, 'grade'), /giáo viên chấm/)
})

test('clientIpFromHeaders: lấy phần tử đầu của x-forwarded-for', () => {
  const headers = new Map([['x-forwarded-for', '203.0.113.7, 10.0.0.1']])
  assert.equal(clientIpFromHeaders((name) => headers.get(name) ?? null), '203.0.113.7')
})

test('clientIpFromHeaders: rơi về x-real-ip rồi unknown', () => {
  const real = new Map([['x-real-ip', '198.51.100.2']])
  assert.equal(clientIpFromHeaders((name) => real.get(name) ?? null), '198.51.100.2')
  assert.equal(clientIpFromHeaders(() => null), 'unknown')
  const blank = new Map([['x-forwarded-for', ' , ']])
  assert.equal(clientIpFromHeaders((name) => blank.get(name) ?? null), 'unknown')
})
