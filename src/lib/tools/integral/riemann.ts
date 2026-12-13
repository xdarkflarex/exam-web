/**
 * Tổng Riemann — vì sao tích phân là "diện tích": chia [a; b] thành n phần bằng
 * nhau, dựng hình chữ nhật cao f(xᵢ*), cộng lại; n càng lớn tổng càng sát tích phân.
 *
 * Tính CHÍNH XÁC bằng phân số (n ≤ 200, đa thức bậc ≤ 6): học sinh so được
 * S₄ = 0,21875 với ∫₀¹ x² dx = 1/3 mà không lẫn sai số làm tròn của máy.
 */

import { Frac } from '../fraction.ts'
import type { Poly } from '../function-analysis/poly.ts'

export type RiemannRule = 'left' | 'right' | 'mid'

export const RULE_LABEL: Record<RiemannRule, string> = {
  left: 'Đầu mút trái',
  right: 'Đầu mút phải',
  mid: 'Điểm giữa',
}

export interface RiemannResult {
  dx: Frac
  /** Điểm lấy chiều cao và chiều cao của từng hình chữ nhật. */
  samples: { x: Frac; height: Frac }[]
  sum: Frac
  integral: Frac
  /** Tổng − tích phân, có dấu. */
  error: Frac
}

export function riemann(f: Poly, a: Frac, b: Frac, n: number, rule: RiemannRule): RiemannResult {
  const dx = b.sub(a).div(Frac.of(n))
  const offset = rule === 'left' ? Frac.ZERO : rule === 'right' ? Frac.ONE : Frac.of(1, 2)
  const samples = Array.from({ length: n }, (_, i) => {
    const x = a.add(dx.mul(Frac.of(i).add(offset)))
    return { x, height: f.eval(x) }
  })
  const sum = samples.reduce((acc, s) => acc.add(s.height), Frac.ZERO).mul(dx)
  const F = f.antiderivative()
  const integral = F.eval(b).sub(F.eval(a))
  return { dx, samples, sum, integral, error: sum.sub(integral) }
}
