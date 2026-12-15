/**
 * Chế độ phương trình của máy (MENU → Phương trình/Hàm): đa thức bậc 2–4 và hệ
 * phương trình bậc nhất 2–4 ẩn.
 *
 * Hệ số đều là số hữu tỉ (trường hợp gần như mọi bài THPT) thì giải CHÍNH XÁC
 * bằng `Frac`: hệ ra phân số, nghiệm đa thức tách hết nghiệm hữu tỉ rồi giải
 * phần bậc hai còn lại bằng căn — ra (1 + √5)/2 chứ không phải 1,618033989.
 * Hệ số vô tỉ (√2, π) thì giải số rồi nhận dạng lại từng nghiệm.
 */

import { Frac } from '../fraction.ts'
import { Surd } from '../surd.ts'
import { exactTex, fractionOf, recognize, type Exact } from './exact.ts'

export interface Root {
  re: number
  im: number
  /** Dạng chính xác của phần thực / phần ảo (nếu có). */
  reExact: Exact | null
  imExact: Exact | null
}

export interface PolyResult {
  roots: Root[]
  /** Chỉ phương trình bậc hai: tọa độ đỉnh parabol, như máy hiện sau hai nghiệm. */
  vertex?: { x: Root; y: Root; kind: 'min' | 'max' }
}

export type PolySolve = { ok: true; result: PolyResult } | { ok: false; error: string }

const exactOfSurd = (s: Surd): Exact => ({ kind: 'surd', s })

function realRoot(s: Surd): Root {
  return { re: s.toNumber(), im: 0, reExact: exactOfSurd(s), imExact: null }
}

function numericRoot(re: number, im: number): Root {
  return { re, im, reExact: recognize(re), imExact: im === 0 ? null : recognize(Math.abs(im)) }
}

/** Hệ số giảm dần [aₙ, …, a₀]; aₙ ≠ 0, n = 2…4. */
export function solvePolynomial(coefs: number[]): PolySolve {
  const n = coefs.length - 1
  if (n < 2 || n > 4) return { ok: false, error: 'Máy giải phương trình bậc 2, 3, 4.' }
  if (!coefs.every(Number.isFinite)) return { ok: false, error: 'Hệ số phải là số.' }
  if (coefs[0] === 0) return { ok: false, error: 'Hệ số bậc cao nhất phải khác 0.' }

  const fracs = coefs.map((c) => fractionOf(c))
  const roots = fracs.every((f): f is Frac => f !== null) ? exactPolyRoots(fracs) : null
  const list = roots ?? numericPolyRoots(coefs)
  const result: PolyResult = { roots: orderRoots(list) }

  if (n === 2) {
    const [a, b, c] = coefs
    const xv = -b / (2 * a)
    const yv = c - (b * b) / (4 * a)
    const fa = fracs[0]
    const fb = fracs[1]
    const fc = fracs[2]
    const exact = fa && fb && fc
    result.vertex = {
      x: exact ? realRoot(Surd.frac(fb.neg().div(Frac.of(2).mul(fa)))) : numericRoot(xv, 0),
      y: exact ? realRoot(Surd.frac(fc.sub(fb.mul(fb).div(Frac.of(4).mul(fa))))) : numericRoot(yv, 0),
      kind: a > 0 ? 'min' : 'max',
    }
  }
  return { ok: true, result }
}

/**
 * Casio liệt kê nghiệm thực trước (giảm dần với bậc hai, như công thức −b ± √Δ
 * với dấu + trước), nghiệm phức sau, phần ảo dương trước. Mỗi nghiệm một lần dù
 * là nghiệm bội.
 */
function orderRoots(roots: Root[]): Root[] {
  const uniq: Root[] = []
  for (const r of roots) {
    if (!uniq.some((u) => Math.abs(u.re - r.re) < 1e-9 * Math.max(1, Math.abs(r.re)) && Math.abs(u.im - r.im) < 1e-9)) uniq.push(r)
  }
  const real = uniq.filter((r) => r.im === 0).sort((p, q) => q.re - p.re)
  const complex = uniq.filter((r) => r.im !== 0).sort((p, q) => q.re - p.re || q.im - p.im)
  return [...real, ...complex]
}

function evalFrac(c: Frac[], x: Frac): Frac {
  return c.reduce((acc, a) => acc.mul(x).add(a), Frac.ZERO)
}

/** Chia đa thức (hệ số giảm dần) cho (x − r). */
function deflate(c: Frac[], r: Frac): Frac[] {
  const out: Frac[] = []
  let acc = Frac.ZERO
  for (let i = 0; i < c.length - 1; i++) {
    acc = acc.mul(r).add(c[i])
    out.push(acc)
  }
  return out
}

function divisors(n: bigint): bigint[] | null {
  const m = n < BigInt(0) ? -n : n
  if (m > BigInt(10_000_000_000)) return null
  const out: bigint[] = []
  for (let i = BigInt(1); i * i <= m; i++) {
    if (m % i === BigInt(0)) {
      out.push(i)
      if (i * i !== m) out.push(m / i)
    }
  }
  return out
}

function rationalRoot(c: Frac[]): Frac | null {
  const L = c.reduce((acc, v) => {
    let a = acc
    let b = v.d
    while (b !== BigInt(0)) [a, b] = [b, a % b]
    return (acc / a) * v.d
  }, BigInt(1))
  const ints = c.map((v) => (v.n * L) / v.d)
  const an = ints[0]
  const a0 = ints[ints.length - 1]
  if (a0 === BigInt(0)) return Frac.ZERO
  const P = divisors(a0)
  const Q = divisors(an)
  if (!P || !Q) return null
  for (const p of P) {
    for (const q of Q) {
      for (const s of [BigInt(1), BigInt(-1)]) {
        const cand = Frac.of(s * p, q)
        if (evalFrac(c, cand).isZero()) return cand
      }
    }
  }
  return null
}

function exactPolyRoots(coefs: Frac[]): Root[] {
  const roots: Root[] = []
  let rest = coefs
  while (rest.length - 1 >= 3) {
    const r = rationalRoot(rest)
    if (!r) break
    roots.push(realRoot(Surd.frac(r)))
    rest = deflate(rest, r)
  }
  const deg = rest.length - 1
  if (deg === 2) {
    const [A, B, C] = rest
    const delta = B.mul(B).sub(Frac.of(4).mul(A).mul(C))
    const twoA = Frac.of(2).mul(A)
    const base = B.neg().div(twoA)
    if (delta.sign() >= 0) {
      const sq = Surd.sqrt(delta)!.mul(Surd.frac(Frac.ONE.div(twoA)))
      roots.push(realRoot(Surd.frac(base).add(sq)), realRoot(Surd.frac(base).sub(sq)))
    } else {
      const im = Surd.sqrt(delta.neg())!.mul(Surd.frac(Frac.ONE.div(twoA.abs())))
      const re = Surd.frac(base)
      roots.push(
        { re: re.toNumber(), im: im.toNumber(), reExact: exactOfSurd(re), imExact: exactOfSurd(im) },
        { re: re.toNumber(), im: -im.toNumber(), reExact: exactOfSurd(re), imExact: exactOfSurd(im) },
      )
    }
  } else if (deg === 1) {
    roots.push(realRoot(Surd.frac(rest[1].neg().div(rest[0]))))
  } else if (deg >= 3) {
    roots.push(...numericPolyRoots(rest.map((f) => f.toNumber())))
  }
  return roots
}

// ── Nghiệm số: Durand–Kerner rồi Newton đánh bóng ───────────────────────────

type C = [number, number]
const cmul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]
const csub = (a: C, b: C): C => [a[0] - b[0], a[1] - b[1]]
const cdiv = (a: C, b: C): C => {
  const d = b[0] * b[0] + b[1] * b[1]
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]
}
function cpoly(c: number[], z: C): C {
  let acc: C = [0, 0]
  for (const a of c) acc = [acc[0] * z[0] - acc[1] * z[1] + a, acc[0] * z[1] + acc[1] * z[0]]
  return acc
}

export function numericPolyRoots(coefs: number[]): Root[] {
  const n = coefs.length - 1
  const monic = coefs.map((c) => c / coefs[0])
  const R = 1 + Math.max(...monic.slice(1).map(Math.abs))
  let z: C[] = Array.from({ length: n }, (_, k) => {
    const ang = (2 * Math.PI * k) / n + 0.4
    return [R * Math.cos(ang), R * Math.sin(ang)] as C
  })
  for (let iter = 0; iter < 2000; iter++) {
    let moved = 0
    z = z.map((zi, i) => {
      let den: C = [1, 0]
      for (let j = 0; j < n; j++) if (j !== i) den = cmul(den, csub(zi, z[j]))
      const delta = cdiv(cpoly(monic, zi), den)
      moved = Math.max(moved, Math.hypot(delta[0], delta[1]))
      return csub(zi, delta)
    })
    if (moved < 1e-15 * R) break
  }
  const dmonic = monic.slice(0, -1).map((c, i) => c * (n - i))
  const roots = z.map((zi) => {
    let w = zi
    for (let k = 0; k < 4; k++) {
      const d = cpoly(dmonic, w)
      if (d[0] === 0 && d[1] === 0) break
      w = csub(w, cdiv(cpoly(monic, w), d))
    }
    if (!Number.isFinite(w[0]) || !Number.isFinite(w[1])) w = zi
    // Phần ảo là nhiễu (nghiệm bội thực hội tụ chậm) thì bỏ.
    const im = Math.abs(w[1]) < 1e-7 * Math.max(1, Math.abs(w[0])) ? 0 : w[1]
    return [w[0], im] as C
  })
  return roots.map(([re, im]) => numericRoot(re, im))
}

// ── Hệ phương trình bậc nhất ───────────────────────────────────────────────

export type LinearResult =
  | { kind: 'unique'; values: Root[] }
  | { kind: 'none' }
  | { kind: 'infinite' }

export type LinearSolve = { ok: true; result: LinearResult } | { ok: false; error: string }

/** Mỗi hàng [a₁, …, aₙ, b] cho a₁x + … + aₙw = b. */
export function solveLinear(rows: number[][]): LinearSolve {
  const n = rows.length
  if (n < 2 || n > 4) return { ok: false, error: 'Máy giải hệ 2, 3 hoặc 4 ẩn.' }
  if (!rows.every((r) => r.length === n + 1 && r.every(Number.isFinite))) return { ok: false, error: 'Hệ số phải là số.' }
  const fr = rows.map((r) => r.map((v) => fractionOf(v)))
  if (fr.every((r) => r.every((v) => v !== null))) return { ok: true, result: exactLinear(fr as Frac[][]) }
  return { ok: true, result: floatLinear(rows) }
}

function exactLinear(m: Frac[][]): LinearResult {
  const n = m.length
  const a = m.map((r) => r.slice())
  let rank = 0
  const pivCol: number[] = []
  for (let col = 0; col < n && rank < n; col++) {
    const p = a.findIndex((r, i) => i >= rank && !r[col].isZero())
    if (p < 0) continue
    ;[a[rank], a[p]] = [a[p], a[rank]]
    const inv = Frac.ONE.div(a[rank][col])
    a[rank] = a[rank].map((v) => v.mul(inv))
    for (let i = 0; i < n; i++) {
      if (i === rank || a[i][col].isZero()) continue
      const k = a[i][col]
      a[i] = a[i].map((v, j) => v.sub(k.mul(a[rank][j])))
    }
    pivCol.push(col)
    rank++
  }
  for (let i = rank; i < n; i++) if (!a[i][n].isZero()) return { kind: 'none' }
  if (rank < n) return { kind: 'infinite' }
  return { kind: 'unique', values: a.map((r) => realRoot(Surd.frac(r[n]))) }
}

function floatLinear(m: number[][]): LinearResult {
  const n = m.length
  const a = m.map((r) => r.slice())
  const scale = Math.max(...m.flat().map(Math.abs), 1)
  const eps = 1e-11 * scale
  let rank = 0
  for (let col = 0; col < n && rank < n; col++) {
    let p = -1
    for (let i = rank; i < n; i++) if (Math.abs(a[i][col]) > eps && (p < 0 || Math.abs(a[i][col]) > Math.abs(a[p][col]))) p = i
    if (p < 0) continue
    ;[a[rank], a[p]] = [a[p], a[rank]]
    const piv = a[rank][col]
    a[rank] = a[rank].map((v) => v / piv)
    for (let i = 0; i < n; i++) {
      if (i === rank) continue
      const k = a[i][col]
      a[i] = a[i].map((v, j) => v - k * a[rank][j])
    }
    rank++
  }
  for (let i = rank; i < n; i++) if (Math.abs(a[i][n]) > eps) return { kind: 'none' }
  if (rank < n) return { kind: 'infinite' }
  return { kind: 'unique', values: a.map((r) => numericRoot(r[n], 0)) }
}

// ── Hiển thị ─────────────────────────────────────────────────────────────────

/** `\frac{1 + \sqrt{5}}{2}`, `-\frac{1}{2} + \frac{\sqrt{3}}{2}i`. */
export function rootTex(r: Root, decimal: (x: number) => string): string {
  const re = r.reExact ? exactTex(r.reExact) : decimal(r.re)
  if (r.im === 0) return re
  const imAbs = r.imExact ? exactTex(r.imExact) : decimal(Math.abs(r.im))
  const imPart = imAbs === '1' ? 'i' : /[+-]/.test(imAbs.slice(1)) ? `\\left(${imAbs}\\right)i` : `${imAbs}i`
  const sign = r.im < 0 ? '-' : '+'
  if (r.re === 0) return `${r.im < 0 ? '-' : ''}${imPart}`
  return `${re} ${sign} ${imPart}`
}
