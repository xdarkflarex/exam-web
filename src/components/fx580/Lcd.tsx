'use client'

/** Màn hình LCD: vẽ từng loại màn hình của máy (`Screen` trong machine.ts). */

import { useLayoutEffect, useRef, type ReactNode } from 'react'
import MathView from './MathView'
import { decimalRow, realRow, txt, valueRow, type DRow } from '@/lib/fx580/format'
import { MODES, listPages, type Machine, type Screen } from '@/lib/fx580/machine'
import { TOKENS } from '@/lib/fx580/tokens'
import { tr } from '@/lib/fx580/i18n'
import type { Editor } from '@/lib/fx580/input'

const ROWS = 4

export default function Lcd({ m }: { m: Machine }) {
  const s = m.screen
  if (s.k === 'off') return <div className="fx-lcd fx-lcd-off" />
  return (
    <div className="fx-lcd">
      <StatusBar m={m} />
      <div className="fx-body">{body(m, s)}</div>
    </div>
  )
}

function StatusBar({ m }: { m: Machine }) {
  const angle = { deg: 'D', rad: 'R', gra: 'G' }[m.setup.angle]
  const fmt = m.setup.fmt.k === 'fix' ? 'FIX' : m.setup.fmt.k === 'sci' ? 'SCI' : ''
  const base = m.mode === 'base' ? { 10: 'Dec', 16: 'Hex', 2: 'Bin', 8: 'Oct' }[m.radix] : ''
  const hasM = m.mem.vars.M.re !== 0 || m.mem.vars.M.im !== 0
  return (
    <div className="fx-status">
      <span className={m.shift ? 'on' : ''}>S</span>
      <span className={m.alpha ? 'on' : ''}>A</span>
      <span className={hasM ? 'on' : ''}>M</span>
      <span className={m.sto ? 'on' : ''}>STO</span>
      <span className="on">{m.mode === 'cmplx' ? (m.setup.cplx === 'polar' ? '∠' : 'i') : ''}</span>
      <span className="on">{base}</span>
      <span className="fx-grow" />
      <span className="on">{fmt}</span>
      <span className="on">{angle}</span>
      <span className="on">{m.setup.input === 'math' ? 'Math' : 'Line'}</span>
    </div>
  )
}

const mv = (m: Machine, row: DRow, cursor: Editor['cursor'] | null = null) => (
  <MathView row={row} cursor={cursor} linear={m.setup.input === 'line'} decComma={m.setup.decComma} tr={(x) => tr(x, m.setup.lang)} />
)

/** Dòng cuộn ngang theo con trỏ — biểu thức dài hơn màn hình vẫn thấy chỗ đang gõ. */
function ScrollLine({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    const caret = box.querySelector<HTMLElement>('[data-cursor]')
    if (!caret) {
      box.scrollLeft = 0
      return
    }
    const left = caret.offsetLeft
    if (left - box.scrollLeft > box.clientWidth - 12) box.scrollLeft = left - box.clientWidth + 12
    else if (left < box.scrollLeft + 4) box.scrollLeft = Math.max(0, left - 4)
  })
  return (
    <div ref={ref} className={`fx-line ${className}`}>
      {children}
    </div>
  )
}

function window4<T>(items: T[], sel: number, size = ROWS): { start: number; view: T[] } {
  const start = Math.min(Math.max(0, sel - size + 1), Math.max(0, items.length - size))
  const top = sel < start ? sel : start
  return { start: top, view: items.slice(top, top + size) }
}

function body(m: Machine, s: Exclude<Screen, { k: 'off' }>): ReactNode {
  switch (s.k) {
    case 'menu':
      return (
        <div className="fx-menu">
          {MODES.map((md, i) => (
            <div key={md.id} className={`fx-tile ${i === s.sel ? 'sel' : ''}`}>
              <b>{md.key}</b>
              <span>{tr(md.name, m.setup.lang)}</span>
            </div>
          ))}
        </div>
      )
    case 'list': {
      // Như máy: 4 mục một trang, đánh số lại 1–4 mỗi trang.
      const pages = listPages(s.items)
      const page = Math.min(s.sel, pages.length - 1)
      return (
        <div className="fx-list">
          {pages[page].map((it, k) => (
            <div key={it.idx} className="fx-item">
              {k + 1}:{tr(it.label, m.setup.lang)}
            </div>
          ))}
          <Arrows up={page > 0} down={page + 1 < pages.length} />
        </div>
      )
    }
    case 'digit':
    case 'msg':
      return (
        <div className="fx-text">
          {s.lines.map((l, i) => (
            <div key={i}>{tr(l, m.setup.lang) || '\u00a0'}</div>
          ))}
        </div>
      )
    case 'confirm':
      return (
        <div className="fx-text">
          {s.lines.map((l, i) => (
            <div key={i}>{tr(l, m.setup.lang) || '\u00a0'}</div>
          ))}
        </div>
      )
    case 'error':
      return (
        <div className="fx-text fx-center">
          <div className="fx-err">{tr(s.e, m.setup.lang)}</div>
          <div>{tr('[AC] :Cancel', m.setup.lang)}</div>
          <div>{tr('[◀][▶]:Goto', m.setup.lang)}</div>
        </div>
      )
    case 'calc': {
      const showRes = s.res
      return (
        <>
          <ScrollLine className="fx-input">{mv(m, s.ed.row, showRes ? null : s.ed.cursor)}</ScrollLine>
          {showRes && (
            <ScrollLine className="fx-result">
              {mv(m, valueRow(showRes.value, m.setup, showRes.view, m.mode === 'base' ? m.radix : null, m.mode === 'cmplx'))}
            </ScrollLine>
          )}
        </>
      )
    }
    case 'vars': {
      const name = s.queue[s.idx]
      const cur = m.mem.vars[name]
      const title = s.purpose === 'solve' && name === s.solveVar ? tr(`Solve for ${TOKENS[name].show}`, m.setup.lang) : null
      return (
        <>
          {title && <div className="fx-caption">{title}</div>}
          <ScrollLine className="fx-input">
            <span>{TOKENS[name].show}=</span>
            {s.ed.row.length ? mv(m, s.ed.row, s.ed.cursor) : <span data-cursor className="fx-caret" />}
          </ScrollLine>
          {s.ed.row.length === 0 && <div className="fx-result fx-line">{mv(m, valueRow(cur, m.setup, { decimal: false, mixed: false, eng: null, dms: false, fact: false }, null, m.mode === 'cmplx'))}</div>}
        </>
      )
    }
    case 'solved':
      return (
        <>
          <ScrollLine className="fx-input fx-dim">{mv(m, s.src)}</ScrollLine>
          <div className="fx-line">{mv(m, [txt(`${TOKENS[s.v].show}=`), ...decimalRow(s.x, m.setup.fmt)])}</div>
          <div className="fx-line">{mv(m, [txt('L−R='), ...decimalRow(s.lr, m.setup.fmt)])}</div>
        </>
      )
    case 'rcl': {
      const names = ['A', 'B', 'C', 'D', 'E', 'F', 'x', 'y', 'z', 'M'] as const
      return (
        <div className="fx-rcl">
          {names.map((n) => (
            <div key={n} className="fx-rcl-cell">
              {mv(m, [txt(`${TOKENS[n].show}=`), ...decimalRow(m.mem.vars[n].re, m.setup.fmt)])}
            </div>
          ))}
        </div>
      )
    }
    case 'fn':
      return (
        <ScrollLine className="fx-input">
          <span>{s.which === 'f' ? 'f(x)=' : 'g(x)='}</span>
          {mv(m, s.ed.row, s.ed.cursor)}
        </ScrollLine>
      )
    case 'form': {
      const { start, view } = window4(s.labels, s.idx, s.ed ? 3 : ROWS)
      return (
        <div className="fx-list">
          <div className="fx-caption">{tr(s.title, m.setup.lang)}</div>
          {view.map((label, k) => {
            const i = start + k
            return (
              <div key={label} className={`fx-item fx-form-row ${i === s.idx ? 'sel' : ''}`}>
                <span>{tr(label, m.setup.lang)}</span>
                <span>:</span>
                <span className="fx-form-val">{mv(m, decimalRow(s.vals[i], m.setup.fmt))}</span>
              </div>
            )
          })}
          {s.ed && <ScrollLine className="fx-edit">{mv(m, s.ed.row, s.ed.cursor)}</ScrollLine>}
        </div>
      )
    }
    case 'grid':
      return <GridView m={m} s={s} />
    case 'table':
      return <TableView m={m} s={s} />
    case 'results': {
      const view = s.items.slice(s.idx, s.idx + s.per)
      if (s.per === 1) {
        const it = view[0]
        return (
          <>
            {it.head && <div className="fx-caption">{tr(it.head, m.setup.lang)}</div>}
            {it.label && <div className="fx-line">{mv(m, [txt(it.label)])}</div>}
            <ScrollLine className="fx-result">{mv(m, s.dec && it.alt ? it.alt : it.value)}</ScrollLine>
            <Arrows up={s.idx > 0} down={s.idx + 1 < s.items.length} />
          </>
        )
      }
      return (
        <div className={`fx-list ${s.per > 4 ? 'fx-small-list' : ''}`}>
          {view.map((it, k) => (
            <div key={k} className="fx-item fx-res-row">
              <span>{it.label}</span>
              <span className="fx-res-val">{mv(m, s.dec && it.alt ? it.alt : it.value)}</span>
            </div>
          ))}
          <Arrows up={s.idx > 0} down={s.idx + s.per < s.items.length} />
        </div>
      )
    }
  }
}

function Arrows({ up, down }: { up: boolean; down: boolean }) {
  return (
    <div className="fx-arrows">
      <span>{up ? '▲' : ''}</span>
      <span>{down ? '▼' : ''}</span>
    </div>
  )
}

function cellText(m: Machine, v: number | null | undefined): DRow {
  if (v === null || v === undefined || !Number.isFinite(v)) return [txt('ERROR')]
  return decimalRow(Number(v.toPrecision(6)), { k: 'norm', n: 1 })
}

function GridView({ m, s }: { m: Machine; s: Extract<Screen, { k: 'grid' }> }) {
  const grows = s.id === 'stat' || s.id === 'distList'
  const rowCount = grows && !s.readonly ? s.cells.length + 1 : s.cells.length
  const visible = 3
  const top = Math.min(Math.max(0, s.r - visible + 1), Math.max(0, rowCount - visible))
  const rows = Array.from({ length: Math.min(visible, rowCount - top) }, (_, k) => top + k)
  const selVal = s.cells[s.r]?.[s.c]
  const full: DRow | null = s.ed ? null : selVal === undefined ? null : realRow(selVal, m.setup)
  return (
    <div className="fx-grid-wrap">
      <table className="fx-grid">
        <thead>
          <tr>
            <th />
            {s.cols.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <th>{r + 1}</th>
              {s.cols.map((_, c) => (
                <td key={c} className={r === s.r && c === s.c ? 'sel' : ''}>
                  {r < s.cells.length ? mv(m, cellText(m, s.cells[r][c])) : ''}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ScrollLine className="fx-edit">{s.ed ? mv(m, s.ed.row, s.ed.cursor) : full ? mv(m, full) : <span className="fx-dim">{tr(s.title, m.setup.lang)}</span>}</ScrollLine>
    </div>
  )
}

function TableView({ m, s }: { m: Machine; s: Extract<Screen, { k: 'table' }> }) {
  const visible = 3
  const top = Math.min(Math.max(0, s.r - visible + 1), Math.max(0, s.rows.length - visible))
  const rows = s.rows.slice(top, top + visible)
  const sel = s.rows[s.r][s.c]
  return (
    <div className="fx-grid-wrap">
      <table className="fx-grid">
        <thead>
          <tr>
            <th />
            {s.cols.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, k) => (
            <tr key={top + k}>
              <th>{top + k + 1}</th>
              {row.map((v, c) => (
                <td key={c} className={top + k === s.r && c === s.c ? 'sel' : ''}>
                  {mv(m, cellText(m, v))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ScrollLine className="fx-edit">{mv(m, sel === null ? [txt('ERROR')] : realRow(sel, m.setup))}</ScrollLine>
    </div>
  )
}
