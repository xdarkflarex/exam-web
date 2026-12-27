import assert from 'node:assert/strict'
import { test } from 'node:test'

import { compareKey } from './normalize.ts'

test('hai cách gõ LaTeX của cùng một câu cho cùng một khoá', () => {
  assert.equal(
    compareKey('Câu 1: Tìm nguyên hàm của hàm số $f(x) = x^2 + \\dfrac{2}{x^2}$.'),
    compareKey('Tìm nguyên hàm của hàm số \\(f(x)=x^{2}+\\frac{2}{x^{2}}\\)')
  )
})

test('khoảng trắng quanh toán tử không tạo ra câu mới', () => {
  assert.equal(compareKey('$f(x) = x^2 + 1$'), compareKey('$f(x)=x^2+1$'))
})

test('đổi một con số là khoá khác', () => {
  assert.notEqual(compareKey('Cho $u_1 = 2$ và $q = -3$.'), compareKey('Cho $u_1 = 5$ và $q = 2$.'))
})
