/**
 * Diện tích hình phẳng và thể tích khối tròn xoay — Toán 12 KNTT, chương 4.
 *
 *   S = ∫ₐᵇ |f(x) − g(x)| dx        V = π ∫ₐᵇ f(x)² dx   (quay quanh Ox, g ≡ 0)
 *
 * Làm như bài giải tay: tìm nghiệm của h = f − g TRONG (a; b), tách [a; b] thành
 * các khúc mà h không đổi dấu, trên mỗi khúc |∫h| = ∫|h|, rồi cộng. Mọi số chính
 * xác: cận có thể là căn (x = ±√2) nên giá trị đi qua `Surd`.
 *
 * Không có cận a, b thì cận là giao điểm nhỏ nhất và lớn nhất của hai đồ thị —
 * dạng "hình phẳng giới hạn bởi hai đồ thị" rất hay gặp.
 */

import { Frac } from '../fraction.ts'
import { pickTestPoint } from '../function-analysis/analyze.ts'
import { exactRoots, Poly, type Root } from '../function-analysis/poly.ts'
import { Surd } from '../function-analysis/surd.ts'

export interface AreaInput {
  f: Poly
  /** Đa thức 0 khi miền giới hạn bởi trục Ox. */
  g: Poly
  a: Frac | null
  b: Frac | null
}

export interface Segment {
  from: Surd
  to: Surd
  /** Dấu của h trên khúc (h ≡ 0 không xảy ra vì h khác 0). */
  sign: 1 | -1
  test: Frac
  testValue: Frac
  /** ∫ h dx trên khúc, có dấu. */
  signed: Surd
}

export type AreaResult =
  | { ok: false; error: string }
  | {
      ok: true
      h: Poly
      H: Poly
      a: Surd
      b: Surd
      /** Cận lấy từ giao điểm (người dùng để trống a, b). */
      boundsFromRoots: boolean
      /** Mọi nghiệm của h (để vẽ, và để bước tìm cận). */
      allRoots: Root[]
      /** Nghiệm nằm TRONG khoảng (a; b). */
      inside: Root[]
      segments: Segment[]
      /** ∫ₐᵇ h dx — con số học sinh hay lấy nhầm làm diện tích. */
      signedTotal: Surd
      area: Surd
      volume: { integrand: Poly; G: Poly; value: Surd } | null
    }

/** Mọi Surd trong danh sách phải cùng một căn thì cộng chính xác được. */
function sameRadical(values: Surd[]): boolean {
  const rs = new Set(values.filter((v) => !v.isRational()).map((v) => v.r.toString()))
  return rs.size <= 1
}

function integrate(H: Poly, from: Surd, to: Surd): Surd {
  return H.evalSurd(to).sub(H.evalSurd(from))
}

export function analyzeArea({ f, g, a, b }: AreaInput): AreaResult {
  const h = f.sub(g)
  if (h.isZero()) return { ok: false, error: 'Hai đồ thị trùng nhau — không có hình phẳng nào.' }
  if ((a === null) !== (b === null)) return { ok: false, error: 'Nhập đủ cả hai cận a và b, hoặc để trống cả hai để lấy giao điểm làm cận.' }

  const allRoots = h.degree >= 1 ? exactRoots(h) : []
  if (allRoots === null) {
    return { ok: false, error: 'Không tìm được chính xác giao điểm (cần căn bậc ba trở lên). Thử hàm khác hoặc nhập cận cụ thể không cắt nhau.' }
  }

  let lo: Surd
  let hi: Surd
  const boundsFromRoots = a === null
  if (a === null || b === null) {
    if (allRoots.length < 2) {
      return {
        ok: false,
        error:
          allRoots.length === 0
            ? 'Hai đồ thị không cắt nhau nên không tự lấy được cận — nhập cận a, b.'
            : 'Hai đồ thị chỉ cắt nhau tại một điểm nên không tự lấy được cận — nhập cận a, b.',
      }
    }
    lo = allRoots[0].value
    hi = allRoots[allRoots.length - 1].value
  } else {
    if (a.cmp(b) >= 0) return { ok: false, error: 'Cận dưới a phải nhỏ hơn cận trên b.' }
    lo = Surd.frac(a)
    hi = Surd.frac(b)
  }

  const inside = allRoots.filter((r) => r.value.cmp(lo) > 0 && r.value.cmp(hi) < 0)
  const cuts = [lo, ...inside.map((r) => r.value), hi]
  if (!sameRadical(cuts)) {
    return { ok: false, error: 'Các giao điểm chứa hai loại căn khác nhau — công cụ chưa cộng chính xác được dạng này.' }
  }

  const H = h.antiderivative()
  const segments: Segment[] = []
  for (let i = 0; i + 1 < cuts.length; i++) {
    const test = pickTestPoint(cuts[i], cuts[i + 1])
    const testValue = h.eval(test)
    segments.push({
      from: cuts[i],
      to: cuts[i + 1],
      sign: testValue.sign() >= 0 ? 1 : -1,
      test,
      testValue,
      signed: integrate(H, cuts[i], cuts[i + 1]),
    })
  }
  const area = segments.reduce((acc, s) => acc.add(s.sign > 0 ? s.signed : s.signed.neg()), Surd.int(0))
  const signedTotal = integrate(H, lo, hi)

  let volume: { integrand: Poly; G: Poly; value: Surd } | null = null
  if (g.isZero()) {
    const integrand = f.mul(f)
    const G = integrand.antiderivative()
    volume = { integrand, G, value: integrate(G, lo, hi) }
  }

  return { ok: true, h, H, a: lo, b: hi, boundsFromRoots, allRoots, inside, segments, signedTotal, area, volume }
}
