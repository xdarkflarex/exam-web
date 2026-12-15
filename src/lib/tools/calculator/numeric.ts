/**
 * Các chức năng số của máy: tích phân, đạo hàm tại một điểm, SOLVE, TABLE.
 *
 * Đều là phương pháp số như trên máy thật (Casio dùng Gauss–Kronrod cho ∫ và
 * Newton cho SOLVE), nên KẾT QUẢ LÀ GẦN ĐÚNG — công cụ ghi rõ điều đó, và nhận
 * dạng lại dạng chính xác ở `exact.ts` khi kết quả là số đẹp.
 */

export type Fn1 = (x: number) => number

// ── Tích phân: Gauss–Kronrod 7–15 thích nghi (QUADPACK qk15) ────────────────

const XGK = [
  0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926,
  0.741531185599394439863864773280788, 0.586087235467691130294144845693013, 0.405845151377397166906606412076961,
  0.207784955007898467600689403773245, 0,
]
const WGK = [
  0.02293532201052922496373200805897, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518,
  0.140653259715525918745189590510238, 0.16900472663926790282658342659855, 0.190350578064785409913256402421014,
  0.204432940075298892414161999234649, 0.209482141084727828012999174891714,
]
const WG = [0.129484966168869693270611432679082, 0.27970539148927666790146777142378, 0.381830050505118944950369775488975, 0.417959183673469387755102040816327]

function qk15(f: Fn1, a: number, b: number): { k: number; err: number } {
  const c = (a + b) / 2
  const h = (b - a) / 2
  const fc = f(c)
  let k = fc * WGK[7]
  let g = fc * WG[3]
  for (let j = 0; j < 7; j++) {
    const dx = h * XGK[j]
    const s = f(c - dx) + f(c + dx)
    k += WGK[j] * s
    if (j % 2 === 1) g += WG[(j - 1) / 2] * s
  }
  return { k: k * h, err: Math.abs((k - g) * h) }
}

export type NumericResult = { ok: true; value: number } | { ok: false; error: string }

export function integrate(f: Fn1, a: number, b: number): NumericResult {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return { ok: false, error: 'Cận tích phân phải là số.' }
  if (a === b) return { ok: true, value: 0 }
  let bad = false
  const g: Fn1 = (x) => {
    const v = f(x)
    if (!Number.isFinite(v)) bad = true
    return v
  }
  const whole = qk15(g, a, b)
  const tol = Math.max(1e-13, 1e-12 * Math.abs(whole.k))
  // Chia đôi đoạn có sai số lớn nhất cho tới khi tổng sai số đủ nhỏ.
  const segs: { a: number; b: number; k: number; err: number }[] = [{ a, b, ...whole }]
  for (let iter = 0; iter < 2000 && !bad; iter++) {
    const total = segs.reduce((s, x) => s + x.err, 0)
    if (total <= tol) break
    let worst = 0
    for (let i = 1; i < segs.length; i++) if (segs[i].err > segs[worst].err) worst = i
    const s = segs[worst]
    const m = (s.a + s.b) / 2
    if (m === s.a || m === s.b) break
    segs.splice(worst, 1, { a: s.a, b: m, ...qk15(g, s.a, m) }, { a: m, b: s.b, ...qk15(g, m, s.b) })
  }
  if (bad) return { ok: false, error: 'Hàm số không xác định tại một điểm trên đoạn lấy tích phân (Math ERROR).' }
  return { ok: true, value: segs.reduce((s, x) => s + x.k, 0) }
}

// ── Đạo hàm tại một điểm: Ridders (ngoại suy Richardson của sai phân trung tâm) ─

export function derivative(f: Fn1, x: number): NumericResult {
  if (!Number.isFinite(f(x))) return { ok: false, error: 'Hàm số không xác định tại điểm này (Math ERROR).' }
  const CON = 1.4
  const CON2 = CON * CON
  const NTAB = 10
  let hh = 0.1 * Math.max(1, Math.abs(x))
  const a: number[][] = Array.from({ length: NTAB }, () => new Array<number>(NTAB).fill(0))
  const diff = (h: number) => (f(x + h) - f(x - h)) / (2 * h)
  a[0][0] = diff(hh)
  let err = Infinity
  let ans = a[0][0]
  for (let i = 1; i < NTAB; i++) {
    hh /= CON
    a[0][i] = diff(hh)
    let fac = CON2
    for (let j = 1; j <= i; j++) {
      a[j][i] = (a[j - 1][i] * fac - a[j - 1][i - 1]) / (fac - 1)
      fac *= CON2
      const errt = Math.max(Math.abs(a[j][i] - a[j - 1][i]), Math.abs(a[j][i] - a[j - 1][i - 1]))
      if (errt <= err) {
        err = errt
        ans = a[j][i]
      }
    }
    if (Math.abs(a[i][i] - a[i - 1][i - 1]) >= 2 * err) break
  }
  if (!Number.isFinite(ans)) return { ok: false, error: 'Không tính được đạo hàm tại điểm này (Math ERROR).' }
  // Đạo hàm tại điểm không khả vi (|x| tại 0) vẫn ra số ở sai phân trung tâm;
  // máy cũng vậy, nên không chặn. Chỉ làm sạch nhiễu quanh 0.
  return { ok: true, value: Math.abs(ans) < 1e-11 ? 0 : ans }
}

// ── SOLVE: Newton từ giá trị đầu, lùi về chia đôi nếu Newton không hội tụ ─────

export type SolveResult = { ok: true; x: number; lr: number } | { ok: false; error: string }

export function solve(F: Fn1, guess: number): SolveResult {
  const finite = (v: number) => Number.isFinite(v)
  const good = (x: number) => {
    // Newton trôi ra vô cực với 1/x = 0 — "nghiệm" ở đó không phải nghiệm.
    if (Math.abs(x) > 1e10) return false
    const v = F(x)
    return finite(v) && Math.abs(v) <= 1e-9 * Math.max(1, scaleAt(x))
  }
  // Độ lớn các số hạng quanh x, để "L − R ≈ 0" so tương đối.
  const scaleAt = (x: number) => Math.max(Math.abs(F(x + 1e-3)), Math.abs(F(x - 1e-3)), 1)

  let x = guess
  for (let i = 0; i < 200; i++) {
    const fx = F(x)
    if (!finite(fx)) break
    if (fx === 0) return { ok: true, x, lr: 0 }
    const h = 1e-7 * Math.max(1, Math.abs(x))
    const d = (F(x + h) - F(x - h)) / (2 * h)
    if (!finite(d) || d === 0) break
    let step = fx / d
    // Giảm bước khi |F| tăng — Newton thuần dễ văng xa với hàm có tiệm cận.
    let next = x - step
    for (let k = 0; k < 30 && !(finite(F(next)) && Math.abs(F(next)) < Math.abs(fx)); k++) {
      step /= 2
      next = x - step
    }
    if (Math.abs(next - x) <= 1e-14 * Math.max(1, Math.abs(x))) {
      x = next
      break
    }
    x = next
  }
  if (finite(x) && good(x)) return polish(F, x)

  // Quét ra xa dần quanh giá trị đầu tìm chỗ đổi dấu gần nhất, rồi chia đôi.
  for (const R of [1, 10, 100, 1000, 1e4, 1e5]) {
    const N = 400
    let best: [number, number] | null = null
    for (let i = 0; i < N && !best; i++) {
      for (const side of [1, -1]) {
        const p = guess + (side * R * i) / N
        const q = guess + (side * R * (i + 1)) / N
        const fp = F(p)
        const fq = F(q)
        if (finite(fp) && finite(fq) && Math.sign(fp) !== Math.sign(fq)) {
          best = side === 1 ? [p, q] : [q, p]
          break
        }
      }
    }
    if (best) {
      let [lo, hi] = best
      let flo = F(lo)
      for (let i = 0; i < 200; i++) {
        const mid = (lo + hi) / 2
        const fm = F(mid)
        if (!finite(fm)) break
        if (Math.sign(fm) === Math.sign(flo)) {
          lo = mid
          flo = fm
        } else hi = mid
      }
      const root = (lo + hi) / 2
      // Đổi dấu qua tiệm cận (1/x tại 0) không phải nghiệm.
      if (good(root)) return polish(F, root)
    }
  }
  return { ok: false, error: 'Không giải được (Can’t Solve). Thử đổi giá trị đầu của x.' }
}

function polish(F: Fn1, x: number): SolveResult {
  const lr = F(x)
  return { ok: true, x: Math.abs(x) < 1e-13 ? 0 : x, lr: Math.abs(lr) < 1e-13 ? 0 : lr }
}

// ── TABLE ────────────────────────────────────────────────────────────────────

/**
 * Số dòng tối đa phụ thuộc CÀI ĐẶT bảng của máy (SETUP → Table), không phụ
 * thuộc g(x) có được nhập hay không. Bấm thử trên bản giả lập fx-580VN X ngày
 * 2026-12-14: để mặc định "f(x), g(x)" thì bỏ trống g(x) vẫn chỉ được 30 dòng —
 * End = 30 ra bảng, End = 31 báo Range ERROR. Đặt "f(x)" thì được 45 dòng.
 */
export type TableLayout = 'fg' | 'f'
export const TABLE_MAX_ROWS: Record<TableLayout, number> = { fg: 30, f: 45 }

export interface TableRow {
  x: number
  f: number
  g?: number
}

export type TableResult = { ok: true; rows: TableRow[] } | { ok: false; error: string }

export function table(
  f: Fn1,
  g: Fn1 | null,
  start: number,
  end: number,
  step: number,
  layout: TableLayout = 'fg',
): TableResult {
  if (![start, end, step].every(Number.isFinite)) return { ok: false, error: 'Start, End, Step phải là số.' }
  if (step <= 0 || end < start) {
    return { ok: false, error: 'Cần Start ≤ End và Step > 0 (máy báo Range ERROR).' }
  }
  const count = Math.floor((end - start) / step + 1e-9) + 1
  const max = TABLE_MAX_ROWS[layout]
  if (count > max) {
    return {
      ok: false,
      error: `Bảng có ${count} dòng, máy chỉ cho tối đa ${max} dòng ở cài đặt ${layout === 'fg' ? '“f(x), g(x)”' : '“f(x)”'} (máy báo Range ERROR) — tăng Step hoặc thu hẹp đoạn.`,
    }
  }
  const rows: TableRow[] = []
  for (let i = 0; i < count; i++) {
    // Nhân thay vì cộng dồn để x không trôi: 0,1 cộng 10 lần không ra đúng 1.
    const x = Number((start + i * step).toPrecision(12))
    rows.push(g ? { x, f: f(x), g: g(x) } : { x, f: f(x) })
  }
  return { ok: true, rows }
}
