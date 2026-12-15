/**
 * Thống kê (MENU 6) và phân phối xác suất (MENU 7) của máy.
 *
 * Tứ phân vị theo cách của Casio: chia đôi dãy đã sắp, n lẻ thì BỎ số trung vị,
 * Q₁ / Q₃ là trung vị của nửa dưới / nửa trên.
 */

import type { StatVars } from './evaluate.ts'

export type StatType = '1var' | 'lin' | 'quad' | 'log' | 'exp' | 'abx' | 'pow' | 'inv'

export const STAT_TYPES: { id: StatType; label: string }[] = [
  { id: '1var', label: '1-Variable' },
  { id: 'lin', label: 'y=a+bx' },
  { id: 'quad', label: 'y=a+bx+cx²' },
  { id: 'log', label: 'y=a+b·ln(x)' },
  { id: 'exp', label: 'y=a·e^(bx)' },
  { id: 'abx', label: 'y=a·b^x' },
  { id: 'pow', label: 'y=a·x^b' },
  { id: 'inv', label: 'y=a+b/x' },
]

export interface StatRow {
  x: number
  y: number
  f: number
}

function median(sorted: number[]): number {
  const n = sorted.length
  if (n === 0) return NaN
  const h = Math.floor(n / 2)
  return n % 2 ? sorted[h] : (sorted[h - 1] + sorted[h]) / 2
}

/** Dãy giá trị đã sắp, mỗi giá trị lặp theo tần số (tần số không nguyên thì không tính được tứ phân vị). */
function expand(vals: number[], freqs: number[]): number[] | null {
  const out: number[] = []
  for (let i = 0; i < vals.length; i++) {
    if (!Number.isInteger(freqs[i]) || freqs[i] > 1e5) return null
    for (let k = 0; k < freqs[i]; k++) out.push(vals[i])
  }
  return out.sort((a, b) => a - b)
}

function quartiles(vals: number[], freqs: number[]): { q1: number; med: number; q3: number } {
  const s = expand(vals, freqs)
  if (!s || s.length === 0) return { q1: NaN, med: NaN, q3: NaN }
  const n = s.length
  const h = Math.floor(n / 2)
  if (n === 1) return { q1: s[0], med: s[0], q3: s[0] }
  return { q1: median(s.slice(0, h)), med: median(s), q3: median(s.slice(n % 2 ? h + 1 : h)) }
}

function linFit(X: number[], Y: number[], F: number[]) {
  let n = 0
  let sx = 0
  let sy = 0
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (let i = 0; i < X.length; i++) {
    const f = F[i]
    n += f
    sx += f * X[i]
    sy += f * Y[i]
    sxx += f * X[i] * X[i]
    syy += f * Y[i] * Y[i]
    sxy += f * X[i] * Y[i]
  }
  const dx = n * sxx - sx * sx
  const dy = n * syy - sy * sy
  const b = (n * sxy - sx * sy) / dx
  const a = (sy - b * sx) / n
  const r = (n * sxy - sx * sy) / Math.sqrt(dx * dy)
  return { a, b, r }
}

function solve3(A: number[][], B: number[]): number[] {
  const m = A.map((row, i) => [...row, B[i]])
  for (let c = 0; c < 3; c++) {
    let p = c
    for (let r = c + 1; r < 3; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r
    ;[m[p], m[c]] = [m[c], m[p]]
    for (let r = 0; r < 3; r++) {
      if (r === c) continue
      const f = m[r][c] / m[c][c]
      for (let k = c; k < 4; k++) m[r][k] -= f * m[c][k]
    }
  }
  return m.map((row, i) => row[3] / m[i][i])
}

/** Mọi đại lượng thống kê cho bảng số liệu — giá trị không tính được để NaN (máy báo Math ERROR khi dùng). */
export function statVars(type: StatType, rows: StatRow[]): StatVars {
  const X = rows.map((r) => r.x)
  const Y = rows.map((r) => r.y)
  const F = rows.map((r) => r.f)
  const sum = (g: (i: number) => number) => rows.reduce((s, _, i) => s + F[i] * g(i), 0)
  const n = F.reduce((s, f) => s + f, 0)
  const Sx = sum((i) => X[i])
  const Sx2 = sum((i) => X[i] ** 2)
  const xbar = Sx / n
  const varX = sum((i) => (X[i] - xbar) ** 2) / n
  const v: StatVars = {
    sN: n,
    sSx: Sx,
    sSx2: Sx2,
    sXbar: xbar,
    sVarX: varX,
    sSigX: Math.sqrt(varX),
    sVarSX: (varX * n) / (n - 1),
    sSX: Math.sqrt((varX * n) / (n - 1)),
    sMinX: rows.length ? Math.min(...X) : NaN,
    sMaxX: rows.length ? Math.max(...X) : NaN,
  }
  if (type === '1var') {
    const q = quartiles(X, F)
    v.sQ1 = q.q1
    v.sMed = q.med
    v.sQ3 = q.q3
    return v
  }
  const Sy = sum((i) => Y[i])
  const ybar = Sy / n
  const varY = sum((i) => (Y[i] - ybar) ** 2) / n
  Object.assign(v, {
    sSy: Sy,
    sSy2: sum((i) => Y[i] ** 2),
    sYbar: ybar,
    sVarY: varY,
    sSigY: Math.sqrt(varY),
    sVarSY: (varY * n) / (n - 1),
    sSY: Math.sqrt((varY * n) / (n - 1)),
    sSxy: sum((i) => X[i] * Y[i]),
    sSx3: sum((i) => X[i] ** 3),
    sSx2y: sum((i) => X[i] ** 2 * Y[i]),
    sSx4: sum((i) => X[i] ** 4),
    sMinY: rows.length ? Math.min(...Y) : NaN,
    sMaxY: rows.length ? Math.max(...Y) : NaN,
  })

  if (type === 'quad') {
    const s = (p: number, q: number) => sum((i) => X[i] ** p * Y[i] ** q)
    const [a, b, c] = solve3(
      [
        [n, s(1, 0), s(2, 0)],
        [s(1, 0), s(2, 0), s(3, 0)],
        [s(2, 0), s(3, 0), s(4, 0)],
      ],
      [s(0, 1), s(1, 1), s(2, 1)],
    )
    v.sA = a
    v.sB = b
    v.sC = c
    v.predictY = (x) => a + b * x + c * x * x
    v.predictX = (y) => {
      const d = b * b - 4 * c * (a - y)
      if (d < 0) return []
      return [(-b + Math.sqrt(d)) / (2 * c), (-b - Math.sqrt(d)) / (2 * c)]
    }
    return v
  }

  const tx = (x: number) => (type === 'log' || type === 'pow' ? Math.log(x) : type === 'inv' ? 1 / x : x)
  const ty = (y: number) => (type === 'exp' || type === 'abx' || type === 'pow' ? Math.log(y) : y)
  const fit = linFit(X.map(tx), Y.map(ty), F)
  const expA = type === 'exp' || type === 'abx' || type === 'pow'
  const a = expA ? Math.exp(fit.a) : fit.a
  const b = type === 'abx' ? Math.exp(fit.b) : fit.b
  v.sA = a
  v.sB = b
  v.sR = fit.r
  const models: Record<Exclude<StatType, '1var' | 'quad'>, [(x: number) => number, (y: number) => number]> = {
    lin: [(x) => a + b * x, (y) => (y - a) / b],
    log: [(x) => a + b * Math.log(x), (y) => Math.exp((y - a) / b)],
    exp: [(x) => a * Math.exp(b * x), (y) => Math.log(y / a) / b],
    abx: [(x) => a * b ** x, (y) => Math.log(y / a) / Math.log(b)],
    pow: [(x) => a * x ** b, (y) => (y / a) ** (1 / b)],
    inv: [(x) => a + b / x, (y) => b / (y - a)],
  }
  const [yh, xh] = models[type]
  v.predictY = yh
  v.predictX = (y) => [xh(y)]
  return v
}

// ── Phân phối ──────────────────────────────────────────────────────────────

/** erf với sai số ~1e-15: chuỗi Taylor khi |x| nhỏ, liên phân số cho erfc khi lớn. */
export function erf(x: number): number {
  const ax = Math.abs(x)
  if (ax < 2.5) {
    let term = x
    let s = x
    for (let n = 1; n < 200; n++) {
      term *= (-x * x) / n
      const add = term / (2 * n + 1)
      s += add
      if (Math.abs(add) < 1e-17 * Math.abs(s)) break
    }
    return (2 / Math.sqrt(Math.PI)) * s
  }
  return Math.sign(x) * (1 - erfcLarge(ax))
}

function erfcLarge(x: number): number {
  // Liên phân số Lentz cho erfc(x), x ≥ 2.5.
  let f = x
  let C = x
  let D = 0
  for (let n = 1; n < 300; n++) {
    const an = n / 2
    D = x + an * D
    D = D === 0 ? 1e-300 : 1 / D
    C = x + an / C
    const delta = C * D
    f *= delta
    if (Math.abs(delta - 1) < 1e-16) break
  }
  return Math.exp(-x * x) / (f * Math.sqrt(Math.PI))
}

export const normCdf = (z: number) => (z < -2.5 ? erfcLarge(-z / Math.SQRT2) / 2 : 0.5 * (1 + erf(z / Math.SQRT2)))

export function normalPD(x: number, sigma: number, mu: number): number {
  if (!(sigma > 0)) throw new RangeError()
  return Math.exp(-((x - mu) ** 2) / (2 * sigma * sigma)) / (sigma * Math.sqrt(2 * Math.PI))
}

export function normalCD(lower: number, upper: number, sigma: number, mu: number): number {
  if (!(sigma > 0)) throw new RangeError()
  return normCdf((upper - mu) / sigma) - normCdf((lower - mu) / sigma)
}

/** Nghịch đảo chuẩn (đuôi trái): Acklam rồi Newton cho đủ 10 chữ số. */
export function inverseNormal(area: number, sigma: number, mu: number): number {
  if (!(sigma > 0) || !(area > 0 && area < 1)) throw new RangeError()
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239]
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572]
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783]
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416]
  const p = area
  let z: number
  if (p < 0.02425) {
    const q = Math.sqrt(-2 * Math.log(p))
    z = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  } else if (p > 1 - 0.02425) {
    const q = Math.sqrt(-2 * Math.log(1 - p))
    z = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  } else {
    const q = p - 0.5
    const r = q * q
    z = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
  }
  for (let i = 0; i < 3; i++) {
    const e = normCdf(z) - p
    z -= e / (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI))
  }
  return mu + sigma * z
}

function lgamma(x: number): number {
  const g = 7
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x)
  x -= 1
  let a = c[0]
  const t = x + g + 0.5
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i)
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a)
}

const isNat = (v: number) => Number.isInteger(v) && v >= 0

export function binomialPD(x: number, N: number, p: number): number {
  if (!isNat(N) || N > 1e5 || !(p >= 0 && p <= 1)) throw new RangeError()
  if (!isNat(x)) throw new RangeError()
  if (x > N) return 0
  if (p === 0) return x === 0 ? 1 : 0
  if (p === 1) return x === N ? 1 : 0
  if (N <= 1000) {
    let c = 1
    for (let k = 0; k < x; k++) c = (c * (N - k)) / (k + 1)
    return c * p ** x * (1 - p) ** (N - x)
  }
  return Math.exp(lgamma(N + 1) - lgamma(x + 1) - lgamma(N - x + 1) + x * Math.log(p) + (N - x) * Math.log1p(-p))
}

export function binomialCD(x: number, N: number, p: number): number {
  if (!isNat(x)) throw new RangeError()
  let s = 0
  for (let k = 0; k <= Math.min(x, N); k++) s += binomialPD(k, N, p)
  return Math.min(1, s)
}

export function poissonPD(x: number, lambda: number): number {
  if (!(lambda > 0) || lambda > 1e8 || !isNat(x)) throw new RangeError()
  return Math.exp(-lambda + x * Math.log(lambda) - lgamma(x + 1))
}

export function poissonCD(x: number, lambda: number): number {
  if (!isNat(x)) throw new RangeError()
  let s = 0
  for (let k = 0; k <= x; k++) s += poissonPD(k, lambda)
  return Math.min(1, s)
}
