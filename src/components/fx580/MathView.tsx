'use client'

/**
 * Vẽ dòng nhập / kết quả kiểu sách (phân số chồng, căn, số mũ…) kèm con trỏ
 * nhấp nháy. Dùng chung cho dòng nhập, kết quả, ô bảng.
 */

import type { ReactNode } from 'react'
import type { Cursor, Row, Template } from '@/lib/fx580/input'
import type { DRow } from '@/lib/fx580/format'
import { TOKENS } from '@/lib/fx580/tokens'

interface Props {
  row: DRow
  cursor?: Cursor | null
  /** LineI: khuôn viết thẳng hàng (1⌟3) thay vì chồng. */
  linear?: boolean
  decComma?: boolean
  /** Dịch chữ trên màn hình (TRUE, No Solution…) theo SETUP → Language. */
  tr?: (text: string) => string
}

export default function MathView({ row, cursor = null, linear = false, decComma = false, tr }: Props) {
  const ctx: Ctx = { cursor, linear, decComma, tr: tr ?? ((x) => x) }
  return <span className="fx-math">{renderRow(row, [], ctx)}</span>
}

interface Ctx {
  cursor: Cursor | null
  linear: boolean
  decComma: boolean
  tr: (text: string) => string
}

type Path = { i: number; s: number }[]

const samePath = (a: Path, b: Path) => a.length === b.length && a.every((x, k) => x.i === b[k].i && x.s === b[k].s)

const Caret = () => <span data-cursor className="fx-caret" aria-hidden />

function renderRow(row: DRow | Row, path: Path, ctx: Ctx, slot = false): ReactNode {
  const here = ctx.cursor && samePath(ctx.cursor.path, path) ? ctx.cursor.pos : -1
  const out: ReactNode[] = []
  row.forEach((it, i) => {
    if (here === i) out.push(<Caret key={`c${i}`} />)
    if (it.t === 'txt') out.push(<span key={i}>{ctx.tr(it.v)}</span>)
    else if (it.t === 'tok') {
      const show = it.id === '.' && ctx.decComma ? ',' : TOKENS[it.id].show
      out.push(<span key={i}>{show}</span>)
    } else out.push(<span key={i}>{renderTemplate(it, [...path], i, ctx)}</span>)
  })
  if (here === row.length) out.push(<Caret key="cend" />)
  if (slot && row.length === 0) return <span className="fx-slot">{out.length ? out : ' '}</span>
  return out
}

function renderTemplate(tpl: Template, path: Path, i: number, ctx: Ctx): ReactNode {
  const s = (k: number) => renderRow(tpl.s[k], [...path, { i, s: k }], ctx, true)
  if (ctx.linear) return renderLinear(tpl, s)
  if (tpl.t === 'recur') return <span className="fx-recur">({s(0)})</span>
  switch (tpl.t) {
    case 'frac':
      return (
        <span className="fx-frac">
          <span className="fx-num">{s(0)}</span>
          <span className="fx-den">{s(1)}</span>
        </span>
      )
    case 'mixed':
      return (
        <span className="fx-mixed">
          {s(0)}
          <span className="fx-frac">
            <span className="fx-num">{s(1)}</span>
            <span className="fx-den">{s(2)}</span>
          </span>
        </span>
      )
    case 'sqrt':
      return (
        <span className="fx-root">
          <span className="fx-rad">√</span>
          <span className="fx-under">{s(0)}</span>
        </span>
      )
    case 'root':
      return (
        <span className="fx-root">
          <sup className="fx-index">{s(0)}</sup>
          <span className="fx-rad">√</span>
          <span className="fx-under">{s(1)}</span>
        </span>
      )
    case 'pow':
      return <sup className="fx-sup">{s(0)}</sup>
    case 'exp10':
      return (
        <span>
          ×10<sup className="fx-sup">{s(0)}</sup>
        </span>
      )
    case 'logab':
      return (
        <span>
          log<sub className="fx-sub">{s(0)}</sub>
          {s(1)}
        </span>
      )
    case 'abs':
      return <span className="fx-abs">{s(0)}</span>
    case 'int':
      return (
        <span className="fx-big">
          <span className="fx-limits">
            <span className="fx-lim">{s(2)}</span>
            <span className="fx-op">∫</span>
            <span className="fx-lim">{s(1)}</span>
          </span>
          {s(0)}dx
        </span>
      )
    case 'deriv':
      return (
        <span className="fx-big">
          <span className="fx-frac fx-small">
            <span className="fx-num">d</span>
            <span className="fx-den">dx</span>
          </span>
          ({s(0)})
          <span className="fx-at">
            |<sub className="fx-sub">x={s(1)}</sub>
          </span>
        </span>
      )
    case 'sum':
    case 'prod':
      return (
        <span className="fx-big">
          <span className="fx-limits">
            <span className="fx-lim">{s(2)}</span>
            <span className="fx-op">{tpl.t === 'sum' ? 'Σ' : 'Π'}</span>
            <span className="fx-lim">x={s(1)}</span>
          </span>
          ({s(0)})
        </span>
      )
  }
}

function renderLinear(tpl: Template, s: (k: number) => ReactNode): ReactNode {
  switch (tpl.t) {
    case 'recur':
      return <>({s(0)})</>
    case 'frac':
      return (
        <>
          {s(0)}⌟{s(1)}
        </>
      )
    case 'mixed':
      return (
        <>
          {s(0)}⌟{s(1)}⌟{s(2)}
        </>
      )
    case 'sqrt':
      return <>√({s(0)})</>
    case 'root':
      return (
        <>
          {s(0)}√({s(1)})
        </>
      )
    case 'pow':
      return <>^({s(0)})</>
    case 'exp10':
      return <>×10^({s(0)})</>
    case 'logab':
      return (
        <>
          log({s(0)},{s(1)})
        </>
      )
    case 'abs':
      return <>Abs({s(0)})</>
    case 'int':
      return (
        <>
          ∫({s(0)},{s(1)},{s(2)})
        </>
      )
    case 'deriv':
      return (
        <>
          d/dx({s(0)},{s(1)})
        </>
      )
    case 'sum':
    case 'prod':
      return (
        <>
          {tpl.t === 'sum' ? 'Σ' : 'Π'}({s(0)},{s(1)},{s(2)})
        </>
      )
  }
}
