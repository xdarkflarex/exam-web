'use client'

import { useId } from 'react'
import type { Frac } from '@/lib/tools/fraction'
import type { Poly } from '@/lib/tools/function-analysis/poly'
import { useSvgTextScale } from './useSvgTextScale'

/**
 * Hình cho công cụ tích phân: đồ thị f (và g), hình phẳng giữa chúng trên [a; b],
 * hoặc các hình chữ nhật của tổng Riemann.
 *
 * Hình phẳng ở đây ĐƯỢC tô màu — khác miền nghiệm (quy ước SGK chỉ áp cho miền
 * nghiệm bất phương trình); SGK tô đậm hình phẳng khi tính diện tích. Khi đã xét
 * dấu, khúc f ≥ g tô xanh, khúc f < g tô cam — đúng hai khúc mà công thức lấy dấu
 * ngược nhau.
 */

export interface PlotSegment {
  from: number
  to: number
  sign: 1 | -1
}

interface Props {
  f: Poly
  /** `null` = đồ thị thứ hai là trục Ox. */
  g: Poly | null
  region: { lo: number; hi: number; segments: PlotSegment[]; showSigns: boolean } | null
  roots: number[]
  riemann: { samples: { x: Frac; height: Frac }[]; dx: Frac } | null
  labels: { f: string; g?: string }
  title: string
}

const W = 560
const H = 420

function niceStep(span: number): number {
  for (const s of [0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000, 5000]) if (span / s <= 9) return s
  return 10000
}

function fmt(v: number): string {
  return String(Math.round(v * 100) / 100).replace('.', ',').replace('-', '−')
}

export default function IntegralPlot({ f, g, region, roots, riemann, labels, title }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const { ref, k } = useSvgTextScale(W)
  const gv = (x: number) => (g ? g.evalNumber(x) : 0)

  // Khung x: đoạn [a; b] (hoặc các nghiệm) cộng lề; khung y: giá trị thật của hai đồ thị trong khung x.
  const xs = region ? [region.lo, region.hi, 0] : roots.length ? [...roots, 0] : [-3, 3]
  let x0 = Math.min(...xs)
  let x1 = Math.max(...xs)
  if (x1 - x0 < 2) {
    const m = (x0 + x1) / 2
    x0 = m - 1
    x1 = m + 1
  }
  const padX = (x1 - x0) * 0.25
  const xstep = niceStep(x1 - x0 + 2 * padX)
  const xmin = Math.floor((x0 - padX) / xstep) * xstep
  const xmax = Math.ceil((x1 + padX) / xstep) * xstep

  const ys: number[] = [0]
  for (let i = 0; i <= 120; i++) {
    const x = xmin + ((xmax - xmin) * i) / 120
    // Khung y chỉ lấy giá trị TRONG [a; b]: ngoài đoạn đa thức bậc cao vọt rất nhanh, lấy vào thì ép dẹt hình phẳng.
    const inside = !region || (x >= region.lo && x <= region.hi)
    if (inside) ys.push(f.evalNumber(x), gv(x))
  }
  let y0 = Math.min(...ys)
  let y1 = Math.max(...ys)
  if (y1 - y0 < 2) {
    const m = (y0 + y1) / 2
    y0 = m - 1
    y1 = m + 1
  }
  const padY = (y1 - y0) * 0.2
  const ystep = niceStep(y1 - y0 + 2 * padY)
  const ymin = Math.floor((y0 - padY) / ystep) * ystep
  const ymax = Math.ceil((y1 + padY) / ystep) * ystep

  const sx = (x: number) => ((x - xmin) / (xmax - xmin)) * W
  const sy = (y: number) => {
    const v = H - ((y - ymin) / (ymax - ymin)) * H
    return Math.max(-2 * H, Math.min(3 * H, v))
  }
  const ox = sx(0)
  const oy = sy(0)
  const axisY = Math.min(H, Math.max(0, oy))
  const axisX = Math.min(W, Math.max(0, ox))

  const curve = (p: (x: number) => number) => {
    const pts: string[] = []
    for (let i = 0; i <= 300; i++) {
      const x = xmin + ((xmax - xmin) * i) / 300
      pts.push(`${sx(x).toFixed(1)},${sy(p(x)).toFixed(1)}`)
    }
    return `M${pts.join(' L')}`
  }

  const band = (from: number, to: number) => {
    const N = 80
    const top: string[] = []
    const bottom: string[] = []
    for (let i = 0; i <= N; i++) {
      const x = from + ((to - from) * i) / N
      top.push(`${sx(x).toFixed(1)},${sy(f.evalNumber(x)).toFixed(1)}`)
      bottom.push(`${sx(x).toFixed(1)},${sy(gv(x)).toFixed(1)}`)
    }
    return [...top, ...bottom.reverse()].join(' ')
  }

  const xticks: number[] = []
  for (let t = xmin; t <= xmax + 1e-9; t += xstep) xticks.push(Math.round(t * 1000) / 1000)
  const yticks: number[] = []
  for (let t = ymin; t <= ymax + 1e-9; t += ystep) yticks.push(Math.round(t * 1000) / 1000)

  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full select-none rounded-xl bg-white dark:bg-slate-900" role="img" aria-labelledby={`${uid}-t`}>
      <title id={`${uid}-t`}>{title}</title>
      <defs>
        <clipPath id={`${uid}-clip`}>
          <rect x="0" y="0" width={W} height={H} />
        </clipPath>
        <marker id={`${uid}-arrow`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" className="fill-slate-500 dark:fill-slate-400" />
        </marker>
      </defs>

      <g className="stroke-slate-200 dark:stroke-slate-800" strokeWidth="1">
        {xticks.map((t) => (
          <line key={`gx${t}`} x1={sx(t)} x2={sx(t)} y1={0} y2={H} />
        ))}
        {yticks.map((t) => (
          <line key={`gy${t}`} x1={0} x2={W} y1={sy(t)} y2={sy(t)} />
        ))}
      </g>

      <g clipPath={`url(#${uid}-clip)`}>
        {/* Hình phẳng */}
        {region &&
          !riemann &&
          region.segments.map((s, i) => (
            <polygon
              key={`r${i}`}
              points={band(s.from, s.to)}
              className={
                !region.showSigns
                  ? 'fill-slate-400/25 dark:fill-slate-500/25'
                  : s.sign > 0
                    ? 'fill-teal-500/30 dark:fill-teal-400/25'
                    : 'fill-amber-500/35 dark:fill-amber-400/30'
              }
            />
          ))}

        {/* Hình chữ nhật Riemann: khúc thứ i là [a + iΔx; a + (i+1)Δx], cao f(xᵢ*) */}
        {riemann && region && (
          <g>
            {riemann.samples.map((s, i) => {
              const xl = region.lo + i * riemann.dx.toNumber()
              const xr = xl + riemann.dx.toNumber()
              const h = s.height.toNumber()
              const top = Math.min(sy(h), sy(0))
              const height = Math.abs(sy(h) - sy(0))
              return (
                <g key={`q${i}`}>
                  <rect
                    x={sx(xl)}
                    y={top}
                    width={Math.max(0, sx(xr) - sx(xl))}
                    height={height}
                    strokeWidth={riemann.samples.length > 60 ? 0.4 : 1}
                    className={h >= 0 ? 'fill-teal-500/25 stroke-teal-700 dark:stroke-teal-300' : 'fill-rose-500/25 stroke-rose-700 dark:stroke-rose-300'}
                  />
                  {riemann.samples.length <= 24 && <circle cx={sx(s.x.toNumber())} cy={sy(h)} r="3" className="fill-slate-800 dark:fill-white" />}
                </g>
              )
            })}
          </g>
        )}

        {/* Hai đường thẳng x = a, x = b */}
        {region && (
          <g className="stroke-slate-500 dark:stroke-slate-400" strokeWidth="1.2" strokeDasharray="5 5">
            <line x1={sx(region.lo)} x2={sx(region.lo)} y1={0} y2={H} />
            <line x1={sx(region.hi)} x2={sx(region.hi)} y1={0} y2={H} />
          </g>
        )}

        {g && <path d={curve(gv)} fill="none" strokeWidth="2.4" className="stroke-indigo-500 dark:stroke-indigo-400" />}
        <path d={curve((x) => f.evalNumber(x))} fill="none" strokeWidth="2.8" className="stroke-teal-600 dark:stroke-teal-400" />

        {roots.map((r, i) => (
          <circle key={`z${i}`} cx={sx(r)} cy={sy(f.evalNumber(r))} r="5" className="ir-appear fill-slate-800 stroke-white dark:fill-white dark:stroke-slate-900" strokeWidth="1.5" />
        ))}
      </g>

      {/* Trục */}
      <g className="stroke-slate-500 dark:stroke-slate-400" strokeWidth="1.5">
        <line x1={0} y1={axisY} x2={W - 2} y2={axisY} markerEnd={`url(#${uid}-arrow)`} />
        <line x1={axisX} y1={H} x2={axisX} y2={2} markerEnd={`url(#${uid}-arrow)`} />
      </g>
      <g className="fill-slate-500 dark:fill-slate-400" fontSize={12 * k}>
        {xticks.map((t) =>
          t === 0 || sx(t) < 10 || sx(t) > W - 16 ? null : (
            <text key={`tx${t}`} x={sx(t)} y={Math.min(H - 4, Math.max(14 * k, axisY + 15 * k))} textAnchor="middle">
              {fmt(t)}
            </text>
          ),
        )}
        {yticks.map((t) =>
          t === 0 || sy(t) < 14 || sy(t) > H - 8 ? null : (
            <text key={`ty${t}`} x={axisX - 6 < 18 ? axisX + 6 : axisX - 6} y={sy(t) + 4} textAnchor={axisX - 6 < 18 ? 'start' : 'end'}>
              {fmt(t)}
            </text>
          ),
        )}
      </g>
      <g className="fill-slate-700 dark:fill-slate-200" fontSize={15 * k} fontStyle="italic" fontFamily="ui-serif, Georgia, serif">
        <text x={W - 14} y={axisY - 8} textAnchor="end">
          x
        </text>
        <text x={axisX + 8} y={16 * k}>
          y
        </text>
      </g>

      {/* Tên đồ thị ở góc trên trái */}
      <g fontSize={13 * k} fontWeight="600" strokeWidth="4" paintOrder="stroke" className="stroke-white dark:stroke-slate-900">
        <text x={10} y={20 * k} className="fill-teal-700 dark:fill-teal-300">
          {labels.f}
        </text>
        {labels.g && (
          <text x={10} y={40 * k} className="fill-indigo-600 dark:fill-indigo-300">
            {labels.g}
          </text>
        )}
      </g>
    </svg>
  )
}
