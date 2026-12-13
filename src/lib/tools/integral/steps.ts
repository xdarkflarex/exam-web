/**
 * Lời giải từng bước cho diện tích hình phẳng / thể tích khối tròn xoay, kèm câu
 * hỏi chế độ Tự làm. Chuỗi theo cú pháp `RichText`.
 */

import { decimalTex } from '../fraction.ts'
import type { Poly } from '../function-analysis/poly.ts'
import { approxTex, rootsListTex } from '../function-analysis/steps.ts'
import type { Surd } from '../function-analysis/surd.ts'
import type { AreaResult } from './area.ts'

export interface Choice {
  id: string
  label: string
}

export interface IntPrediction {
  id: string
  question: string
  options: Choice[]
  correct: string
  explain: string
  /** Câu hỏi dấu: chỉ số khúc. */
  segment?: number
}

export interface AreaStage {
  roots: boolean
  signs: boolean
}

export type AreaStepKey = 'setup' | 'roots' | 'sign' | 'antiderivative' | 'compute' | 'volume'

export interface AreaStep {
  key: AreaStepKey
  title: string
  lines: string[]
  predicts: IntPrediction[]
  stage: AreaStage
  preStage?: AreaStage
}

type Ok = Extract<AreaResult, { ok: true }>

/** `\frac{4}{3} \approx 1{,}33`; số nguyên hoặc thập phân ngắn thì không kèm ≈. */
export function valueTex(s: Surd): string {
  const f = s.toFrac()
  if (f) {
    if (f.isInteger()) return f.toTex()
    const d = f.toDecimal(3)
    return d.exact ? `${f.toTex()} = ${decimalTex(d.text)}` : `${f.toTex()} \\approx ${approxTex(f.toNumber())}`
  }
  return `${s.toTex()} \\approx ${approxTex(s.toNumber())}`
}

const intTex = (lo: Surd, hi: Surd, body: string) => `\\int_{${lo.toTex()}}^{${hi.toTex()}} ${body} \\, dx`
const bracketTex = (F: Poly, lo: Surd, hi: Surd) => `\\left.\\left(${F.toTex()}\\right)\\right|_{${lo.toTex()}}^{${hi.toTex()}}`
const intervalTex = (lo: Surd, hi: Surd) => `(${lo.toTex()}; ${hi.toTex()})`
/** Số trong phép cộng: âm thì bọc ngoặc. */
const term = (s: Surd) => (s.sign() < 0 ? `\\left(${s.toTex()}\\right)` : s.toTex())

function countOptions(max: number): Choice[] {
  return Array.from({ length: Math.max(2, max) + 1 }, (_, i) => ({ id: String(i), label: i === 0 ? 'Không có' : `${i}` }))
}

export function buildAreaSteps(r: Ok, f: Poly, g: Poly): AreaStep[] {
  const hTex = r.h.toTex()
  const ox = g.isZero()
  const steps: AreaStep[] = []
  const lo = r.a
  const hi = r.b

  // ── Bước 1 ──
  const setup: string[] = []
  setup.push(
    ox
      ? `Hình phẳng giới hạn bởi đồ thị $y = ${f.toTex()}$ và trục $Ox$${r.boundsFromRoots ? '' : `, hai đường thẳng $x = ${lo.toTex()}$, $x = ${hi.toTex()}$`}.`
      : `Hình phẳng giới hạn bởi hai đồ thị $y = ${f.toTex()}$ và $y = ${g.toTex()}$${r.boundsFromRoots ? '' : `, hai đường thẳng $x = ${lo.toTex()}$, $x = ${hi.toTex()}$`}.`,
  )
  if (!ox) setup.push(`Đặt $h(x) = f(x) - g(x) = (${f.toTex()}) - (${g.toTex()}) = ${hTex}$.`)
  const predictsSetup: IntPrediction[] = []
  if (r.boundsFromRoots) {
    setup.push(
      `Đề không cho cận: cận là hoành độ giao điểm. Giải $${hTex} = 0 \\iff ${rootsListTex(r.allRoots)}$, nên $a = ${lo.toTex()}$, $b = ${hi.toTex()}$.`,
    )
    predictsSetup.push({
      id: 'count',
      question: ox ? 'Đồ thị cắt trục $Ox$ tại mấy điểm?' : 'Hai đồ thị cắt nhau tại mấy điểm?',
      options: countOptions(r.h.degree),
      correct: String(r.allRoots.length),
      explain: `Giải $${hTex} = 0$ được $${rootsListTex(r.allRoots)}$.`,
    })
  }
  setup.push(`$$S = ${intTex(lo, hi, `\\left|${ox ? f.toTex() : hTex}\\right|`)}$$`)
  steps.push({
    key: 'setup',
    title: 'Bước 1. Lập công thức diện tích',
    lines: setup,
    predicts: predictsSetup,
    stage: { roots: r.boundsFromRoots, signs: false },
    preStage: { roots: false, signs: false },
  })

  // ── Bước 2 ──
  const rootsLines: string[] = []
  const predictsRoots: IntPrediction[] = []
  const insideText =
    r.inside.length === 0
      ? 'không có nghiệm nào'
      : `có ${r.inside.length} nghiệm ${r.inside.map((x) => `$x = ${x.value.toTex()}$`).join(', ')}`
  if (r.boundsFromRoots) {
    rootsLines.push(`Giữa hai cận, phương trình $${hTex} = 0$ ${insideText}.`)
  } else {
    rootsLines.push(
      r.allRoots.length === 0
        ? `$${hTex} = 0$ vô nghiệm.`
        : `$${hTex} = 0 \\iff ${rootsListTex(r.allRoots)}$.`,
    )
    rootsLines.push(`Trong khoảng $${intervalTex(lo, hi)}$ ${insideText}.`)
    predictsRoots.push({
      id: 'inside',
      question: `Trong khoảng $${intervalTex(lo, hi)}$, phương trình $${hTex} = 0$ có mấy nghiệm?`,
      options: countOptions(r.h.degree),
      correct: String(r.inside.length),
      explain:
        r.allRoots.length === 0
          ? 'Phương trình vô nghiệm.'
          : `Nghiệm: $${rootsListTex(r.allRoots)}$ — chỉ đếm nghiệm nằm giữa hai cận.`,
    })
  }
  rootsLines.push(
    r.inside.length === 0
      ? `Vậy trên $${intervalTex(lo, hi)}$ biểu thức $${hTex}$ không đổi dấu: chỉ có **một khúc**.`
      : `Các nghiệm này chia $[${lo.toTex()}; ${hi.toTex()}]$ thành **${r.segments.length} khúc**.`,
  )
  steps.push({
    key: 'roots',
    title: 'Bước 2. Tìm nghiệm nằm giữa hai cận',
    lines: rootsLines,
    predicts: predictsRoots,
    stage: { roots: true, signs: false },
    preStage: { roots: r.boundsFromRoots, signs: false },
  })

  // ── Bước 3 ──
  const signLines: string[] = []
  const predictsSign: IntPrediction[] = []
  r.segments.forEach((s, i) => {
    const iv = intervalTex(s.from, s.to)
    const rel = s.sign > 0 ? '> 0' : '< 0'
    const probe = `$h(${s.test.toTex()}) = ${s.testValue.toTex()} ${rel}$`
    signLines.push(`Trên $${iv}$: thử $x = ${s.test.toTex()}$, ${probe}.`)
    predictsSign.push({
      id: `seg${i}`,
      segment: i,
      question: `Trên khoảng $${iv}$, $${hTex}$ mang dấu gì?`,
      options: [
        { id: '+', label: 'Dương' },
        { id: '-', label: 'Âm' },
      ],
      correct: s.sign > 0 ? '+' : '-',
      explain: `Thử $x = ${s.test.toTex()}$: ${probe}.`,
    })
  })
  const pieces = r.segments.map((s) => `\\left|${intTex(s.from, s.to, `(${hTex})`)}\\right|`)
  signLines.push(`Trên mỗi khúc biểu thức không đổi dấu, nên đưa được dấu giá trị tuyệt đối ra ngoài tích phân:`)
  signLines.push(`$$S = ${pieces.join(' + ')}$$`)
  steps.push({
    key: 'sign',
    title: 'Bước 3. Xét dấu trên từng khúc',
    lines: signLines,
    predicts: predictsSign,
    stage: { roots: true, signs: true },
    preStage: { roots: true, signs: false },
  })

  // ── Bước 4 ──
  steps.push({
    key: 'antiderivative',
    title: 'Bước 4. Tìm một nguyên hàm',
    lines: [
      `$$\\int (${hTex}) \\, dx = ${r.H.toTex()} + C$$`,
      `Chọn $F(x) = ${r.H.toTex()}$ (lấy $C = 0$ — hằng số triệt tiêu khi lấy hiệu $F(b) - F(a)$).`,
    ],
    predicts: [],
    stage: { roots: true, signs: true },
  })

  // ── Bước 5 ──
  const computeLines = r.segments.map(
    (s) => `$${intTex(s.from, s.to, `(${hTex})`)} = ${bracketTex(r.H, s.from, s.to)} = ${s.signed.toTex()}$.`,
  )
  const abs = r.segments.map((s) => `\\left|${s.signed.toTex()}\\right|`)
  computeLines.push(`$$S = ${abs.join(' + ')} = ${valueTex(r.area)}$$`)
  const oneSign = r.segments.every((s) => s.sign === r.segments[0].sign)
  computeLines.push(
    oneSign
      ? `Ở đây $h$ không đổi dấu nên $S = \\left|${intTex(lo, hi, `(${hTex})`)}\\right|$ cũng đúng.`
      : `**Bẫy:** tính thẳng $${intTex(lo, hi, `(${hTex})`)} = ${r.segments.map((s) => term(s.signed)).join(' + ')} = ${r.signedTotal.toTex()}$ — **khác** $S$, vì phần nằm dưới bị trừ đi. Không được bỏ dấu giá trị tuyệt đối khi biểu thức đổi dấu.`,
  )
  steps.push({
    key: 'compute',
    title: 'Bước 5. Tính và cộng các khúc',
    lines: computeLines,
    predicts: [
      {
        id: 'trap',
        question: `Nếu bỏ dấu giá trị tuyệt đối, tính thẳng $${intTex(lo, hi, `(${hTex})`)}$, có ra đúng diện tích $S$ không?`,
        options: [
          { id: 'yes', label: 'Có' },
          { id: 'no', label: 'Không' },
        ],
        correct: oneSign ? 'yes' : 'no',
        explain: oneSign
          ? 'Có — biểu thức không đổi dấu trên cả đoạn (chỉ cần lấy trị tuyệt đối kết quả).'
          : `Không — tích phân đó bằng $${r.signedTotal.toTex()}$, còn $S = ${r.area.toTex()}$.`,
      },
    ],
    stage: { roots: true, signs: true },
  })

  // ── Bước 6 ──
  if (r.volume) {
    const v = r.volume
    const fx = f.toTex()
    steps.push({
      key: 'volume',
      title: 'Bước 6. Thể tích khi quay hình phẳng quanh trục Ox',
      lines: [
        `$$V = \\pi ${intTex(lo, hi, `(${fx})^2`)} = \\pi ${intTex(lo, hi, `(${v.integrand.toTex()})`)}$$`,
        `$$V = \\pi ${bracketTex(v.G, lo, hi)} = ${piTex(v.value)}$$`,
        'Công thức thể tích bình phương hàm số nên **không** cần xét dấu như diện tích.',
      ],
      predicts: [],
      stage: { roots: true, signs: true },
    })
  }
  return steps
}

/** `\frac{16\pi}{15}`, `\frac{64\sqrt{2}\pi}{15}`, `3\pi`, `\pi` — π nằm trên tử như SGK. */
export function piCoreTex(s: Surd): string {
  const tex = s.toTex()
  if (tex === '1') return '\\pi'
  const frac = /^(-?)\\frac\{(.+)\}\{(\d+)\}$/.exec(tex)
  if (frac) return `${frac[1]}\\frac{${frac[2] === '1' ? '' : frac[2]}\\pi}{${frac[3]}}`
  // a + b√r có cả phần hữu tỉ lẫn căn: bọc ngoặc cho khỏi đọc thành a + b√r·π.
  return s.isRational() || s.a.isZero() ? `${tex}\\pi` : `\\left(${tex}\\right)\\pi`
}

/** `\frac{16\pi}{15} \approx 3{,}35`. */
export function piTex(s: Surd): string {
  return `${piCoreTex(s)} \\approx ${approxTex(s.toNumber() * Math.PI)}`
}
