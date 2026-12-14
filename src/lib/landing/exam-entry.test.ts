/**
 * Test nhận diện link vào đề của khách chưa đăng nhập (popup chọn khách /
 * đăng nhập). Bắt nhầm link khác thì popup chặn mất một link thường.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { examIdFromEntryHref } from './exam-entry.ts'

const ORIGIN = 'https://www.minhmath.id.vn'

test('link đăng nhập trỏ về đề → mã đề', () => {
  assert.equal(examIdFromEntryHref('/login?next=%2Fexam%2Fprepare%2FE9da5we0RTn7IVSJTZuFn', ORIGIN), 'E9da5we0RTn7IVSJTZuFn')
  assert.equal(examIdFromEntryHref(`${ORIGIN}/login?next=/exam/prepare/abc_-1`, ORIGIN), 'abc_-1')
})

test('link không phải vào đề → null', () => {
  assert.equal(examIdFromEntryHref('/login', ORIGIN), null)
  assert.equal(examIdFromEntryHref('/login?next=%2Fstudent', ORIGIN), null)
  assert.equal(examIdFromEntryHref('/exam/prepare/abc', ORIGIN), null)
  assert.equal(examIdFromEntryHref('/signup?next=%2Fexam%2Fprepare%2Fabc', ORIGIN), null)
  assert.equal(examIdFromEntryHref('/login?next=%2Fexam%2Fprepare%2Fabc%2Fx', ORIGIN), null)
  assert.equal(examIdFromEntryHref(null, ORIGIN), null)
})

test('link sang site khác → null', () => {
  assert.equal(examIdFromEntryHref('https://evil.example/login?next=%2Fexam%2Fprepare%2Fabc', ORIGIN), null)
})
