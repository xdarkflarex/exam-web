/**
 * Tính giá trị cây biểu thức (`parse.ts`) theo luật của máy: số thực ở chế độ
 * thường, số phức ở Complex, số nguyên 32 bit ở Base-N, ma trận, vectơ.
 *
 * Lỗi ném `CalcError` với đúng tên lỗi máy hiện (Math ERROR, Dimension ERROR…).
 */

import { derivative, integrate } from '../tools/calculator/numeric.ts'
import type { Ast } from './parse.ts'
import { SyntaxError580 } from './parse.ts'
import type { TokId, MemVar } from './tokens.ts'

export type ErrKind =
  | 'Math ERROR'
  | 'Syntax ERROR'
  | 'Dimension ERROR'
  | 'Argument ERROR'
  | 'Range ERROR'
  | 'Can’t Solve'
  | 'Time Out'
  | 'Variable ERROR'

export class CalcError extends Error {
  readonly kind: ErrKind
  constructor(kind: ErrKind) {
    super(kind)
    this.kind = kind
  }
}

export const err = (kind: ErrKind): never => {
  throw new CalcError(kind)
}

export interface Cx {
  re: number
  im: number
}
export interface Mat {
  k: 'mat'
  m: number[][]
}
export interface Vec {
  k: 'vec'
  v: number[]
}
/** Kết quả hai phần: Pol( → r, θ; Rec( → x, y; ÷R → thương, dư. */
export interface Pair {
  k: 'pair'
  kind: 'pol' | 'rec' | 'divR'
  a: number
  b: number
}
export interface Bool {
  k: 'bool'
  v: boolean
}
export type Value = Cx | Mat | Vec | Pair | Bool

export const cx = (re: number, im = 0): Cx => ({ re, im })
export const isScalar = (v: Value): v is Cx => !('k' in v)
export const isMat = (v: Value): v is Mat => 'k' in v && v.k === 'mat'
export const isVec = (v: Value): v is Vec => 'k' in v && v.k === 'vec'

export type Angle = 'deg' | 'rad' | 'gra'
export type MatName = 'MatA' | 'MatB' | 'MatC' | 'MatD' | 'MatAns'
export type VctName = 'VctA' | 'VctB' | 'VctC' | 'VctD' | 'VctAns'

/** Các đại lượng thống kê đã tính sẵn từ bảng số liệu. */
export type StatVars = Partial<Record<TokId, number>> & {
  /** Hồi quy: ŷ theo x, x̂ theo y (bậc hai có hai nghiệm). */
  predictY?: (x: number) => number
  predictX?: (y: number) => number[]
}

export interface EvalCtx {
  angle: Angle
  complex: boolean
  /** Base-N: cơ số đang chọn; null ở các chế độ khác. */
  radix: 2 | 8 | 10 | 16 | null
  vars: Record<MemVar, Cx>
  ans: Cx
  preAns: Cx
  mats: Partial<Record<MatName, number[][]>>
  vcts: Partial<Record<VctName, number[]>>
  stat: StatVars | null
  /** Rnd( làm tròn theo định dạng hiển thị đang đặt. */
  rnd: (x: number) => number
  random: () => number
  /** Biến chạy của ∫, d/dx, Σ, Π. */
  bound?: { x: number }
}

const LIMIT = 1e100

export const ENG_SCALE: Record<string, number> = { engk: 1e3, engM: 1e6, engG: 1e9, engT: 1e12, engP: 1e15, engm: 1e-3, engu: 1e-6, engn: 1e-9, engp: 1e-12, engf: 1e-15 }

// ── Số vô hướng ────────────────────────────────────────────────────────────

function chk(ctx: EvalCtx, z: Cx): Cx {
  if (!Number.isFinite(z.re) || !Number.isFinite(z.im)) err('Math ERROR')
  if (Math.abs(z.re) >= LIMIT || Math.abs(z.im) >= LIMIT) err('Math ERROR')
  if (!ctx.complex && z.im !== 0) {
    if (Math.abs(z.im) < 1e-14 * Math.max(1, Math.abs(z.re))) return cx(z.re)
    err('Math ERROR')
  }
  // Nhiễu làm tròn: 1e-17 coi là 0, như máy hiện "0".
  const re = Math.abs(z.re) < 1e-15 && Math.abs(z.im) > 1e-6 ? 0 : z.re
  const im = Math.abs(z.im) < 1e-15 * Math.max(1, Math.abs(z.re)) ? 0 : z.im
  return { re, im }
}

const real = (z: Cx): number => {
  if (z.im !== 0) err('Math ERROR')
  return z.re
}

const add = (a: Cx, b: Cx): Cx => cx(a.re + b.re, a.im + b.im)
const sub = (a: Cx, b: Cx): Cx => cx(a.re - b.re, a.im - b.im)
const mul = (a: Cx, b: Cx): Cx =>
  b.im === 0 && a.im === 0 ? cx(a.re * b.re) : cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re)
function div(a: Cx, b: Cx): Cx {
  if (b.re === 0 && b.im === 0) err('Math ERROR')
  if (b.im === 0 && a.im === 0) return cx(a.re / b.re)
  const d = b.re * b.re + b.im * b.im
  return cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d)
}
const abs = (z: Cx) => Math.hypot(z.re, z.im)

function toRad(ctx: EvalCtx, x: number): number {
  if (ctx.angle === 'deg') return (x % 360) * (Math.PI / 180)
  if (ctx.angle === 'gra') return (x % 400) * (Math.PI / 200)
  return x
}
function fromRad(ctx: EvalCtx, r: number): number {
  if (ctx.angle === 'deg') return (r * 180) / Math.PI
  if (ctx.angle === 'gra') return (r * 200) / Math.PI
  return r
}
/** Một góc vuông theo đơn vị đang đặt: để sin 180° ra đúng 0, tan 90° báo lỗi. */
const quarter = (ctx: EvalCtx) => (ctx.angle === 'deg' ? 90 : ctx.angle === 'gra' ? 100 : Math.PI / 2)

function trig(ctx: EvalCtx, f: 'sin' | 'cos' | 'tan', x: number): number {
  const q = x / quarter(ctx)
  if (ctx.angle !== 'rad' && Number.isInteger(q)) {
    const k = ((q % 4) + 4) % 4
    if (f === 'sin') return [0, 1, 0, -1][k]
    if (f === 'cos') return [1, 0, -1, 0][k]
    if (k % 2 === 1) err('Math ERROR')
    return 0
  }
  if (Math.abs(x) >= (ctx.angle === 'rad' ? 1.57e8 : 9e9)) err('Math ERROR')
  const r = toRad(ctx, x)
  const s = Math.sin(r)
  const c = Math.cos(r)
  if (f === 'sin') return Math.abs(s) < 1e-15 ? 0 : s
  if (f === 'cos') return Math.abs(c) < 1e-15 ? 0 : c
  if (Math.abs(c) < 1e-15) err('Math ERROR')
  return Math.abs(s) < 1e-15 ? 0 : s / c
}

const isInt = (x: number) => Number.isInteger(x) || Math.abs(x - Math.round(x)) < 1e-9 * Math.max(1, Math.abs(x))

function intArg(x: number, min = -1e10, max = 1e10): number {
  if (!isInt(x)) err('Math ERROR')
  const n = Math.round(x)
  if (n < min || n >= max) err('Math ERROR')
  return n
}

function factorial(x: number): number {
  const n = intArg(x, 0, 70)
  let r = 1
  for (let i = 2; i <= n; i++) r *= i
  return r
}

function gcd2(a: number, b: number): number {
  a = Math.abs(a)
  b = Math.abs(b)
  while (b) [a, b] = [b, a % b]
  return a
}

/** Luỹ thừa số thực như máy: (−8)^(1/3) = −2 (mũ hữu tỉ mẫu lẻ). */
function realPow(a: number, b: number): number {
  if (a === 0 && b <= 0) err('Math ERROR')
  if (a >= 0 || Number.isInteger(b)) return a ** b
  // Mũ hữu tỉ p/q, q lẻ.
  for (let q = 3; q <= 99; q += 2) {
    const p = b * q
    if (Math.abs(p - Math.round(p)) < 1e-9) {
      const v = Math.abs(a) ** b
      return Math.round(p) % 2 === 0 ? v : -v
    }
  }
  return err('Math ERROR')
}

function cpow(ctx: EvalCtx, a: Cx, b: Cx): Cx {
  if (a.im === 0 && b.im === 0) {
    if (a.re < 0 && !Number.isInteger(b.re) && ctx.complex) return cpowGeneral(a, b)
    return cx(realPow(a.re, b.re))
  }
  if (b.im === 0 && Number.isInteger(b.re) && Math.abs(b.re) <= 1e4) {
    let n = Math.abs(b.re)
    let base = a
    let r = cx(1)
    while (n > 0) {
      if (n & 1) r = mul(r, base)
      base = mul(base, base)
      n >>= 1
    }
    return b.re < 0 ? div(cx(1), r) : r
  }
  return cpowGeneral(a, b)
}

function cpowGeneral(a: Cx, b: Cx): Cx {
  if (a.re === 0 && a.im === 0) return err('Math ERROR')
  const lr = Math.log(abs(a))
  const th = Math.atan2(a.im, a.re)
  const re = b.re * lr - b.im * th
  const im = b.re * th + b.im * lr
  const m = Math.exp(re)
  return cx(m * Math.cos(im), m * Math.sin(im))
}

function csqrt(ctx: EvalCtx, z: Cx): Cx {
  if (z.im === 0) {
    if (z.re >= 0) return cx(Math.sqrt(z.re))
    if (!ctx.complex) err('Math ERROR')
    return cx(0, Math.sqrt(-z.re))
  }
  const m = abs(z)
  const re = Math.sqrt((m + z.re) / 2)
  const im = Math.sign(z.im) * Math.sqrt((m - z.re) / 2)
  return cx(re, im)
}

// ── Ma trận, vectơ ─────────────────────────────────────────────────────────

const dimErr = () => err('Dimension ERROR')

function matMul(a: number[][], b: number[][]): number[][] {
  if (a[0].length !== b.length) dimErr()
  return a.map((row) => b[0].map((_, j) => row.reduce((s, v, k) => s + v * b[k][j], 0)))
}

export function det(m: number[][]): number {
  const n = m.length
  if (n !== m[0].length) dimErr()
  const a = m.map((r) => r.slice())
  let d = 1
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r
    if (a[p][c] === 0) return 0
    if (p !== c) {
      ;[a[p], a[c]] = [a[c], a[p]]
      d = -d
    }
    d *= a[c][c]
    for (let r = c + 1; r < n; r++) {
      const f = a[r][c] / a[c][c]
      for (let k = c; k < n; k++) a[r][k] -= f * a[c][k]
    }
  }
  return Math.abs(d) < 1e-12 ? 0 : d
}

function matInv(m: number[][]): number[][] {
  const n = m.length
  if (n !== m[0].length) dimErr()
  const a = m.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r
    if (Math.abs(a[p][c]) < 1e-12) err('Math ERROR')
    ;[a[p], a[c]] = [a[c], a[p]]
    const pv = a[c][c]
    for (let k = 0; k < 2 * n; k++) a[c][k] /= pv
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = a[r][c]
      for (let k = 0; k < 2 * n; k++) a[r][k] -= f * a[c][k]
    }
  }
  return a.map((r) => r.slice(n))
}

const mat = (m: number[][]): Mat => ({ k: 'mat', m: m.map((r) => r.map(clean)) })
const vec = (v: number[]): Vec => ({ k: 'vec', v: v.map(clean) })
function clean(x: number): number {
  if (!Number.isFinite(x) || Math.abs(x) >= LIMIT) err('Math ERROR')
  return Math.abs(x) < 1e-13 ? 0 : x
}

function cross(a: number[], b: number[]): number[] {
  if (a.length !== b.length) dimErr()
  const [a1, a2, a3 = 0] = a
  const [b1, b2, b3 = 0] = b
  return [a2 * b3 - a3 * b2, a3 * b1 - a1 * b3, a1 * b2 - a2 * b1]
}
const dot = (a: number[], b: number[]) => {
  if (a.length !== b.length) dimErr()
  return a.reduce((s, v, i) => s + v * b[i], 0)
}
const norm = (a: number[]) => Math.hypot(...a)

// ── Base-N ─────────────────────────────────────────────────────────────────

const toU32 = (n: number) => n >>> 0
function toI32(ctx: EvalCtx, x: number): number {
  const t = Math.trunc(x)
  if (ctx.radix === 10) {
    if (t < -2147483648 || t > 2147483647) err('Math ERROR')
    return t
  }
  if (t < -2147483648 || t > 4294967295) err('Math ERROR')
  return t | 0
}

function parseRadix(text: string, radix: number): number {
  if (text.includes('.')) err('Syntax ERROR')
  const digits = '0123456789ABCDEF'.slice(0, radix)
  let v = 0
  for (const ch of text) {
    const d = digits.indexOf(ch)
    if (d < 0) err('Syntax ERROR')
    v = v * radix + d
  }
  if (radix === 10) {
    if (v > 2147483647) err('Math ERROR')
    return v
  }
  if (v > 4294967295) err('Math ERROR')
  return v | 0
}

// ── Duyệt cây ──────────────────────────────────────────────────────────────

const PREFIX_RADIX: Partial<Record<TokId, 2 | 8 | 10 | 16>> = { preD: 10, preH: 16, preB: 2, preO: 8 }

export function evaluate(ast: Ast, ctx: EvalCtx): Value {
  return new Evaluator(ctx).run(ast)
}

class Evaluator {
  private readonly ctx: EvalCtx

  constructor(ctx: EvalCtx) {
    this.ctx = ctx
  }

  run(ast: Ast): Value {
    try {
      const v = this.ev(ast)
      return isScalar(v) ? chk(this.ctx, v) : v
    } catch (e) {
      if (e instanceof SyntaxError580) throw new CalcError('Syntax ERROR')
      throw e
    }
  }

  private sc(ast: Ast): Cx {
    const v = this.ev(ast)
    if (isScalar(v)) return v
    if ('k' in v && v.k === 'pair' && v.kind === 'divR') return cx(v.a)
    return err(isMat(v) || isVec(v) ? 'Dimension ERROR' : 'Syntax ERROR')
  }

  private re(ast: Ast): number {
    return real(this.sc(ast))
  }

  private ev(ast: Ast): Value {
    const ctx = this.ctx
    switch (ast.k) {
      case 'num':
        if (ctx.radix) return cx(parseRadix(ast.text, ctx.radix))
        if (Number.isNaN(ast.v)) err('Syntax ERROR')
        return cx(ast.v)
      case 'atom':
        return this.atom(ast.id)
      case 'neg': {
        const v = this.ev(ast.a)
        if (isMat(v)) return mat(v.m.map((r) => r.map((x) => -x)))
        if (isVec(v)) return vec(v.v.map((x) => -x))
        const z = this.sc(ast.a)
        return this.out(cx(-z.re, -z.im))
      }
      case 'pre': {
        if (!ctx.radix) err('Syntax ERROR')
        const r = PREFIX_RADIX[ast.id]!
        if (ast.a.k !== 'num') err('Syntax ERROR')
        return cx(parseRadix((ast.a as { text: string }).text, r))
      }
      case 'dms': {
        const [d, m = cx(0), s = cx(0)] = ast.parts.map((p) => this.sc(p))
        const sign = real(d) < 0 ? -1 : 1
        return cx(real(d) + sign * (real(m) / 60 + real(s) / 3600))
      }
      case 'post':
        return this.post(ast.id, ast.a)
      case 'bin':
        return this.bin(ast.op, ast.a, ast.b)
      case 'call':
        return this.call(ast.id, ast.args)
      case 'tpl':
        return this.tpl(ast)
      case 'rel': {
        const a = this.sc(ast.a)
        const b = this.sc(ast.b)
        return { k: 'bool', v: compare(ast.op, a, b) }
      }
    }
  }

  /** Base-N: mọi kết quả trung gian là số nguyên 32 bit. */
  private out(z: Cx): Cx {
    const c = chk(this.ctx, z)
    return this.ctx.radix ? cx(toI32(this.ctx, c.re)) : c
  }

  private atom(id: TokId): Value {
    const ctx = this.ctx
    if (id === 'x' && ctx.bound) return cx(ctx.bound.x)
    switch (id) {
      case 'pi':
        return cx(Math.PI)
      case 'e':
        return cx(Math.E)
      case 'i':
        if (!ctx.complex) err('Syntax ERROR')
        return cx(0, 1)
      case 'Ans':
        return ctx.ans
      case 'PreAns':
        return ctx.preAns
      case 'Ran':
        return cx(Math.floor(ctx.random() * 1000) / 1000)
    }
    if (id in ctx.vars) return ctx.vars[id as MemVar]
    if (id.startsWith('Mat')) {
      const m = ctx.mats[id as MatName]
      if (!m) dimErr()
      return { k: 'mat', m: m! }
    }
    if (id.startsWith('Vct')) {
      const v = ctx.vcts[id as VctName]
      if (!v) dimErr()
      return { k: 'vec', v: v! }
    }
    if (id.startsWith('s') && ctx.stat) {
      const v = ctx.stat[id]
      if (v === undefined || !Number.isFinite(v)) err('Math ERROR')
      return cx(v!)
    }
    return err('Syntax ERROR')
  }

  private post(id: TokId, a: Ast): Value {
    const ctx = this.ctx
    const v = this.ev(a)
    if (isMat(v)) {
      if (id === 'sq') return mat(matMul(v.m, v.m))
      if (id === 'cube') return mat(matMul(matMul(v.m, v.m), v.m))
      if (id === 'inv') return mat(matInv(v.m))
      return dimErr()
    }
    if (isVec(v)) return dimErr()
    const z = this.sc(a)
    switch (id) {
      case 'sq':
        return this.out(mul(z, z))
      case 'cube':
        return this.out(mul(mul(z, z), z))
      case 'inv':
        return this.out(div(cx(1), z))
      case 'fact':
        return cx(factorial(real(z)))
      case 'pct':
        return this.out(div(z, cx(100)))
      case 'degU':
      case 'radU':
      case 'graU': {
        const x = real(z)
        const rad = id === 'degU' ? (x * Math.PI) / 180 : id === 'graU' ? (x * Math.PI) / 200 : x
        return cx(fromRad(ctx, rad))
      }
      case 'toPolar':
      case 'toRect':
        return z
      case 'engk':
      case 'engM':
      case 'engG':
      case 'engT':
      case 'engP':
      case 'engm':
      case 'engu':
      case 'engn':
      case 'engp':
      case 'engf':
        return this.out(mul(z, cx(ENG_SCALE[id])))
      case 'yhat': {
        if (!ctx.stat?.predictY) err('Syntax ERROR')
        return cx(ctx.stat!.predictY!(real(z)))
      }
      case 'xhat':
      case 'xhat1':
      case 'xhat2': {
        if (!ctx.stat?.predictX) err('Syntax ERROR')
        const xs = ctx.stat!.predictX!(real(z))
        const pick = id === 'xhat2' ? xs[1] : xs[0]
        if (pick === undefined || !Number.isFinite(pick)) err('Math ERROR')
        return cx(pick)
      }
    }
    return err('Syntax ERROR')
  }

  private bin(op: TokId | '^' | 'impl', aAst: Ast, bAst: Ast): Value {
    const ctx = this.ctx
    if (ctx.radix && (op === 'and' || op === 'or' || op === 'xor' || op === 'xnor')) {
      const a = toU32(real(this.sc(aAst)))
      const b = toU32(real(this.sc(bAst)))
      const r = op === 'and' ? a & b : op === 'or' ? a | b : op === 'xor' ? a ^ b : ~(a ^ b)
      return cx(r | 0)
    }
    const a = this.ev(aAst)
    const b = this.ev(bAst)
    if (!isScalar(a) || !isScalar(b)) return this.binStruct(op, a, b, aAst, bAst)

    switch (op) {
      case '+':
        return this.out(add(a, b))
      case '-':
        return this.out(sub(a, b))
      case '*':
      case 'impl':
        return this.out(mul(a, b))
      case '/':
        return this.out(div(a, b))
      case '^':
        return this.out(cpow(ctx, a, b))
      case 'divR': {
        const x = intArg(real(a), 0)
        const y = intArg(real(b), 0)
        if (y === 0) err('Math ERROR')
        return { k: 'pair', kind: 'divR', a: Math.floor(x / y), b: x % y }
      }
      case 'nPr':
      case 'nCr': {
        const n = intArg(real(a), 0)
        const r = intArg(real(b), 0)
        if (r > n) err('Math ERROR')
        let v = 1
        for (let k = 0; k < r; k++) v = (v * (n - k)) / (op === 'nCr' ? k + 1 : 1)
        return this.out(cx(Math.round(v)))
      }
      case 'angle': {
        const r = real(a)
        const t = toRad(ctx, real(b))
        return this.out(cx(r * Math.cos(t), r * Math.sin(t)))
      }
    }
    return err('Syntax ERROR')
  }

  private binStruct(op: string, a: Value, b: Value, aAst: Ast, bAst: Ast): Value {
    if (('k' in a && (a.k === 'pair' || a.k === 'bool')) || ('k' in b && (b.k === 'pair' || b.k === 'bool'))) {
      return this.bin(op as TokId, isPairDiv(a) ? numAst(a) : aAst, isPairDiv(b) ? numAst(b) : bAst)
    }
    if (isMat(a) || isMat(b)) {
      if (isVec(a) || isVec(b)) {
        // Ma trận × vectơ cột.
        if (op === '*' || op === 'impl') {
          if (isMat(a) && isVec(b)) return vec(matMul(a.m, b.v.map((x) => [x])).map((r) => r[0]))
        }
        return dimErr()
      }
      if (isMat(a) && isMat(b)) {
        if (op === '+' || op === '-') {
          if (a.m.length !== b.m.length || a.m[0].length !== b.m[0].length) dimErr()
          return mat(a.m.map((r, i) => r.map((x, j) => (op === '+' ? x + b.m[i][j] : x - b.m[i][j]))))
        }
        if (op === '*' || op === 'impl') return mat(matMul(a.m, b.m))
        return dimErr()
      }
      const M = (isMat(a) ? a : b) as Mat
      const s = real((isMat(a) ? b : a) as Cx)
      if (op === '*' || op === 'impl') return mat(M.m.map((r) => r.map((x) => x * s)))
      if (op === '/' && isMat(a)) {
        if (s === 0) err('Math ERROR')
        return mat(M.m.map((r) => r.map((x) => x / s)))
      }
      if (op === '^' && isMat(a)) {
        const n = intArg(s, 0, 100)
        let r: number[][] = a.m.map((row, i) => row.map((_, j) => (i === j ? 1 : 0)))
        for (let k = 0; k < n; k++) r = matMul(r, a.m)
        return mat(r)
      }
      return dimErr()
    }
    if (isVec(a) && isVec(b)) {
      if (op === '+' || op === '-') {
        if (a.v.length !== b.v.length) dimErr()
        return vec(a.v.map((x, i) => (op === '+' ? x + b.v[i] : x - b.v[i])))
      }
      if (op === 'dot') return cx(clean(dot(a.v, b.v)))
      if (op === '*' || op === 'impl') return vec(cross(a.v, b.v))
      return dimErr()
    }
    const V = (isVec(a) ? a : b) as Vec
    const s = real((isVec(a) ? b : a) as Cx)
    if (op === '*' || op === 'impl') return vec(V.v.map((x) => x * s))
    if (op === '/' && isVec(a)) {
      if (s === 0) err('Math ERROR')
      return vec(V.v.map((x) => x / s))
    }
    return dimErr()
  }

  private call(id: TokId, args: Ast[]): Value {
    const ctx = this.ctx
    const need = (n: number) => {
      if (args.length !== n) err('Syntax ERROR')
    }
    // Các hàm nhận ma trận / vectơ.
    switch (id) {
      case 'det': {
        need(1)
        const v = this.ev(args[0])
        if (!isMat(v)) return dimErr()
        return cx(det(v.m))
      }
      case 'Trn': {
        need(1)
        const v = this.ev(args[0])
        if (!isMat(v)) return dimErr()
        return mat(v.m[0].map((_, j) => v.m.map((r) => r[j])))
      }
      case 'Identity': {
        need(1)
        const n = intArg(this.re(args[0]), 1, 5)
        return mat(Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j): number => (i === j ? 1 : 0))))
      }
      case 'UnitV': {
        need(1)
        const v = this.ev(args[0])
        if (!isVec(v)) return dimErr()
        const n = norm(v.v)
        if (n === 0) err('Math ERROR')
        return vec(v.v.map((x) => x / n))
      }
      case 'Angle': {
        need(2)
        const a = this.ev(args[0])
        const b = this.ev(args[1])
        if (!isVec(a) || !isVec(b)) return dimErr()
        const d = norm(a.v) * norm(b.v)
        if (d === 0) err('Math ERROR')
        const c = Math.max(-1, Math.min(1, dot(a.v, b.v) / d))
        return cx(fromRad(ctx, Math.acos(c)))
      }
      case 'Abs': {
        need(1)
        return this.absOf(this.ev(args[0]))
      }
    }

    const v = args.map((a) => this.sc(a))
    const r = (i: number) => real(v[i])
    const angleOut = (rad: number) => cx(fromRad(ctx, rad))
    switch (id) {
      case 'sin':
      case 'cos':
      case 'tan':
        need(1)
        return cx(trig(ctx, id, r(0)))
      case 'asin':
      case 'acos': {
        need(1)
        const x = r(0)
        if (x < -1 || x > 1) err('Math ERROR')
        return angleOut(id === 'asin' ? Math.asin(x) : Math.acos(x))
      }
      case 'atan':
        need(1)
        return angleOut(Math.atan(r(0)))
      case 'sinh':
        need(1)
        return this.out(cx(Math.sinh(r(0))))
      case 'cosh':
        need(1)
        return this.out(cx(Math.cosh(r(0))))
      case 'tanh':
        need(1)
        return cx(Math.tanh(r(0)))
      case 'asinh':
        need(1)
        return cx(Math.asinh(r(0)))
      case 'acosh':
        need(1)
        if (r(0) < 1) err('Math ERROR')
        return cx(Math.acosh(r(0)))
      case 'atanh':
        need(1)
        if (r(0) <= -1 || r(0) >= 1) err('Math ERROR')
        return cx(Math.atanh(r(0)))
      case 'ln':
        need(1)
        if (r(0) <= 0) err('Math ERROR')
        return cx(Math.log(r(0)))
      case 'log': {
        if (args.length === 2) return cx(logab(r(0), r(1)))
        need(1)
        if (r(0) <= 0) err('Math ERROR')
        const x = r(0)
        const l = Math.log10(x)
        return cx(Math.abs(l - Math.round(l)) < 1e-13 ? Math.round(l) : l)
      }
      case 'Pol': {
        need(2)
        const x = r(0)
        const y = r(1)
        if (x === 0 && y === 0) err('Math ERROR')
        return { k: 'pair', kind: 'pol', a: Math.hypot(x, y), b: fromRad(ctx, Math.atan2(y, x)) }
      }
      case 'Rec': {
        need(2)
        const rr = r(0)
        const t = r(1)
        const c = trig(ctx, 'cos', t)
        const s = trig(ctx, 'sin', t)
        return { k: 'pair', kind: 'rec', a: clean(rr * c), b: clean(rr * s) }
      }
      case 'GCD':
      case 'LCM': {
        if (args.length < 2) err('Syntax ERROR')
        const ns = v.map((z) => intArg(real(z), -1e10, 1e10))
        if (id === 'GCD') return cx(ns.reduce(gcd2))
        if (ns.some((n) => n === 0)) err('Math ERROR')
        return this.out(cx(ns.reduce((a, b) => Math.abs((a / gcd2(a, b)) * b))))
      }
      case 'Int':
        need(1)
        return cx(Math.trunc(r(0)))
      case 'Intg':
        need(1)
        return cx(Math.floor(r(0)))
      case 'Rnd':
        need(1)
        return cx(ctx.rnd(r(0)))
      case 'RanInt': {
        need(2)
        const a = intArg(r(0))
        const b = intArg(r(1))
        if (a >= b) err('Math ERROR')
        return cx(a + Math.floor(ctx.random() * (b - a + 1)))
      }
      case 'Conjg':
        need(1)
        return cx(v[0].re, -v[0].im)
      case 'Arg':
        need(1)
        if (v[0].re === 0 && v[0].im === 0) err('Math ERROR')
        return angleOut(Math.atan2(v[0].im, v[0].re))
      case 'ReP':
        need(1)
        return cx(v[0].re)
      case 'ImP':
        need(1)
        return cx(v[0].im)
      case 'Not':
        need(1)
        if (!ctx.radix) err('Syntax ERROR')
        return cx(~toU32(r(0)) | 0)
      case 'Neg':
        need(1)
        if (!ctx.radix) err('Syntax ERROR')
        return cx(-r(0) | 0)
    }
    return err('Syntax ERROR')
  }

  private absOf(v: Value): Value {
    if (isMat(v)) return mat(v.m.map((r) => r.map(Math.abs)))
    if (isVec(v)) return cx(clean(norm(v.v)))
    if (!isScalar(v)) return err('Syntax ERROR')
    return cx(abs(v))
  }

  private withX<T>(fn: () => T, x: number): T {
    const prev = this.ctx.bound
    this.ctx.bound = { x }
    try {
      return fn()
    } finally {
      this.ctx.bound = prev
    }
  }

  private fnOfX(body: Ast): (x: number) => number {
    return (x: number) => this.withX(() => real(chk(this.ctx, this.sc(body))), x)
  }

  private tpl(ast: Extract<Ast, { k: 'tpl' }>): Value {
    const ctx = this.ctx
    const [s0, s1, s2] = ast.s
    switch (ast.t) {
      case 'frac': {
        const a = this.ev(s0)
        const b = this.ev(s1)
        if (isMat(a) || isVec(a)) return this.binStruct('/', a, b, s0, s1)
        return this.out(div(this.sc(s0), this.sc(s1)))
      }
      case 'mixed': {
        const w = this.re(s0)
        const f = this.re(s1) / this.re(s2)
        if (this.re(s2) === 0) err('Math ERROR')
        return cx(w < 0 ? w - f : w + f)
      }
      case 'sqrt':
        return this.out(csqrt(ctx, this.sc(s0)))
      case 'root': {
        const n = this.re(s0)
        const x = this.sc(s1)
        if (n === 0) err('Math ERROR')
        if (x.im === 0 && x.re < 0 && Number.isInteger(n) && Math.abs(n) % 2 === 1) return cx(-((-x.re) ** (1 / n)))
        if (x.im === 0 && x.re < 0 && !ctx.complex) err('Math ERROR')
        return this.out(cpow(ctx, x, cx(1 / n)))
      }
      case 'logab':
        return cx(logab(this.re(s0), this.re(s1)))
      case 'abs':
        return this.absOf(this.ev(s0))
      case 'int': {
        const a = this.re(s1)
        const b = this.re(s2)
        const res = integrate(this.fnOfX(s0), a, b)
        if (!res.ok) err('Time Out')
        return cx(clean((res as { value: number }).value))
      }
      case 'deriv': {
        const x0 = this.re(s1)
        const res = derivative(this.fnOfX(s0), x0)
        if (!res.ok) err('Math ERROR')
        return cx(clean((res as { value: number }).value))
      }
      case 'sum':
      case 'prod': {
        const a = this.re(s1)
        const b = this.re(s2)
        if (!isInt(a) || !isInt(b) || a > b) err('Math ERROR')
        if (b - a > 1e6) err('Time Out')
        const f = this.fnOfX(s0)
        let acc = ast.t === 'sum' ? 0 : 1
        for (let k = Math.round(a); k <= Math.round(b); k++) acc = ast.t === 'sum' ? acc + f(k) : acc * f(k)
        return this.out(cx(acc))
      }
      case 'pow':
      case 'exp10':
      case 'recur':
        return err('Syntax ERROR')
    }
  }
}

function isPairDiv(v: Value): v is Pair {
  return 'k' in v && v.k === 'pair' && v.kind === 'divR'
}
function numAst(p: Pair): Ast {
  return { k: 'num', v: p.a, text: String(p.a) }
}

function logab(a: number, b: number): number {
  if (a <= 0 || a === 1 || b <= 0) err('Math ERROR')
  const v = Math.log(b) / Math.log(a)
  return Math.abs(v - Math.round(v)) < 1e-13 ? Math.round(v) : v
}

function compare(op: TokId, a: Cx, b: Cx): boolean {
  const tol = 1e-10 * Math.max(1, Math.abs(a.re), Math.abs(b.re))
  const eq = Math.abs(a.re - b.re) <= tol && Math.abs(a.im - b.im) <= tol
  if (op === 'eq') return eq
  if (op === 'ne') return !eq
  if (a.im !== 0 || b.im !== 0) err('Math ERROR')
  if (op === 'gt') return a.re > b.re && !eq
  if (op === 'lt') return a.re < b.re && !eq
  if (op === 'ge') return a.re > b.re || eq
  if (op === 'le') return a.re < b.re || eq
  return err('Syntax ERROR')
}
