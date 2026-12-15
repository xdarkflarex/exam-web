/**
 * Kết quả hiện lên màn hình: dựng thành dòng hiển thị (cùng kiểu với dòng nhập,
 * để vẽ chung một bộ vẽ — phân số chồng, căn, ×10ⁿ).
 *
 * Dạng chính xác (phân số, căn, bội của π) lấy từ `recognize` — nhận dạng lại
 * số thực, xem `tools/calculator/exact.ts`.
 */

import { Frac } from '../tools/fraction.ts'
import { Surd } from '../tools/surd.ts'
import { fractionOf, recognize, type Exact } from '../tools/calculator/exact.ts'
import type { Angle, Cx, Value } from './evaluate.ts'
import { newTemplate, type Item, type Row } from './input.ts'
import type { TokId } from './tokens.ts'

export type Txt = { t: 'txt'; v: string }
export type DItem = Item | Txt
export type DRow = DItem[]

export type NumFormat = { k: 'norm'; n: 1 | 2 } | { k: 'fix'; n: number } | { k: 'sci'; n: number }

export interface Setup {
  input: 'math' | 'line'
  output: 'exact' | 'decimal'
  angle: Angle
  fmt: NumFormat
  frac: 'dc' | 'abc'
  cplx: 'rect' | 'polar'
  freq: boolean
  table: 'f' | 'fg'
  eqComplex: boolean
  decComma: boolean
  digitSep: boolean
  /** Hiện số thập phân tuần hoàn 0.(3) khi đổi S⇔D. */
  recurring: boolean
  /** ENG hiện k, M, m, μ… thay cho ×10ⁿ. */
  engSymbol: boolean
  /** Ngôn ngữ chữ trên màn hình (SETUP → Language). */
  lang: 'en' | 'vi'
}

export const DEFAULT_SETUP: Setup = {
  input: 'math',
  output: 'exact',
  angle: 'deg',
  fmt: { k: 'norm', n: 1 },
  frac: 'dc',
  cplx: 'rect',
  freq: false,
  table: 'fg',
  eqComplex: true,
  decComma: false,
  digitSep: false,
  recurring: true,
  engSymbol: false,
  lang: 'en',
}

/** Cách xem một kết quả — đổi bằng S⇔D, a b/c⇔d/c, ENG, °'", FACT. */
export interface View {
  decimal: boolean
  mixed: boolean
  eng: number | null
  dms: boolean
  fact: boolean
}

export const PLAIN_VIEW: View = { decimal: false, mixed: false, eng: null, dms: false, fact: false }

const tok = (id: TokId): Item => ({ t: 'tok', id })
export const txt = (v: string): Txt => ({ t: 'txt', v })

const CHAR_TOK: Record<string, TokId> = {
  '.': '.',
  '-': 'neg',
  A: 'hA',
  B: 'hB',
  C: 'hC',
  D: 'hD',
  E: 'hE',
  F: 'hF',
}

/** "−12.5" → các token chữ số. */
export function numRow(s: string): Row {
  return [...s].map((ch) => tok((/\d/.test(ch) ? ch : CHAR_TOK[ch]) as TokId))
}

function trimZeros(s: string): string {
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s
}

function sci(mant: string, exp: number): Row {
  return [...numRow(mant), newTemplate('exp10', [numRow(String(exp))])]
}

/** Số thập phân theo Norm / Fix / Sci, như màn hình máy. */
export function decimalRow(x: number, fmt: NumFormat): Row {
  if (x === 0 && fmt.k !== 'fix' && fmt.k !== 'sci') return numRow('0')
  if (fmt.k === 'sci') {
    const digits = fmt.n === 0 ? 10 : fmt.n
    const [m, e] = x.toExponential(digits - 1).split('e')
    return sci(m, Number(e))
  }
  const r = Number(x.toPrecision(10))
  const ax = Math.abs(r)
  if (fmt.k === 'fix') {
    if (ax >= 1e10) return decimalRow(x, { k: 'norm', n: 1 })
    return numRow(x.toFixed(fmt.n))
  }
  const small = fmt.n === 1 ? 0.01 : 1e-9
  if (ax >= 1e10 || ax < small) {
    const [m, e] = r.toExponential(9).split('e')
    return sci(trimZeros(m), Number(e))
  }
  return numRow(trimZeros(r.toPrecision(10)))
}

/** Làm tròn như Rnd(: theo số chữ số đang hiển thị. */
export function roundLikeDisplay(x: number, fmt: NumFormat): number {
  if (fmt.k === 'fix') return Number(x.toFixed(fmt.n))
  if (fmt.k === 'sci') return Number(x.toExponential((fmt.n === 0 ? 10 : fmt.n) - 1))
  return Number(x.toPrecision(10))
}

const ENG_SYMBOL: Record<number, TokId> = { 3: 'engk', 6: 'engM', 9: 'engG', 12: 'engT', 15: 'engP', [-3]: 'engm', [-6]: 'engu', [-9]: 'engn', [-12]: 'engp', [-15]: 'engf' }

function engRow(x: number, exp: number, symbol = false): Row {
  const m = Number((x / 10 ** exp).toPrecision(10))
  const mant = numRow(trimZeros(String(m)))
  if (symbol && exp === 0) return mant
  if (symbol && ENG_SYMBOL[exp]) return [...mant, tok(ENG_SYMBOL[exp])]
  return [...mant, newTemplate('exp10', [numRow(String(exp))])]
}

/**
 * Số thập phân tuần hoàn như máy (SETUP → Recurring Dec): 1/3 → 0.(3),
 * 1/6 → 0.1(6). Chỉ khi cả số vừa 10 chữ số; không thì trả null.
 */
export function recurringRow(x: number): Row | null {
  const f = fractionOf(x)
  if (!f || f.isInteger()) return null
  let d = f.d
  const two = BigInt(2)
  const five = BigInt(5)
  while (d % two === BigInt(0)) d /= two
  while (d % five === BigInt(0)) d /= five
  if (d === BigInt(1)) return null
  const neg = f.sign() < 0
  const a = f.abs()
  const whole = a.n / a.d
  let rem = a.n % a.d
  const digits: string[] = []
  const seen = new Map<string, number>()
  while (rem !== BigInt(0) && !seen.has(rem.toString())) {
    seen.set(rem.toString(), digits.length)
    rem *= BigInt(10)
    digits.push((rem / a.d).toString())
    rem %= a.d
    if (digits.length > 12) return null
  }
  if (rem === BigInt(0)) return null
  const start = seen.get(rem.toString())!
  const total = whole.toString().length + digits.length
  if (total > 10) return null
  return [
    ...(neg ? [tok('neg')] : []),
    ...numRow(`${whole}.${digits.slice(0, start).join('')}`),
    newTemplate('recur', [numRow(digits.slice(start).join(''))]),
  ]
}

/** Số mũ ENG mặc định: bội của 3 sao cho phần định trị trong [1, 1000). */
export function engExpOf(x: number): number {
  if (x === 0) return 0
  return Math.floor(Math.log10(Math.abs(x)) / 3) * 3
}

// ── Dạng chính xác ─────────────────────────────────────────────────────────

const big = (n: bigint) => numRow((n < BigInt(0) ? -n : n).toString())

function fracRow(f: Frac, mixed: boolean): Row {
  const neg = f.sign() < 0
  const a = f.abs()
  const sign: Row = neg ? [tok('neg')] : []
  if (a.isInteger()) return [...sign, ...big(a.n)]
  if (mixed && a.n > a.d) {
    const whole = a.n / a.d
    return [...sign, newTemplate('mixed', [big(whole), big(a.n - whole * a.d), big(a.d)])]
  }
  return [...sign, newTemplate('frac', [big(a.n), big(a.d)])]
}

const lcmB = (a: bigint, b: bigint): bigint => {
  let x = a
  let y = b
  while (y) [x, y] = [y, x % y]
  return (a / x) * b
}

function surdRow(s: Surd, mixed: boolean): Row {
  if (s.isRational()) return fracRow(s.a, mixed)
  const D = lcmB(s.a.d, s.b.d)
  const A = s.a.n * (D / s.a.d)
  const B = s.b.n * (D / s.b.d)
  const one = BigInt(1)
  const root = (coef: bigint): Row => [...(coef === one || coef === -one ? [] : big(coef)), newTemplate('sqrt', [big(s.r)])]
  if (A === BigInt(0)) {
    const body = root(B)
    const sign: Row = B < 0 ? [tok('neg')] : []
    return D === one ? [...sign, ...body] : [...sign, newTemplate('frac', [body, big(D)])]
  }
  const num: Row = [...(A < 0 ? [tok('neg')] : []), ...big(A), tok(B < 0 ? '-' : '+'), ...root(B)]
  return D === one ? num : [newTemplate('frac', [num, big(D)])]
}

function piRow(k: Frac): Row {
  const neg = k.sign() < 0
  const a = k.abs()
  const sign: Row = neg ? [tok('neg')] : []
  const top: Row = [...(a.n === BigInt(1) ? [] : big(a.n)), tok('pi')]
  return a.d === BigInt(1) ? [...sign, ...top] : [...sign, newTemplate('frac', [top, big(a.d)])]
}

export function exactRow(e: Exact, mixed: boolean): Row {
  return e.kind === 'surd' ? surdRow(e.s, mixed) : piRow(e.k)
}

/** Dạng chính xác của x theo cài đặt (MathO: phân số/căn/π; LineO: chỉ phân số). */
export function exactOf(x: number, setup: Setup): Exact | null {
  if (setup.output === 'decimal') return null
  if (setup.input === 'line') {
    const f = fractionOf(x)
    if (!f || f.n.toString().length + f.d.toString().length > 10) return null
    return { kind: 'surd', s: Surd.frac(f) }
  }
  return recognize(x)
}

/** Một số thực theo cài đặt và cách xem. */
export function realRow(x: number, setup: Setup, view: View = PLAIN_VIEW): Row {
  if (view.eng !== null) return engRow(x, view.eng, setup.engSymbol)
  if (!view.decimal) {
    const e = exactOf(x, setup)
    if (e) return exactRow(e, setup.frac === 'abc' ? !view.mixed : view.mixed)
  }
  if (view.decimal && setup.recurring && setup.fmt.k === 'norm') {
    const r = recurringRow(x)
    if (r) return r
  }
  return decimalRow(x, setup.fmt)
}

/** Kết quả có dạng chính xác KHÁC thập phân không — để biết S⇔D có tác dụng. */
export function hasExactForm(x: number, setup: Setup): boolean {
  const e = exactOf(x, setup)
  if (!e) return false
  return !(e.kind === 'surd' && e.s.isRational() && e.s.a.isInteger())
}

// ── Độ phút giây, thừa số nguyên tố ────────────────────────────────────────

export function dmsRow(x: number): DRow {
  const neg = x < 0
  let v = Math.abs(x)
  let d = Math.floor(v)
  v = (v - d) * 60
  let m = Math.floor(v + 1e-9)
  let s = Number(((v - m) * 60).toPrecision(8))
  if (s >= 60) {
    s -= 60
    m += 1
  }
  if (m >= 60) {
    m -= 60
    d += 1
  }
  const sec = trimZeros(String(Number(s.toFixed(Math.max(0, 7 - String(d).length)))))
  return [...(neg ? [tok('neg')] : []), ...numRow(String(d)), txt('°'), ...numRow(String(m)), txt('′'), ...numRow(sec), txt('″')]
}

/** FACT: 2²×3×5. Thừa số lớn hơn 1018 để trong ngoặc như máy. */
export function factRow(n: number): DRow | null {
  if (!Number.isInteger(n) || n < 2 || n >= 1e10) return null
  const out: DRow = []
  let rest = n
  for (let p = 2; p <= 1018 && p * p <= rest * 1; p++) {
    let k = 0
    while (rest % p === 0) {
      rest /= p
      k++
    }
    if (k) {
      if (out.length) out.push(tok('*'))
      out.push(...numRow(String(p)))
      if (k > 1) out.push(newTemplate('pow', [numRow(String(k))]))
    }
  }
  if (rest > 1) {
    if (out.length) out.push(tok('*'))
    if (rest > 1018) out.push(tok('('), ...numRow(String(rest)), tok(')'))
    else out.push(...numRow(String(rest)))
  }
  return out
}

// ── Số phức ────────────────────────────────────────────────────────────────

export function complexRow(z: Cx, setup: Setup, view: View, angle: Angle, complexMode = true): DRow {
  const polar = complexMode && setup.cplx === 'polar'
  if (polar) {
    const r = Math.hypot(z.re, z.im)
    const th = Math.atan2(z.im, z.re)
    const t = angle === 'deg' ? (th * 180) / Math.PI : angle === 'gra' ? (th * 200) / Math.PI : th
    return [...realRow(r, setup, view), tok('angle'), ...realRow(t, setup, view)]
  }
  if (z.im === 0) return realRow(z.re, setup, view)
  const im = Math.abs(z.im)
  const imPart: Row = im === 1 ? [tok('i')] : [...realRow(im, setup, view), tok('i')]
  if (z.re === 0) return [...(z.im < 0 ? [tok('neg')] : []), ...imPart]
  return [...realRow(z.re, setup, view), tok(z.im < 0 ? '-' : '+'), ...imPart]
}

// ── Base-N ─────────────────────────────────────────────────────────────────

export function radixText(n: number, radix: 2 | 8 | 10 | 16): string {
  if (radix === 10) return String(n | 0)
  const u = n >>> 0
  const width = radix === 16 ? 8 : radix === 8 ? 11 : 32
  return u.toString(radix).toUpperCase().padStart(width, '0')
}

// ── Kết quả tổng quát (một dòng) ───────────────────────────────────────────

export function valueRow(v: Value, setup: Setup, view: View, radix: 2 | 8 | 10 | 16 | null, complexMode = false): DRow {
  if ('k' in v) {
    if (v.k === 'bool') return [txt(v.v ? 'TRUE' : 'FALSE')]
    if (v.k === 'pair') {
      const [la, lb] = v.kind === 'pol' ? ['r=', 'θ='] : v.kind === 'rec' ? ['x=', 'y='] : ['', 'R=']
      return [txt(la), ...realRow(v.a, setup, { ...view, decimal: v.kind === 'divR' ? false : view.decimal }), txt(', '), txt(lb), ...realRow(v.b, setup, view)]
    }
    return [txt(v.k === 'mat' ? 'MatAns' : 'VctAns')]
  }
  if (radix) return numRow(radixText(v.re, radix))
  if (v.im !== 0 || (complexMode && setup.cplx === 'polar')) return complexRow(v, setup, view, setup.angle, complexMode)
  if (view.fact) {
    const f = factRow(v.re)
    if (f) return f
  }
  if (view.dms) return dmsRow(v.re)
  return realRow(v.re, setup, view)
}
