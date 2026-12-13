/**
 * Đọc hàm số học sinh gõ (hoặc dán từ đề) thành phân thức N(x)/D(x) chính xác,
 * rồi xếp vào một trong các dạng SGK Toán 12 công cụ khảo sát được.
 *
 * Nhận: `x^3 - 3x^2 + 2`, `y = -x^4 + 2x^2`, `(2x+1)/(x-1)`, `x + 1 + 1/(x-1)`,
 * `2(x-1)^2(x+1)`, số thập phân dấu phẩy, phân số, `x²`, `−`, và LaTeX dán từ đề
 * (`\frac{2x+1}{x-1}`, `\dfrac`, `\left(`).
 */

import { Frac, lcm } from '../fraction.ts'
import { Poly } from './poly.ts'

export type FunctionKind = 'quadratic' | 'cubic' | 'biquadratic' | 'quartic' | 'homographic' | 'rational21'

export interface ParsedFunction {
  kind: FunctionKind
  /** Tử; với đa thức thì là chính hàm số và `den` = 1. */
  num: Poly
  den: Poly
}

export type ParseResult = { ok: true; fn: ParsedFunction } | { ok: false; error: string }

export const KIND_LABEL: Record<FunctionKind, string> = {
  quadratic: 'Hàm số bậc hai',
  cubic: 'Hàm số bậc ba',
  biquadratic: 'Hàm số bậc bốn trùng phương',
  quartic: 'Hàm số bậc bốn',
  homographic: 'Hàm phân thức bậc nhất trên bậc nhất',
  rational21: 'Hàm phân thức bậc hai trên bậc nhất',
}

export interface Rat {
  num: Poly
  den: Poly
}

type Token = { t: 'num'; v: Frac } | { t: 'x' } | { t: 'op'; v: string }

const ONE = Poly.const(Frac.ONE)

function latexToPlain(src: string): string {
  // `0{,}5` là cách LaTeX viết số thập phân dấu phẩy.
  let s = src.replace(/\{,\}/g, ',')
  // \frac{A}{B} → ((A)/(B)); lặp để xử lý phân số lồng nhau.
  for (let guard = 0; guard < 20; guard++) {
    const i = s.search(/\\[dt]?frac\s*\{/)
    if (i < 0) break
    const open1 = s.indexOf('{', i)
    const close1 = matchBrace(s, open1)
    if (close1 < 0) break
    const open2 = s.slice(close1 + 1).search(/\S/) + close1 + 1
    if (s[open2] !== '{') break
    const close2 = matchBrace(s, open2)
    if (close2 < 0) break
    s = `${s.slice(0, i)}((${s.slice(open1 + 1, close1)})/(${s.slice(open2 + 1, close2)}))${s.slice(close2 + 1)}`
  }
  return s
    .replace(/\\left|\\right/g, '')
    .replace(/\\cdot|\\times/g, '*')
    .replace(/\\,|\\;|\\!|\\ /g, '')
    .replace(/[{}]/g, (m) => (m === '{' ? '(' : ')'))
}

function matchBrace(s: string, open: number): number {
  let depth = 0
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++
    else if (s[i] === '}' && --depth === 0) return i
  }
  return -1
}

function normalize(src: string): string {
  const supers: Record<string, string> = { '²': '^2', '³': '^3', '⁴': '^4' }
  let s = latexToPlain(src)
    .replace(/[²³⁴]/g, (m) => supers[m])
    .replace(/[−–—]/g, '-')
    .replace(/[·×]/g, '*')
    .replace(/X/g, 'x')
    .trim()
  // Bỏ vế trái "y =", "f(x) =", "v(t) =".
  s = s.replace(/^\s*[a-z](?:\s*\(\s*[xt]\s*\))?\s*=\s*/, '')
  return s
}

function tokenize(s: string): Token[] | string {
  const out: Token[] = []
  let i = 0
  while (i < s.length) {
    const ch = s[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    const num = /^\d+(?:[.,]\d+)?/.exec(s.slice(i))
    if (num) {
      out.push({ t: 'num', v: Frac.parse(num[0])! })
      i += num[0].length
      continue
    }
    if (ch === 'x') {
      out.push({ t: 'x' })
      i++
      continue
    }
    if ('+-*/^()'.includes(ch)) {
      out.push({ t: 'op', v: ch })
      i++
      continue
    }
    return `Không hiểu ký tự “${ch}”. Chỉ dùng biến x, số, + − * / ^ và dấu ngoặc.`
  }
  return out
}

class Parser {
  private readonly tokens: Token[]
  private pos = 0

  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos]
  }

  private isOp(v: string): boolean {
    const t = this.peek()
    return t?.t === 'op' && t.v === v
  }

  parse(): Rat {
    const r = this.expr()
    if (this.pos < this.tokens.length) throw new Error('Biểu thức thừa ký tự ở cuối — kiểm tra lại dấu ngoặc.')
    return r
  }

  private expr(): Rat {
    let acc = this.term()
    while (this.isOp('+') || this.isOp('-')) {
      const op = (this.tokens[this.pos++] as { v: string }).v
      const rhs = this.term()
      acc = op === '+' ? addRat(acc, rhs) : addRat(acc, negRat(rhs))
    }
    return acc
  }

  private term(): Rat {
    let acc = this.unary()
    for (;;) {
      if (this.isOp('*')) {
        this.pos++
        acc = mulRat(acc, this.unary())
      } else if (this.isOp('/')) {
        this.pos++
        const rhs = this.unary()
        if (rhs.num.isZero()) throw new Error('Có phép chia cho 0.')
        acc = mulRat(acc, { num: rhs.den, den: rhs.num })
      } else {
        const t = this.peek()
        // Nhân ngầm: 2x, 3(x+1), (x+1)(x-2), x(x-1).
        if (t && (t.t === 'x' || (t.t === 'op' && t.v === '(') || (t.t === 'num' && this.prevIsNotNumber()))) {
          acc = mulRat(acc, this.power())
        } else {
          return acc
        }
      }
    }
  }

  private prevIsNotNumber(): boolean {
    const prev = this.tokens[this.pos - 1]
    return prev?.t !== 'num'
  }

  private unary(): Rat {
    if (this.isOp('-')) {
      this.pos++
      return negRat(this.unary())
    }
    if (this.isOp('+')) {
      this.pos++
      return this.unary()
    }
    return this.power()
  }

  private power(): Rat {
    const base = this.atom()
    if (!this.isOp('^')) return base
    this.pos++
    const t = this.peek()
    let exp: Frac | null = null
    if (t?.t === 'num') {
      exp = t.v
      this.pos++
    } else if (this.isOp('(')) {
      this.pos++
      const inner = this.peek()
      if (inner?.t === 'num') {
        exp = inner.v
        this.pos++
      }
      if (!this.isOp(')')) throw new Error('Số mũ phải là số tự nhiên, ví dụ x^3.')
      this.pos++
    }
    if (!exp || !exp.isInteger() || exp.sign() < 0 || exp.toNumber() > 8) {
      throw new Error('Số mũ phải là số tự nhiên từ 0 đến 8, ví dụ x^3.')
    }
    const k = exp.toNumber()
    return { num: base.num.pow(k), den: base.den.pow(k) }
  }

  private atom(): Rat {
    const t = this.peek()
    if (!t) throw new Error('Biểu thức bị thiếu ở cuối.')
    if (t.t === 'num') {
      this.pos++
      return { num: Poly.const(t.v), den: ONE }
    }
    if (t.t === 'x') {
      this.pos++
      return { num: Poly.X, den: ONE }
    }
    if (t.v === '(') {
      this.pos++
      const inner = this.expr()
      if (!this.isOp(')')) throw new Error('Thiếu dấu ngoặc đóng “)”.')
      this.pos++
      return inner
    }
    throw new Error(`Thiếu số hoặc x trước “${t.v}”.`)
  }
}

function addRat(a: Rat, b: Rat): Rat {
  if (a.den.eq(b.den)) return { num: a.num.add(b.num), den: a.den }
  return { num: a.num.mul(b.den).add(b.num.mul(a.den)), den: a.den.mul(b.den) }
}

function negRat(a: Rat): Rat {
  return { num: a.num.scale(Frac.of(-1)), den: a.den }
}

function mulRat(a: Rat, b: Rat): Rat {
  return { num: a.num.mul(b.num), den: a.den.mul(b.den) }
}

/**
 * Quy về hệ số nguyên nguyên tố cùng nhau, mẫu có hệ số cao nhất dương:
 * `(x/2 + 1)/(x - 1)` → `(x + 2)/(2x − 2)`. Mẫu là hằng thì chia hẳn vào tử.
 */
function tidy({ num, den }: Rat): Rat {
  if (den.degree === 0) return { num: num.scale(Frac.ONE.div(den.c[0])), den: ONE }
  const all = [...num.c, ...den.c]
  const L = all.reduce((acc, v) => lcm(acc, v.d), BigInt(1))
  let g = BigInt(0)
  for (const v of all) {
    const n = (v.n * L) / v.d
    g = gcdBig(g, n < 0 ? -n : n)
  }
  const k = Frac.of(L, g === BigInt(0) ? BigInt(1) : g).mul(Frac.of(den.lead().sign()))
  return { num: num.scale(k), den: den.scale(k) }
}

function gcdBig(a: bigint, b: bigint): bigint {
  while (b !== BigInt(0)) [a, b] = [b, a % b]
  return a
}

export function parseFunction(src: string): ParseResult {
  const text = normalize(src)
  if (!text) return { ok: false, error: 'Nhập hàm số, ví dụ x^3 - 3x^2 + 2.' }
  const tokens = tokenize(text)
  if (typeof tokens === 'string') return { ok: false, error: tokens }
  let rat: Rat
  try {
    rat = tidy(new Parser(tokens).parse())
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Không đọc được biểu thức.' }
  }
  return classify(rat)
}

export type PolyParseResult = { ok: true; poly: Poly } | { ok: false; error: string }

/**
 * Đọc một ĐA THỨC bậc ≤ `maxDegree` (dùng cho công cụ tích phân). Biến `t` được
 * coi như `x` để gõ được v(t) của bài toán chuyển động.
 */
export function parsePolynomial(src: string, maxDegree = 6): PolyParseResult {
  const text = normalize(src).replace(/t/g, 'x')
  if (!text) return { ok: false, error: 'Nhập một đa thức, ví dụ x^2 - 2x.' }
  const tokens = tokenize(text)
  if (typeof tokens === 'string') return { ok: false, error: tokens }
  let rat: Rat
  try {
    rat = new Parser(tokens).parse()
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Không đọc được biểu thức.' }
  }
  const { num, den } = tidy(rat)
  if (den.degree !== 0) return { ok: false, error: 'Chỉ nhận đa thức (không có x ở mẫu), ví dụ x^3 - 3x + 1.' }
  if (num.degree > maxDegree) return { ok: false, error: `Đa thức bậc tối đa ${maxDegree}.` }
  return { ok: true, poly: num }
}

/** Xếp dạng — cũng dùng khi học sinh bấm +/− hệ số. */
export function classify(input: Rat): ParseResult {
  const { num, den } = tidy(input)
  if (den.degree === 0) {
    const d = num.degree
    if (d <= 0) return { ok: false, error: 'Đây là hàm hằng — không có gì để khảo sát.' }
    if (d === 1) return { ok: false, error: 'Đây là hàm bậc nhất: đồ thị là đường thẳng, không cần khảo sát.' }
    if (d === 2) return { ok: true, fn: { kind: 'quadratic', num, den } }
    if (d === 3) return { ok: true, fn: { kind: 'cubic', num, den } }
    if (d === 4) {
      const even = num.coef(3).isZero() && num.coef(1).isZero()
      return { ok: true, fn: { kind: even ? 'biquadratic' : 'quartic', num, den } }
    }
    return { ok: false, error: 'Công cụ nhận đa thức bậc 2, 3, 4 — đúng các dạng trong SGK Toán 12.' }
  }
  if (den.degree > 1 || num.degree > 2) {
    return {
      ok: false,
      error: 'Phân thức chỉ nhận dạng (ax + b)/(cx + d) và (ax² + bx + c)/(dx + e) như SGK Toán 12.',
    }
  }
  const x0 = den.c[0].neg().div(den.c[1])
  if (num.eval(x0).isZero()) {
    return {
      ok: false,
      error: `Tử và mẫu cùng bằng 0 tại x = ${x0.toString()}: phân thức rút gọn được, nên không phải dạng SGK. Rút gọn rồi nhập lại.`,
    }
  }
  return { ok: true, fn: { kind: num.degree === 2 ? 'rational21' : 'homographic', num, den } }
}

/** `x^3 - 3x^2 + 2` hoặc `\frac{x + 1}{x - 1}`. */
export function functionTex(fn: ParsedFunction): string {
  if (fn.den.degree === 0) return fn.num.toTex()
  return `\\frac{${fn.num.toTex()}}{${fn.den.toTex()}}`
}

/** Chữ gõ lại được vào ô nhập. */
export function functionInput(fn: Rat): string {
  if (fn.den.degree === 0 && fn.den.c[0].eq(Frac.ONE)) return fn.num.toInput()
  return `(${fn.num.toInput()})/(${fn.den.toInput()})`
}

/** Tên và giá trị các hệ số theo dạng — để hiện nút +/−. */
export interface CoefSlot {
  name: string
  /** 'num' hoặc 'den', và bậc của số hạng. */
  part: 'num' | 'den'
  power: number
}

export function coefSlots(kind: FunctionKind): CoefSlot[] {
  const n = (name: string, power: number): CoefSlot => ({ name, part: 'num', power })
  const d = (name: string, power: number): CoefSlot => ({ name, part: 'den', power })
  switch (kind) {
    case 'quadratic':
      return [n('a', 2), n('b', 1), n('c', 0)]
    case 'cubic':
      return [n('a', 3), n('b', 2), n('c', 1), n('d', 0)]
    case 'biquadratic':
      return [n('a', 4), n('b', 2), n('c', 0)]
    case 'quartic':
      return [n('a', 4), n('b', 3), n('c', 2), n('d', 1), n('e', 0)]
    case 'homographic':
      return [n('a', 1), n('b', 0), d('c', 1), d('d', 0)]
    case 'rational21':
      return [n('a', 2), n('b', 1), n('c', 0), d('d', 1), d('e', 0)]
  }
}

/** Công thức tổng quát của dạng, để đặt cạnh các nút hệ số. */
export const KIND_TEMPLATE_TEX: Record<FunctionKind, string> = {
  quadratic: 'y = ax^2 + bx + c',
  cubic: 'y = ax^3 + bx^2 + cx + d',
  biquadratic: 'y = ax^4 + bx^2 + c',
  quartic: 'y = ax^4 + bx^3 + cx^2 + dx + e',
  homographic: 'y = \\frac{ax + b}{cx + d}',
  rational21: 'y = \\frac{ax^2 + bx + c}{dx + e}',
}

export function coefOf(fn: Rat, slot: CoefSlot): Frac {
  return (slot.part === 'num' ? fn.num : fn.den).coef(slot.power)
}

/** Đổi một hệ số — KHÔNG kiểm tra dạng; gọi `classify` trên kết quả. */
export function withCoef(fn: Rat, slot: CoefSlot, value: Frac): Rat {
  const target = slot.part === 'num' ? fn.num : fn.den
  const c = Array.from({ length: Math.max(target.c.length, slot.power + 1) }, (_, i) => target.coef(i))
  c[slot.power] = value
  const next = new Poly(c)
  return slot.part === 'num' ? { num: next, den: fn.den } : { num: fn.num, den: next }
}
