/**
 * Test công cụ "Bấm máy tính". Các ca có ghi "máy:" đã bấm đối chiếu trên bản
 * giả lập fx-580VN X chính hãng ngày 2026-12-14 và khớp màn hình máy:
 *   1÷2π = 0,1591549431 (nhân ẩn trước ÷) · sin 45 = √2/2 · 1÷200 = 1/200, S⇔D
 *   5×10⁻³ (Norm 1) · ∫₀¹x²dx = 1/3 · d/dx(x³ − 3x) tại 2 = 9 · x² − x − 1 = 0:
 *   x₁ = (1+√5)/2, x₂ = (1−√5)/2, Min (1/2; −5/4) · x³ − 2 = 0: x₁ = 1,25992105
 *   rồi hai nghiệm phức, phần ảo dương trước · SOLVE x² − 2 ra 1,414213562 (thập
 *   phân, không ra √2), L−R = 0 · TABLE 30/31 dòng (xem numeric.ts).
 * Chỗ lệch đã biết: máy ra √2 + √3 dạng chính xác; ở đây chỉ nhận dạng một căn.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { casioDecimal, exactTex, recognize, show, shownTex } from './exact.ts'
import { rootTex, solveLinear, solvePolynomial } from './equations.ts'
import { derivative, integrate, solve, table } from './numeric.ts'

const exactOf = (x: number) => {
  const e = recognize(x)
  return e ? exactTex(e) : null
}

const near = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`)

test('nhận dạng dạng chính xác như màn hình Math', () => {
  assert.equal(exactOf(2 / 3), '\\frac{2}{3}')
  assert.equal(exactOf(0.1 + 0.2), '\\frac{3}{10}')
  assert.equal(exactOf(Math.sqrt(2) / 2), '\\frac{\\sqrt{2}}{2}')
  assert.equal(exactOf(-2 * Math.sqrt(3)), '-2\\sqrt{3}')
  assert.equal(exactOf((1 + Math.sqrt(5)) / 2), '\\frac{1 + \\sqrt{5}}{2}')
  assert.equal(exactOf(Math.PI / 6), '\\frac{\\pi}{6}')
  assert.equal(exactOf(Math.LN2), null)
  assert.equal(exactOf(Math.E), null)
  assert.equal(exactOf(Math.cbrt(2)), null)
  assert.equal(exactOf(1 / (2 * Math.PI)), null)
})

test('số thập phân 10 chữ số, chế độ Norm 1', () => {
  assert.equal(casioDecimal(2 / 3).text, '0,6666666667')
  assert.equal(casioDecimal(1 / 200).text, '5×10⁻³')
  assert.equal(casioDecimal(123456789012).text, '1,23456789×10¹¹')
  assert.equal(casioDecimal(-1.5).text, '−1,5')
  assert.equal(casioDecimal(0.05).text, '0,05')
  assert.equal(shownTex(show(Math.sin(Math.PI / 4))), '\\frac{\\sqrt{2}}{2}')
})

test('tích phân Gauss–Kronrod', () => {
  const r1 = integrate((x) => x * x, 0, 1)
  assert.ok(r1.ok)
  near(r1.value, 1 / 3, 1e-13)
  const r2 = integrate((x) => Math.sin(x), 0, Math.PI)
  assert.ok(r2.ok)
  near(r2.value, 2, 1e-13)
  const r3 = integrate((x) => 1 / x, 1, Math.E)
  assert.ok(r3.ok)
  near(r3.value, 1, 1e-12)
  const r4 = integrate((x) => Math.abs(x * x - 1), 0, 2)
  assert.ok(r4.ok)
  near(r4.value, 2, 1e-10)
  assert.ok(!integrate((x) => 1 / x, -1, 1).ok)
})

test('đạo hàm tại một điểm', () => {
  const d1 = derivative((x) => x ** 3 - 3 * x, 2)
  assert.ok(d1.ok)
  near(d1.value, 9, 1e-10)
  const d2 = derivative((x) => Math.log(x), 0.5)
  assert.ok(d2.ok)
  near(d2.value, 2, 1e-10)
  assert.ok(!derivative((x) => Math.log(x), -1).ok)
})

test('SOLVE tìm nghiệm gần giá trị đầu', () => {
  const s1 = solve((x) => x * x - 2, 1)
  assert.ok(s1.ok)
  near(s1.x, Math.SQRT2, 1e-12)
  const s2 = solve((x) => x * x - 2, -5)
  assert.ok(s2.ok)
  near(s2.x, -Math.SQRT2, 1e-12)
  const s3 = solve((x) => Math.exp(x) - 3 * x, 0)
  assert.ok(s3.ok)
  near(Math.exp(s3.x), 3 * s3.x, 1e-9)
  assert.ok(!solve((x) => x * x + 1, 0).ok)
  assert.ok(!solve((x) => 1 / x, 0.5).ok)
})

test('TABLE: số dòng giới hạn và x không trôi', () => {
  const t = table((x) => x * x, null, 0, 1, 0.1)
  assert.ok(t.ok)
  assert.equal(t.rows.length, 11)
  assert.equal(t.rows[10].x, 1)
  assert.equal(t.rows[3].x, 0.3)
  // Bấm trên máy (cài đặt mặc định f(x), g(x)), g(x) bỏ trống: 1→30 ra bảng, 1→31 Range ERROR.
  assert.ok(table((x) => x, null, 1, 30, 1).ok)
  assert.ok(!table((x) => x, null, 1, 31, 1).ok)
  assert.ok(!table((x) => x, (x) => x, 1, 31, 1).ok)
  assert.ok(table((x) => x, null, 1, 45, 1, 'f').ok)
  assert.ok(!table((x) => x, null, 1, 46, 1, 'f').ok)
})

const dec = (x: number) => casioDecimal(x).tex

test('phương trình bậc hai: nghiệm chính xác, thứ tự và đỉnh', () => {
  const r = solvePolynomial([1, -3, 2])
  assert.ok(r.ok)
  assert.deepEqual(
    r.result.roots.map((x) => rootTex(x, dec)),
    ['2', '1'],
  )
  assert.equal(r.result.vertex?.kind, 'min')
  assert.equal(rootTex(r.result.vertex!.x, dec), '\\frac{3}{2}')
  assert.equal(rootTex(r.result.vertex!.y, dec), '-\\frac{1}{4}')

  const golden = solvePolynomial([1, -1, -1])
  assert.ok(golden.ok)
  assert.deepEqual(
    golden.result.roots.map((x) => rootTex(x, dec)),
    ['\\frac{1 + \\sqrt{5}}{2}', '\\frac{1 - \\sqrt{5}}{2}'],
  )

  const cx = solvePolynomial([1, 1, 1])
  assert.ok(cx.ok)
  assert.deepEqual(
    cx.result.roots.map((x) => rootTex(x, dec)),
    ['-\\frac{1}{2} + \\frac{\\sqrt{3}}{2}i', '-\\frac{1}{2} - \\frac{\\sqrt{3}}{2}i'],
  )

  const dbl = solvePolynomial([1, -2, 1])
  assert.ok(dbl.ok)
  assert.equal(dbl.result.roots.length, 1)
})

test('phương trình bậc ba, bậc bốn', () => {
  const c = solvePolynomial([1, -6, 11, -6])
  assert.ok(c.ok)
  assert.deepEqual(
    c.result.roots.map((x) => rootTex(x, dec)),
    ['3', '2', '1'],
  )
  // x³ − 2 = 0: một nghiệm thực ∛2, hai nghiệm phức.
  const cub = solvePolynomial([1, 0, 0, -2])
  assert.ok(cub.ok)
  assert.equal(cub.result.roots.length, 3)
  near(cub.result.roots[0].re, Math.cbrt(2))
  assert.equal(cub.result.roots[0].im, 0)
  // x⁴ − 5x² + 4 = (x² − 1)(x² − 4).
  const q = solvePolynomial([1, 0, -5, 0, 4])
  assert.ok(q.ok)
  assert.deepEqual(
    q.result.roots.map((x) => rootTex(x, dec)),
    ['2', '1', '-1', '-2'],
  )
  // (x − 1)²(x² + 1): nghiệm bội và nghiệm phức thuần ảo.
  const m = solvePolynomial([1, -2, 2, -2, 1])
  assert.ok(m.ok)
  assert.deepEqual(
    m.result.roots.map((x) => rootTex(x, dec)),
    ['1', 'i', '-i'],
  )
})

test('hệ phương trình bậc nhất', () => {
  const r = solveLinear([
    [2, 1, 5],
    [1, -3, 1],
  ])
  assert.ok(r.ok && r.result.kind === 'unique')
  assert.deepEqual(
    r.result.values.map((v) => rootTex(v, dec)),
    ['\\frac{16}{7}', '\\frac{3}{7}'],
  )
  const none = solveLinear([
    [1, 1, 1],
    [2, 2, 3],
  ])
  assert.ok(none.ok && none.result.kind === 'none')
  const inf = solveLinear([
    [1, 1, 1],
    [2, 2, 2],
  ])
  assert.ok(inf.ok && inf.result.kind === 'infinite')
  const three = solveLinear([
    [1, 1, 1, 6],
    [1, -1, 2, 5],
    [2, 1, -1, 1],
  ])
  assert.ok(three.ok && three.result.kind === 'unique')
  assert.deepEqual(
    three.result.values.map((v) => rootTex(v, dec)),
    ['1', '2', '3'],
  )
})
