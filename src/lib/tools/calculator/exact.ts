/**
 * Hiện số như màn hình Casio ClassWiz: dạng chính xác (phân số, căn, bội của π)
 * khi nhận ra được, kèm số thập phân 10 chữ số có nghĩa (phím S⇔D).
 *
 * Máy tính bằng số học chính xác bên trong; ở đây tính bằng số thực rồi NHẬN
 * DẠNG lại: 0,7071067812 → √2/2, 1,0471975512 → π/3. Chỉ nhận dạng mẫu nhỏ và
 * sai số cực nhỏ (10⁻⁹), nên một số "xấu" như ln 2 không bị gán nhầm phân số.
 */

import { decimalTex, Frac } from '../fraction.ts'
import { Surd } from '../surd.ts'

export type Exact = { kind: 'surd'; s: Surd } | { kind: 'pi'; k: Frac }

const TOL = 1e-9
/**
 * Phân số phải sát hơn hẳn: √2/2 cách 13860/19601 chỉ 9·10⁻¹⁰. Kết quả của phép
 * tính hữu tỉ bằng số thực lệch cỡ 10⁻¹⁵, nên 10⁻¹² vẫn bắt đủ phân số thật.
 */
const FRAC_TOL = 1e-12

/** Phân số gần x nhất có mẫu ≤ maxDen, theo liên phân số; null nếu không đủ sát. */
export function fractionOf(x: number, maxDen = 99999, relTol = FRAC_TOL): Frac | null {
  if (!Number.isFinite(x) || Math.abs(x) > 1e10) return null
  const tol = relTol * Math.max(1, Math.abs(x))
  let h0 = 0
  let h1 = 1
  let k0 = 1
  let k1 = 0
  let v = x
  for (let i = 0; i < 40; i++) {
    const a = Math.floor(v)
    const h2 = a * h1 + h0
    const k2 = a * k1 + k0
    if (k2 > maxDen) return null
    if (Math.abs(x - h2 / k2) <= tol) return Frac.of(h2, k2)
    h0 = h1
    h1 = h2
    k0 = k1
    k1 = k2
    const frac = v - a
    if (frac < 1e-15) return null
    v = 1 / frac
  }
  return null
}

const digits = (v: bigint) => (v < BigInt(0) ? -v : v).toString().length

/** Casio chỉ hiện phân số khi tử + mẫu không quá 10 chữ số. */
function displayableFraction(f: Frac): boolean {
  return digits(f.n) + digits(f.d) <= 10
}

const SQUAREFREE: number[] = (() => {
  const out: number[] = []
  for (let r = 2; r <= 200; r++) {
    let ok = true
    for (let p = 2; p * p <= r; p++) if (r % (p * p) === 0) ok = false
    if (ok) out.push(r)
  }
  return out
})()

export function recognize(x: number): Exact | null {
  if (!Number.isFinite(x) || Math.abs(x) >= 1e10) return null
  const f = fractionOf(x)
  if (f && displayableFraction(f)) return { kind: 'surd', s: Surd.frac(f) }

  // Bội hữu tỉ của π: sin⁻¹(1/2) = π/6 ở chế độ Rad.
  const k = fractionOf(x / Math.PI, 100, TOL)
  if (k && !k.isZero() && digits(k.n) <= 3) return { kind: 'pi', k }

  // ±√(p/q): x² hữu tỉ mẫu nhỏ.
  const sq = fractionOf(x * x, 10000, TOL)
  if (sq && sq.sign() > 0) {
    const root = Surd.sqrt(sq)!
    const s = x < 0 ? root.neg() : root
    if (!s.isRational() && s.r < BigInt(10000)) return { kind: 'surd', s }
  }

  // (p + q√r)/s — nghiệm phương trình bậc hai, giá trị lượng giác như (√6 + √2)/4 thì không.
  for (let den = 1; den <= 24; den++) {
    const t = x * den
    for (const r of SQUAREFREE) {
      const root = Math.sqrt(r)
      for (let q = 1; q <= 60; q++) {
        for (const sign of [1, -1]) {
          const p = t - sign * q * root
          const pr = Math.round(p)
          if (pr !== 0 && Math.abs(p - pr) <= TOL * Math.max(1, Math.abs(t)) && Math.abs(pr) < 10000) {
            const s = Surd.of(Frac.of(pr, den), Frac.of(sign * q, den), BigInt(r))
            if (Math.abs(s.toNumber() - x) <= TOL * Math.max(1, Math.abs(x))) return { kind: 'surd', s }
          }
        }
      }
    }
  }
  return null
}

export function exactValue(e: Exact): number {
  return e.kind === 'surd' ? e.s.toNumber() : e.k.toNumber() * Math.PI
}

export function exactTex(e: Exact): string {
  if (e.kind === 'surd') return e.s.toTex()
  const { k } = e
  const sign = k.sign() < 0 ? '-' : ''
  const n = k.abs().n
  const top = n === BigInt(1) ? '\\pi' : `${n}\\pi`
  return k.d === BigInt(1) ? `${sign}${top}` : `${sign}\\frac{${top}}{${k.d}}`
}

/** Có phải số nguyên không — để không hiện "= 5" hai lần (chính xác và thập phân). */
export function isIntegerExact(e: Exact): boolean {
  return e.kind === 'surd' && e.s.isRational() && e.s.a.isInteger()
}

export interface Decimal {
  /** Chuỗi kiểu Việt Nam: "0,6666666667", "1,5×10⁻³". */
  text: string
  tex: string
}

const SUPER: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' }

/**
 * Số thập phân như màn hình máy ở chế độ Norm 1: 10 chữ số có nghĩa, dạng khoa
 * học khi |x| < 0,01 hoặc |x| ≥ 10¹⁰. Dùng dấu phẩy thập phân như SGK.
 */
export function casioDecimal(x: number): Decimal {
  if (!Number.isFinite(x)) return { text: 'Math ERROR', tex: '\\text{Math ERROR}' }
  if (x === 0) return { text: '0', tex: '0' }
  const r = Number(x.toPrecision(10))
  const ax = Math.abs(r)
  if (ax >= 1e10 || ax < 0.01) {
    const [m, e] = r.toExponential(9).split('e')
    const mant = trim(m).replace('.', ',').replace('-', '−')
    const exp = String(Number(e))
    return {
      text: `${mant}×10${exp.replace(/./g, (c) => SUPER[c] ?? c)}`,
      tex: `${decimalTex(mant)} \\times 10^{${exp}}`,
    }
  }
  const text = trim(r.toPrecision(10)).replace('.', ',').replace('-', '−')
  return { text, tex: decimalTex(text) }
}

function trim(s: string): string {
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s
}

/** Một kết quả số: dạng chính xác (nếu có) và thập phân. */
export interface Shown {
  value: number
  exact: Exact | null
  decimal: Decimal
}

export function show(x: number, allowExact = true): Shown {
  const exact = allowExact ? recognize(x) : null
  const value = exact ? exactValue(exact) : x
  return { value, exact, decimal: casioDecimal(value) }
}

/** TeX gọn nhất cho một kết quả: dạng chính xác nếu có, không thì thập phân. */
export function shownTex(s: Shown): string {
  return s.exact ? exactTex(s.exact) : s.decimal.tex
}
