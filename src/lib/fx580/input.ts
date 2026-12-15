/**
 * Dòng nhập kiểu SÁCH (Math I/O) của máy tính ảo: phân số chồng, căn, số mũ,
 * log_a b, |x|, ∫, d/dx, Σ, Π — kèm con trỏ đi được vào từng ô trống.
 *
 * Một dòng là mảng `Item`: hoặc một token, hoặc một KHUÔN có các ô con (`s`),
 * mỗi ô lại là một dòng. Thứ tự các ô trong `s` là thứ tự con trỏ đi qua khi
 * bấm ▶ — đã đo trên máy: ∫ đi hàm số → cận dưới → cận trên.
 *
 * Mọi hàm ở đây THUẦN (trả trạng thái mới), để máy (`machine.ts`) và test dùng
 * chung, và để React chỉ việc vẽ lại.
 */

import { TOKENS, type TokId } from './tokens.ts'

export type TemplateKind =
  | 'frac' // [tử, mẫu]
  | 'mixed' // [phần nguyên, tử, mẫu]
  | 'sqrt' // [biểu thức dưới căn]
  | 'root' // [chỉ số căn, biểu thức]
  | 'pow' // [số mũ] — mũ của thứ đứng NGAY TRƯỚC
  | 'exp10' // [số mũ] — ×10^□
  | 'logab' // [cơ số, biểu thức]
  | 'abs' // [biểu thức]
  | 'int' // [hàm, cận dưới, cận trên]
  | 'deriv' // [hàm, giá trị x]
  | 'sum' // [hàm, x đầu, x cuối]
  | 'prod' // [hàm, x đầu, x cuối]
  | 'recur' // [chu kỳ] — số thập phân tuần hoàn 0,(3), phím ALPHA √

export type Item = { t: 'tok'; id: TokId } | { t: TemplateKind; s: Row[] }
export type Row = Item[]
export type Template = Extract<Item, { s: Row[] }>

export const SLOTS: Record<TemplateKind, number> = {
  frac: 2,
  mixed: 3,
  sqrt: 1,
  root: 2,
  pow: 1,
  exp10: 1,
  logab: 2,
  abs: 1,
  int: 3,
  deriv: 2,
  sum: 3,
  prod: 3,
  recur: 1,
}

/** ▲ / ▼ trong khuôn: ô nào nằm trên/dưới ô nào. */
const VERTICAL: Partial<Record<TemplateKind, { up: Record<number, number>; down: Record<number, number> }>> = {
  frac: { up: { 1: 0 }, down: { 0: 1 } },
  mixed: { up: { 2: 1 }, down: { 1: 2 } },
  int: { up: { 1: 2 }, down: { 2: 1 } },
  sum: { up: { 1: 2 }, down: { 2: 1 } },
  prod: { up: { 1: 2 }, down: { 2: 1 } },
}

export interface Step {
  /** Vị trí của khuôn trong dòng chứa nó. */
  i: number
  /** Ô nào của khuôn. */
  s: number
}

export interface Cursor {
  path: Step[]
  pos: number
}

export interface Editor {
  row: Row
  cursor: Cursor
}

export const EMPTY_EDITOR: Editor = { row: [], cursor: { path: [], pos: 0 } }

export function isTemplate(it: Item | undefined): it is Template {
  return !!it && it.t !== 'tok'
}

export function rowAt(root: Row, path: Step[]): Row {
  let row = root
  for (const st of path) {
    const it = row[st.i]
    if (!isTemplate(it)) throw new Error('Đường dẫn con trỏ hỏng')
    row = it.s[st.s]
  }
  return row
}

/** Thay dòng ở `path` bằng `next` — chép lại đúng nhánh bị đổi. */
function replaceRow(root: Row, path: Step[], next: Row): Row {
  if (path.length === 0) return next
  const [head, ...rest] = path
  const it = root[head.i] as Template
  const s = it.s.slice()
  s[head.s] = replaceRow(it.s[head.s], rest, next)
  const copy = root.slice()
  copy[head.i] = { ...it, s }
  return copy
}

function editRow(ed: Editor, fn: (row: Row) => Row): Row {
  return replaceRow(ed.row, ed.cursor.path, fn(rowAt(ed.row, ed.cursor.path)))
}

export function insertToken(ed: Editor, id: TokId): Editor {
  const { pos } = ed.cursor
  return {
    row: editRow(ed, (r) => [...r.slice(0, pos), { t: 'tok', id }, ...r.slice(pos)]),
    cursor: { path: ed.cursor.path, pos: pos + 1 },
  }
}

export function insertTokens(ed: Editor, ids: TokId[]): Editor {
  return ids.reduce(insertToken, ed)
}

export function newTemplate(kind: TemplateKind, filled: Row[] = []): Template {
  return { t: kind, s: Array.from({ length: SLOTS[kind] }, (_, i) => filled[i] ?? []) }
}

/**
 * Chèn khuôn và đưa con trỏ vào ô `enter` (mặc định ô đầu). Với `absorb`, các
 * token số/biến liền trước con trỏ chui vào ô đầu (2 rồi ■/□ → 2/□) — cách máy
 * làm với phân số khi đã gõ sẵn tử.
 */
export function insertTemplate(ed: Editor, kind: TemplateKind, opts: { enter?: number; absorb?: boolean; filled?: Row[] } = {}): Editor {
  const { pos, path } = ed.cursor
  const row = rowAt(ed.row, path)
  let start = pos
  if (opts.absorb) {
    while (start > 0) {
      const it = row[start - 1]
      if (it.t === 'tok' && (TOKENS[it.id].role === 'digit' || TOKENS[it.id].role === 'atom')) start--
      else break
    }
  }
  const absorbed = row.slice(start, pos)
  const filled = opts.filled ? opts.filled.slice() : []
  if (absorbed.length) filled[0] = absorbed
  const tpl = newTemplate(kind, filled)
  const enter = opts.enter ?? (absorbed.length ? 1 : 0)
  const next = [...row.slice(0, start), tpl, ...row.slice(pos)]
  return {
    row: replaceRow(ed.row, path, next),
    cursor: { path: [...path, { i: start, s: Math.min(enter, SLOTS[kind] - 1) }], pos: enter === 0 && absorbed.length ? absorbed.length : (tpl.s[Math.min(enter, SLOTS[kind] - 1)]?.length ?? 0) },
  }
}

// ── Di chuyển con trỏ ───────────────────────────────────────────────────────

function parentOf(ed: Editor): { tpl: Template; step: Step; parentPath: Step[] } | null {
  const { path } = ed.cursor
  if (path.length === 0) return null
  const parentPath = path.slice(0, -1)
  const step = path[path.length - 1]
  return { tpl: rowAt(ed.row, parentPath)[step.i] as Template, step, parentPath }
}

export function moveLeft(ed: Editor): Editor {
  const { path, pos } = ed.cursor
  const row = rowAt(ed.row, path)
  if (pos > 0) {
    const it = row[pos - 1]
    if (isTemplate(it)) {
      const s = it.s.length - 1
      return { ...ed, cursor: { path: [...path, { i: pos - 1, s }], pos: it.s[s].length } }
    }
    return { ...ed, cursor: { path, pos: pos - 1 } }
  }
  const p = parentOf(ed)
  if (!p) return { ...ed, cursor: { path, pos: row.length } } // vòng về cuối như máy
  if (p.step.s > 0) {
    const s = p.step.s - 1
    return { ...ed, cursor: { path: [...p.parentPath, { i: p.step.i, s }], pos: p.tpl.s[s].length } }
  }
  return { ...ed, cursor: { path: p.parentPath, pos: p.step.i } }
}

export function moveRight(ed: Editor): Editor {
  const { path, pos } = ed.cursor
  const row = rowAt(ed.row, path)
  if (pos < row.length) {
    const it = row[pos]
    if (isTemplate(it)) return { ...ed, cursor: { path: [...path, { i: pos, s: 0 }], pos: 0 } }
    return { ...ed, cursor: { path, pos: pos + 1 } }
  }
  const p = parentOf(ed)
  if (!p) return { ...ed, cursor: { path, pos: 0 } }
  if (p.step.s < p.tpl.s.length - 1) {
    return { ...ed, cursor: { path: [...p.parentPath, { i: p.step.i, s: p.step.s + 1 }], pos: 0 } }
  }
  return { ...ed, cursor: { path: p.parentPath, pos: p.step.i + 1 } }
}

/** ▲ / ▼ giữa tử và mẫu (và các ô trên/dưới). `null` = không đi được — để máy dùng phím cho việc khác. */
export function moveVertical(ed: Editor, dir: 'up' | 'down'): Editor | null {
  for (let depth = ed.cursor.path.length - 1; depth >= 0; depth--) {
    const parentPath = ed.cursor.path.slice(0, depth)
    const step = ed.cursor.path[depth]
    const tpl = rowAt(ed.row, parentPath)[step.i] as Template
    const target = VERTICAL[tpl.t]?.[dir][step.s]
    if (target !== undefined) {
      return { ...ed, cursor: { path: [...parentPath, { i: step.i, s: target }], pos: Math.min(ed.cursor.pos, tpl.s[target].length) } }
    }
  }
  return null
}

const allEmpty = (tpl: Template) => tpl.s.every((r) => r.length === 0)

/**
 * DEL: xoá thứ đứng TRƯỚC con trỏ. Trước con trỏ là khuôn còn nội dung thì con
 * trỏ chui vào ô cuối của khuôn (bấm DEL tiếp là xoá dần bên trong); khuôn rỗng
 * thì xoá luôn. Ở đầu một ô: khuôn rỗng thì xoá khuôn, không thì lùi ra trước khuôn.
 */
export function deleteBack(ed: Editor): Editor {
  const { path, pos } = ed.cursor
  const row = rowAt(ed.row, path)
  if (pos > 0) {
    const it = row[pos - 1]
    if (isTemplate(it) && !allEmpty(it)) {
      const s = it.s.length - 1
      return deleteBack({ ...ed, cursor: { path: [...path, { i: pos - 1, s }], pos: it.s[s].length } })
    }
    return { row: editRow(ed, (r) => [...r.slice(0, pos - 1), ...r.slice(pos)]), cursor: { path, pos: pos - 1 } }
  }
  const p = parentOf(ed)
  if (!p) return ed
  if (allEmpty(p.tpl)) {
    const parentRow = rowAt(ed.row, p.parentPath)
    return {
      row: replaceRow(ed.row, p.parentPath, [...parentRow.slice(0, p.step.i), ...parentRow.slice(p.step.i + 1)]),
      cursor: { path: p.parentPath, pos: p.step.i },
    }
  }
  if (p.step.s > 0) return moveLeft(ed)
  return { ...ed, cursor: { path: p.parentPath, pos: p.step.i } }
}

export function isEmpty(ed: Editor): boolean {
  return ed.row.length === 0
}

/** Toàn bộ token cấp ngoài cùng (để máy kiểm tra có dấu "=" hay ":" không). */
export function topTokens(row: Row): TokId[] {
  return row.flatMap((it) => (it.t === 'tok' ? [it.id] : []))
}

/** Dòng nhập viết thẳng hàng — dùng cho lịch sử, khoá React, và test. */
export function linear(row: Row): string {
  return row
    .map((it) => {
      if (it.t === 'tok') return TOKENS[it.id].show
      const [a, b, c] = it.s.map(linear)
      switch (it.t) {
        case 'frac':
          return `(${a})/(${b})`
        case 'mixed':
          return `${a}⌟${b}⌟${c}`
        case 'sqrt':
          return `√(${a})`
        case 'root':
          return `(${a})√(${b})`
        case 'pow':
          return `^(${a})`
        case 'exp10':
          return `×10^(${a})`
        case 'logab':
          return `log_(${a})(${b})`
        case 'abs':
          return `|${a}|`
        case 'int':
          return `∫(${a},${b},${c})`
        case 'deriv':
          return `d/dx(${a})|x=${b}`
        case 'sum':
          return `Σ(${a},${b},${c})`
        case 'prod':
          return `Π(${a},${b},${c})`
        case 'recur':
          return `(${a})`
      }
    })
    .join('')
}
