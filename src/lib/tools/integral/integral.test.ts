/**
 * Test công cụ tích phân. Đáp án tính tay, ghi phép tính cạnh assert.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Frac } from '../fraction.ts'
import { parsePolynomial } from '../function-analysis/parse.ts'
import { Poly } from '../function-analysis/poly.ts'
import { analyzeArea } from './area.ts'
import { riemann } from './riemann.ts'
import { buildAreaSteps, piCoreTex } from './steps.ts'

function poly(src: string): Poly {
  const r = parsePolynomial(src)
  assert.ok(r.ok, r.ok ? '' : r.error)
  return r.poly
}

const ZERO = new Poly([])

function area(f: string, g = '0', a: string | null = null, b: string | null = null) {
  const r = analyzeArea({ f: poly(f), g: g === '0' ? ZERO : poly(g), a: a === null ? null : Frac.parse(a), b: b === null ? null : Frac.parse(b) })
  assert.ok(r.ok, r.ok ? '' : r.error)
  return r
}

const text = (f: string, g = '0', a: string | null = null, b: string | null = null) => {
  const r = area(f, g, a, b)
  return buildAreaSteps(r, poly(f), g === '0' ? ZERO : poly(g))
    .flatMap((s) => [s.title, ...s.lines])
    .join('\n')
}

test('parsePolynomial: nhận v(t), từ chối phân thức và bậc quá cao', () => {
  assert.equal(poly('v(t) = t^2 - 4t + 3').toTex(), 'x^2 - 4x + 3')
  assert.equal(parsePolynomial('(x+1)/(x-1)').ok, false)
  assert.equal(parsePolynomial('x^7').ok, false)
  assert.equal(poly('5').toTex(), '5')
})

test('parabol và trục Ox, không cho cận: S = 4/3, V = 16π/15', () => {
  // ∫₀² (x² − 2x) dx = 8/3 − 4 = −4/3 ⇒ S = 4/3.
  // V = π∫₀² (x⁴ − 4x³ + 4x²) dx = π(32/5 − 16 + 32/3) = 16π/15.
  const r = area('x^2 - 2x')
  assert.equal(`${r.a.toTex()};${r.b.toTex()}`, '0;2')
  assert.equal(r.area.toTex(), '\\frac{4}{3}')
  assert.equal(r.signedTotal.toTex(), '-\\frac{4}{3}')
  assert.equal(r.volume!.value.toTex(), '\\frac{16}{15}')
  const t = text('x^2 - 2x')
  assert.match(t, /cận là hoành độ giao điểm/)
  assert.match(t, /\\frac\{16\\pi\}\{15\}/)
})

test('đổi dấu trong đoạn: y = x³ − x trên [−1; 2], S = 11/4 còn ∫ = 9/4', () => {
  // F = x⁴/4 − x²/2: ∫₋₁⁰ = 1/4, ∫₀¹ = −1/4, ∫₁² = 2 − (−1/4) = 9/4.
  const r = area('x^3 - x', '0', '-1', '2')
  assert.deepEqual(r.inside.map((x) => x.value.toTex()), ['0', '1'])
  assert.deepEqual(r.segments.map((s) => [s.sign, s.test.toPlain(), s.signed.toTex()]), [
    [1, '-1/2', '\\frac{1}{4}'],
    [-1, '1/2', '-\\frac{1}{4}'],
    [1, '3/2', '\\frac{9}{4}'],
  ])
  assert.equal(r.area.toTex(), '\\frac{11}{4}')
  assert.equal(r.signedTotal.toTex(), '\\frac{9}{4}')
  const steps = buildAreaSteps(r, poly('x^3 - x'), ZERO)
  const trap = steps.find((s) => s.key === 'compute')!.predicts[0]
  assert.equal(trap.correct, 'no')
  assert.match(steps.map((s) => s.lines.join('\n')).join('\n'), /\*\*Bẫy:\*\*/)
  assert.equal(steps.find((s) => s.key === 'roots')!.predicts[0].correct, '2')
})

test('hai đồ thị y = x² và y = x + 2: S = 9/2, không có thể tích', () => {
  const r = area('x^2', 'x + 2')
  assert.equal(`${r.a.toTex()};${r.b.toTex()}`, '-1;2')
  assert.equal(r.area.toTex(), '\\frac{9}{2}')
  assert.equal(r.volume, null)
  assert.match(text('x^2', 'x + 2'), /h\(x\) = f\(x\) - g\(x\) = \(x\^2\) - \(x \+ 2\) = x\^2 - x - 2/)
})

test('cận là căn: y = x² − 2 với Ox, S = 8√2/3, V = 64√2π/15', () => {
  // F = x³/3 − 2x: F(√2) = −4√2/3, F(−√2) = 4√2/3 ⇒ ∫ = −8√2/3.
  // V = 2π[x⁵/5 − 4x³/3 + 4x]₀^√2 = 2π·√2(4/5 − 8/3 + 4) = 64√2π/15.
  const r = area('x^2 - 2')
  assert.equal(r.area.toTex(), '\\frac{8\\sqrt{2}}{3}')
  assert.equal(r.volume!.value.toTex(), '\\frac{64\\sqrt{2}}{15}')
  assert.equal(piCoreTex(r.volume!.value), '\\frac{64\\sqrt{2}\\pi}{15}')
  assert.equal(piCoreTex(area('x^2 - 2x').volume!.value), '\\frac{16\\pi}{15}')
})

test('bước 2 đếm nghiệm bên trong bằng lời, không dùng "hoặc"', () => {
  assert.match(text('x^3 - x', '0', '-1', '2'), /Trong khoảng \$\(-1; 2\)\$ có 2 nghiệm \$x = 0\$, \$x = 1\$/)
})

test('quãng đường v(t) = t² − 4t + 3 trên [0; 3]: đi 8/3 nhưng dịch chuyển 0', () => {
  const r = area('t^2 - 4t + 3', '0', '0', '3')
  // Nghiệm 3 là cận, không tính là nghiệm bên trong.
  assert.deepEqual(r.inside.map((x) => x.value.toTex()), ['1'])
  assert.equal(r.area.toTex(), '\\frac{8}{3}')
  assert.equal(r.signedTotal.toTex(), '0')
})

test('báo lỗi có lý do', () => {
  const err = (f: string, a: string | null, b: string | null) => {
    const r = analyzeArea({ f: poly(f), g: ZERO, a: a === null ? null : Frac.parse(a), b: b === null ? null : Frac.parse(b) })
    assert.ok(!r.ok)
    return r.error
  }
  assert.match(err('x^2 + 1', null, null), /không cắt nhau/)
  assert.match(err('x^2', '1', null), /cả hai cận/)
  assert.match(err('x^2', '2', '1'), /nhỏ hơn/)
  assert.match(err('x^3 - 2', null, null), /chính xác giao điểm/)
})

test('tổng Riemann của x² trên [0; 1] với n = 4', () => {
  const f = poly('x^2')
  // Trái: (0 + 1 + 4 + 9)/16 · 1/4 = 7/32; phải: (1 + 4 + 9 + 16)/64 = 15/32; giữa: (1 + 9 + 25 + 49)/256 = 21/64.
  const L = riemann(f, Frac.ZERO, Frac.ONE, 4, 'left')
  assert.equal(L.sum.toPlain(), '7/32')
  assert.equal(L.integral.toPlain(), '1/3')
  assert.equal(riemann(f, Frac.ZERO, Frac.ONE, 4, 'right').sum.toPlain(), '15/32')
  assert.equal(riemann(f, Frac.ZERO, Frac.ONE, 4, 'mid').sum.toPlain(), '21/64')
  // n tăng thì sai số giảm.
  const e = (n: number) => Math.abs(riemann(f, Frac.ZERO, Frac.ONE, n, 'left').error.toNumber())
  assert.ok(e(64) < e(16) && e(16) < e(4))
})
