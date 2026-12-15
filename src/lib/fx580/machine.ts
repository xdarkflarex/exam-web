/**
 * Bộ điều khiển của máy tính ảo: trạng thái + `press(trạng thái, phím)`.
 *
 * Hàm thuần — React chỉ giữ trạng thái và vẽ (`components/fx580`), test bấm
 * phím y như trên máy. Mỗi màn hình (`Screen`) tự xử lý phím của nó; phần dùng
 * chung (soạn biểu thức, danh sách chọn, ô nhập số, bảng) viết một lần.
 */

import { solve as numericSolve } from '../tools/calculator/numeric.ts'
import { solveLinear, solvePolynomial, type Root } from '../tools/calculator/equations.ts'
import {
  CalcError,
  cx,
  evaluate,
  isMat,
  isScalar,
  isVec,
  type Cx,
  type ErrKind,
  type EvalCtx,
  type MatName,
  type Value,
  type VctName,
} from './evaluate.ts'
import {
  DEFAULT_SETUP,
  PLAIN_VIEW,
  decimalRow,
  engExpOf,
  exactOf,
  exactRow,
  hasExactForm,
  realRow,
  roundLikeDisplay,
  txt,
  type DRow,
  type Setup,
  type View,
} from './format.ts'
import {
  EMPTY_EDITOR,
  deleteBack,
  insertTemplate,
  insertTokens,
  moveLeft,
  moveRight,
  moveVertical,
  type Editor,
  type Row,
} from './input.ts'
import { editAction, listIndexOfKey, VAR_KEYS, type EditAct, type KeyContext, type KeyId, type Mod } from './keys.ts'
import { parseRow, splitStatements, variablesIn, type Ast } from './parse.ts'
import {
  binomialCD,
  binomialPD,
  inverseNormal,
  normalCD,
  normalPD,
  poissonCD,
  poissonPD,
  statVars,
  STAT_TYPES,
  type StatType,
} from './stats.ts'
import { MEMORY_VARS, TOKENS, isMemVar, type MemVar, type TokId } from './tokens.ts'

// ── Kiểu dữ liệu ───────────────────────────────────────────────────────────

export type ModeId = 'calc' | 'cmplx' | 'base' | 'matrix' | 'vector' | 'stat' | 'dist' | 'table' | 'eqn' | 'ineq' | 'verify' | 'ratio'

export const MODES: { id: ModeId; key: string; name: string }[] = [
  { id: 'calc', key: '1', name: 'Calculate' },
  { id: 'cmplx', key: '2', name: 'Complex' },
  { id: 'base', key: '3', name: 'Base-N' },
  { id: 'matrix', key: '4', name: 'Matrix' },
  { id: 'vector', key: '5', name: 'Vector' },
  { id: 'stat', key: '6', name: 'Statistics' },
  { id: 'dist', key: '7', name: 'Distribution' },
  { id: 'table', key: '8', name: 'Table' },
  { id: 'eqn', key: '9', name: 'Equation/Func' },
  { id: 'ineq', key: 'A', name: 'Inequality' },
  { id: 'verify', key: 'B', name: 'Verify' },
  { id: 'ratio', key: 'C', name: 'Ratio' },
]

export interface Mem {
  vars: Record<MemVar, Cx>
  ans: Cx
  preAns: Cx
  mats: Partial<Record<MatName, number[][]>>
  vcts: Partial<Record<VctName, number[]>>
}

export interface CalcRes {
  value: Value
  view: View
  canSD: boolean
}

export interface ResItem {
  head?: string
  label: string
  value: DRow
  /** Dạng thập phân (S⇔D). */
  alt?: DRow
}

export type Screen =
  | { k: 'off' }
  | { k: 'menu'; sel: number; back: Screen }
  | { k: 'list'; id: string; title: string; items: string[]; sel: number; back: Screen; arg?: string }
  | { k: 'digit'; id: string; lines: string[]; back: Screen; arg?: string }
  | { k: 'calc'; ed: Editor; res: CalcRes | null; hist: number | null }
  | { k: 'vars'; purpose: 'calc' | 'solve'; src: Row; queue: MemVar[]; idx: number; ed: Editor; solveVar: MemVar | null }
  | { k: 'solved'; src: Row; v: MemVar; x: number; lr: number }
  | { k: 'error'; e: ErrKind; back: Screen }
  | { k: 'rcl'; back: Screen }
  | { k: 'confirm'; id: string; lines: string[]; back: Screen }
  | { k: 'msg'; lines: string[]; back: Screen }
  | { k: 'fn'; which: 'f' | 'g'; ed: Editor }
  | { k: 'form'; id: string; title: string; labels: string[]; vals: number[]; idx: number; ed: Editor | null; back: Screen }
  | {
      k: 'grid'
      id: string
      arg: string
      title: string
      cols: string[]
      cells: number[][]
      r: number
      c: number
      ed: Editor | null
      readonly: boolean
      back: Screen
    }
  | { k: 'table'; cols: string[]; rows: (number | null)[][]; r: number; c: number }
  | { k: 'results'; title: string; items: ResItem[]; idx: number; per: number; dec: boolean; back: Screen }

export interface Data {
  tblF: Row
  tblG: Row
  tblRange: number[]
  eqn: { kind: 'simul' | 'poly'; n: number; cells: number[][] }
  ineq: { deg: number; type: number; cells: number[][] }
  ratio: { type: number; vals: number[] }
  dist: { kind: number; vals: Record<string, number>; xs: number[][] }
  stat: { type: StatType; rows: number[][] }
}

export interface Machine {
  mode: ModeId
  shift: boolean
  alpha: boolean
  sto: boolean
  setup: Setup
  mem: Mem
  screen: Screen
  radix: 2 | 8 | 10 | 16
  hist: { row: Row; res: CalcRes }[]
  undo: Editor | null
  data: Data
}

const zeroVars = (): Record<MemVar, Cx> => Object.fromEntries(MEMORY_VARS.map((v) => [v, cx(0)])) as Record<MemVar, Cx>

const freshMem = (): Mem => ({ vars: zeroVars(), ans: cx(0), preAns: cx(0), mats: {}, vcts: {} })

const freshData = (): Data => ({
  tblF: [],
  tblG: [],
  tblRange: [1, 5, 1],
  eqn: { kind: 'poly', n: 2, cells: [[0, 0, 0]] },
  ineq: { deg: 2, type: 0, cells: [[0, 0, 0]] },
  ratio: { type: 0, vals: [0, 0, 0] },
  dist: { kind: 0, vals: { x: 0, σ: 1, μ: 0, Lower: 0, Upper: 0, Area: 0, N: 0, p: 0, λ: 0 }, xs: [] },
  stat: { type: '1var', rows: [] },
})

const emptyCalc = (): Screen => ({ k: 'calc', ed: EMPTY_EDITOR, res: null, hist: null })

export function initMachine(): Machine {
  return {
    mode: 'calc',
    shift: false,
    alpha: false,
    sto: false,
    setup: { ...DEFAULT_SETUP },
    mem: freshMem(),
    screen: emptyCalc(),
    radix: 10,
    hist: [],
    undo: null,
    data: freshData(),
  }
}

// ── Tính toán dùng chung ──────────────────────────────────────────────────

export function ctxOf(m: Machine): EvalCtx {
  const st = m.mode === 'stat' && m.data.stat.rows.length ? statVars(m.data.stat.type, statRows(m)) : null
  return {
    angle: m.setup.angle,
    complex: m.mode === 'cmplx',
    radix: m.mode === 'base' ? m.radix : null,
    vars: m.mem.vars,
    ans: m.mem.ans,
    preAns: m.mem.preAns,
    mats: m.mem.mats,
    vcts: m.mem.vcts,
    stat: st,
    rnd: (x) => roundLikeDisplay(x, m.setup.fmt),
    random: Math.random,
  }
}

function statRows(m: Machine) {
  return m.data.stat.rows.map(([x, y = 0, f = 1]) => ({ x, y, f: m.setup.freq ? f : 1 }))
}

function evalRow(m: Machine, row: Row): Value {
  if (row.length === 0) throw new CalcError('Syntax ERROR')
  let ast: Ast
  try {
    ast = parseRow(row)
  } catch {
    throw new CalcError('Syntax ERROR')
  }
  return evaluate(ast, ctxOf(m))
}

/** Giá trị số thực của một ô nhập (hệ số, ô bảng…). */
function evalReal(m: Machine, row: Row): number {
  const v = evalRow(m, row)
  if (!isScalar(v)) throw new CalcError('Syntax ERROR')
  if (v.im !== 0) throw new CalcError('Math ERROR')
  return v.re
}

function asError(e: unknown): ErrKind {
  if (e instanceof CalcError) return e.kind
  return 'Math ERROR'
}

const set = (m: Machine, screen: Screen): Machine => ({ ...m, screen })

function errorAt(m: Machine, e: unknown, back: Screen): Machine {
  return set(m, { k: 'error', e: asError(e), back })
}

function keyCtx(m: Machine): KeyContext {
  return m.mode === 'base' ? 'base' : m.mode === 'cmplx' ? 'cmplx' : 'calc'
}

/** Áp một thao tác soạn thảo; null nếu thao tác không phải soạn thảo. */
function applyEdit(ed: Editor, act: EditAct): Editor | null {
  if ('ins' in act) return insertTokens(ed, act.ins)
  if ('tpl' in act) {
    const before = act.before ? insertTokens(ed, act.before) : ed
    return insertTemplate(before, act.tpl, { enter: act.enter, absorb: act.absorb, filled: act.filled })
  }
  switch (act.cmd) {
    case 'LEFT':
      return moveLeft(ed)
    case 'RIGHT':
      return moveRight(ed)
    case 'UP':
      return moveVertical(ed, 'up') ?? ed
    case 'DOWN':
      return moveVertical(ed, 'down') ?? ed
    case 'DEL':
      return deleteBack(ed)
  }
  return null
}

const editorAtEnd = (row: Row): Editor => ({ row, cursor: { path: [], pos: row.length } })
const editorAtStart = (row: Row): Editor => ({ row, cursor: { path: [], pos: 0 } })

function containsTok(row: Row, id: TokId): boolean {
  return row.some((it) => (it.t === 'tok' ? it.id === id : it.s.some((r) => containsTok(r, id))))
}

// ── Vào chế độ ─────────────────────────────────────────────────────────────

function list(id: string, title: string, items: string[], back: Screen, arg?: string): Screen {
  return { k: 'list', id, title, items, sel: 0, back, arg }
}

const MAT_NAMES = ['MatA', 'MatB', 'MatC', 'MatD'] as const
const VCT_NAMES = ['VctA', 'VctB', 'VctC', 'VctD'] as const
export const DIST_KINDS = ['Normal PD', 'Normal CD', 'Inverse Normal', 'Binomial PD', 'Binomial CD', 'Poisson PD', 'Poisson CD']
const DIST_LABELS: string[][] = [
  ['x', 'σ', 'μ'],
  ['Lower', 'Upper', 'σ', 'μ'],
  ['Area', 'σ', 'μ'],
  ['x', 'N', 'p'],
  ['x', 'N', 'p'],
  ['x', 'λ'],
  ['x', 'λ'],
]

function modeHome(m: Machine, mode: ModeId): Screen {
  const calc = emptyCalc()
  switch (mode) {
    case 'matrix':
      return list('defMat', 'Define Matrix', [...MAT_NAMES], calc)
    case 'vector':
      return list('defVct', 'Define Vector', [...VCT_NAMES], calc)
    case 'stat':
      return list('statType', 'Statistics', STAT_TYPES.map((t) => t.label), calc)
    case 'dist':
      return list('distType', 'Distribution', DIST_KINDS, calc)
    case 'table':
      return { k: 'fn', which: 'f', ed: editorAtEnd(m.data.tblF) }
    case 'eqn':
      return list('eqnType', 'Equation/Func', ['Simul Equation', 'Polynomial'], calc)
    case 'ineq':
      return list('ineqDeg', 'Polynomial Degree?', ['ax²+bx+c', 'ax³+bx²+cx+d', 'ax⁴+bx³+cx²+dx+e'], calc)
    case 'ratio':
      return list('ratioType', 'Ratio', ['A:B=X:D', 'A:B=C:X'], calc)
    default:
      return calc
  }
}

function enterMode(m: Machine, mode: ModeId): Machine {
  const mm: Machine = { ...m, mode, hist: [], undo: null, radix: 10 }
  return set(mm, modeHome(mm, mode))
}

// ── Phím ───────────────────────────────────────────────────────────────────

export function press(m: Machine, key: KeyId): Machine {
  if (m.screen.k === 'off') return key === 'ON' ? set({ ...m, shift: false, alpha: false }, modeHome(m, m.mode)) : m
  if (key === 'SHIFT') return { ...m, shift: !m.shift, alpha: false }
  if (key === 'ALPHA') return { ...m, alpha: !m.alpha, shift: false }
  const mod: Mod = m.shift ? 's' : m.alpha ? 'a' : 'n'
  const base: Machine = { ...m, shift: false, alpha: false }

  if (key === 'ON') return set({ ...base, sto: false }, modeHome(base, base.mode))
  if (key === 'AC' && mod === 's') return set({ ...base, sto: false }, { k: 'off' })
  if (key === 'MENU') {
    if (mod === 's') return set(base, setupList(base.screen))
    const sel = MODES.findIndex((x) => x.id === base.mode)
    return set({ ...base, sto: false }, { k: 'menu', sel, back: base.screen })
  }
  if (key === '9' && mod === 's' && base.screen.k !== 'list' && base.screen.k !== 'digit') {
    return set(base, list('reset', 'Reset', ['Setup Data', 'Variable Memory', 'Initialize All'], base.screen))
  }
  if (base.sto) return stoKey(base, key)

  const s = base.screen
  switch (s.k) {
    case 'menu':
      return menuKey(base, s, key)
    case 'list':
      return listKey(base, s, key)
    case 'digit':
      return digitKey(base, s, key)
    case 'calc':
      return calcKey(base, s, key, mod)
    case 'vars':
      return varsKey(base, s, key, mod)
    case 'solved':
      return solvedKey(base, s, key)
    case 'error':
      return errorKey(base, s, key)
    case 'rcl':
      return rclKey(base, s, key)
    case 'confirm':
      return confirmKey(base, s, key)
    case 'msg':
      return key === 'AC' || key === 'EQ' ? set(base, s.back) : base
    case 'fn':
      return fnKey(base, s, key, mod)
    case 'form':
      return formKey(base, s, key, mod)
    case 'grid':
      return gridKey(base, s, key, mod)
    case 'table':
      return tableKey(base, s, key)
    case 'results':
      return resultsKey(base, s, key, mod)
  }
  return base
}

// ── MENU ───────────────────────────────────────────────────────────────────

function menuKey(m: Machine, s: Extract<Screen, { k: 'menu' }>, key: KeyId): Machine {
  const n = MODES.length
  const pick = (i: number) => enterMode(m, MODES[i].id)
  switch (key) {
    case 'LEFT':
      return set(m, { ...s, sel: (s.sel + n - 1) % n })
    case 'RIGHT':
      return set(m, { ...s, sel: (s.sel + 1) % n })
    case 'UP':
      return set(m, { ...s, sel: (s.sel + n - 4) % n })
    case 'DOWN':
      return set(m, { ...s, sel: (s.sel + 4) % n })
    case 'EQ':
      return pick(s.sel)
    case 'AC':
      return set(m, s.back)
  }
  const i = listIndexOfKey(key)
  return i !== null && i < n ? pick(i) : m
}

// ── Danh sách chọn ─────────────────────────────────────────────────────────

/**
 * Danh sách của máy: tối đa 4 mục một trang, đánh số lại 1–4 mỗi trang, ▲▼ lật
 * trang. `PAGE_BREAK` trong danh sách mục ép sang trang mới (OPTN thống kê có
 * trang chỉ 3 mục). `sel` của màn hình danh sách là số trang.
 */
export const PAGE = 4
export const PAGE_BREAK = '\f'

export function listPages(items: string[]): { label: string; idx: number }[][] {
  const pages: { label: string; idx: number }[][] = []
  let cur: { label: string; idx: number }[] = []
  let idx = 0
  for (const it of items) {
    if (it === PAGE_BREAK) {
      if (cur.length) pages.push(cur)
      cur = []
      continue
    }
    if (cur.length === PAGE) {
      pages.push(cur)
      cur = []
    }
    cur.push({ label: it, idx: idx++ })
  }
  if (cur.length) pages.push(cur)
  return pages
}

const realItems = (items: string[]) => items.filter((x) => x !== PAGE_BREAK)

function listKey(m: Machine, s: Extract<Screen, { k: 'list' }>, key: KeyId): Machine {
  const pages = listPages(s.items)
  const page = Math.min(s.sel, pages.length - 1)
  if (key === 'UP') return page > 0 ? set(m, { ...s, sel: page - 1 }) : m
  if (key === 'DOWN') return page + 1 < pages.length ? set(m, { ...s, sel: page + 1 }) : m
  if (key === 'AC' || key === 'LEFT') return set(m, s.back)
  const d = /^[1-4]$/.test(key) ? Number(key) - 1 : null
  const hit = d === null ? undefined : pages[page][d]
  return hit ? pickList(m, s, hit.idx) : m
}

/** Đưa một thao tác soạn thảo vào màn hình tính đứng sau danh sách. */
function insertInto(m: Machine, back: Screen, act: EditAct): Machine {
  if (back.k === 'calc') {
    const ed = back.res ? EMPTY_EDITOR : back.ed
    return set(m, { k: 'calc', ed: applyEdit(ed, act) ?? ed, res: null, hist: null })
  }
  if (back.k === 'vars') return set(m, { ...back, ed: applyEdit(back.ed, act) ?? back.ed })
  if (back.k === 'fn') return set(m, { ...back, ed: applyEdit(back.ed, act) ?? back.ed })
  if (back.k === 'form') return set(m, { ...back, ed: applyEdit(back.ed ?? EMPTY_EDITOR, act) })
  if (back.k === 'grid' && !back.readonly) return set(m, { ...back, ed: applyEdit(back.ed ?? EMPTY_EDITOR, act) })
  return set(m, back)
}

const insTok = (id: TokId): EditAct => ({ ins: [id] })

/** Bốn mục một trang, đúng thứ tự trên máy (Contrast ở trang cuối không làm). */
const SETUP_ITEMS = ['Input/Output', 'Angle Unit', 'Number Format', 'Engineer Symbol', 'Fraction Result', 'Complex', 'Statistics', 'Equation/Func', 'Table', 'Recurring Dec', 'Decimal Mark', 'Digit Separator', 'Language']

function setupList(back: Screen): Screen {
  return list('setup', 'SETUP', SETUP_ITEMS, back)
}

const SETUP_SUB: Record<number, { title: string; items: string[]; apply: (s: Setup, i: number) => Setup | 'digit' }> = {
  0: {
    title: 'Input/Output',
    items: ['MathI/MathO', 'MathI/DecimalO', 'LineI/LineO', 'LineI/DecimalO'],
    apply: (s, i) => ({ ...s, input: i < 2 ? 'math' : 'line', output: i % 2 === 0 ? 'exact' : 'decimal' }),
  },
  1: { title: 'Angle Unit', items: ['Degree', 'Radian', 'Gradian'], apply: (s, i) => ({ ...s, angle: (['deg', 'rad', 'gra'] as const)[i] }) },
  2: { title: 'Number Format', items: ['Fix', 'Sci', 'Norm'], apply: () => 'digit' },
  3: { title: 'Engineer Symbol', items: ['On', 'Off'], apply: (s, i) => ({ ...s, engSymbol: i === 0 }) },
  4: { title: 'Fraction Result', items: ['ab/c', 'd/c'], apply: (s, i) => ({ ...s, frac: i === 0 ? 'abc' : 'dc' }) },
  5: { title: 'Complex', items: ['a+bi', 'r∠θ'], apply: (s, i) => ({ ...s, cplx: i === 0 ? 'rect' : 'polar' }) },
  6: { title: 'Frequency?', items: ['On', 'Off'], apply: (s, i) => ({ ...s, freq: i === 0 }) },
  7: { title: 'Complex Roots', items: ['On', 'Off'], apply: (s, i) => ({ ...s, eqComplex: i === 0 }) },
  8: { title: 'Table', items: ['f(x)', 'f(x),g(x)'], apply: (s, i) => ({ ...s, table: i === 0 ? 'f' : 'fg' }) },
  9: { title: 'Recurring Dec', items: ['On', 'Off'], apply: (s, i) => ({ ...s, recurring: i === 0 }) },
  10: { title: 'Decimal Mark', items: ['Dot', 'Comma'], apply: (s, i) => ({ ...s, decComma: i === 1 }) },
  11: { title: 'Digit Separator', items: ['On', 'Off'], apply: (s, i) => ({ ...s, digitSep: i === 0 }) },
  12: { title: 'Language', items: ['English', 'Tiếng Việt'], apply: (s, i) => ({ ...s, lang: i === 0 ? 'en' : 'vi' }) },
}

function pickList(m: Machine, s0: Extract<Screen, { k: 'list' }>, i: number): Machine {
  const s = { ...s0, items: realItems(s0.items) }
  const back = s.back
  const ins = (id: TokId) => insertInto(m, back, insTok(id))
  switch (s.id) {
    case 'setup': {
      const sub = SETUP_SUB[i]
      return set(m, list('setupSub', sub.title, sub.items, back, String(i)))
    }
    case 'setupSub': {
      const res = SETUP_SUB[Number(s.arg)].apply(m.setup, i)
      if (res === 'digit') {
        const kind = ['fix', 'sci', 'norm'][i]
        const lines = kind === 'norm' ? ['Norm 1~2?'] : [`${kind === 'fix' ? 'Fix' : 'Sci'} 0~9?`]
        return set(m, { k: 'digit', id: 'fmt', lines, back, arg: kind })
      }
      return set({ ...m, setup: res }, back)
    }
    case 'reset': {
      const lines = [['Reset Setup?'], ['Clear Variables?'], ['Initialize All?']][i]
      return set(m, { k: 'confirm', id: String(i), lines: [...lines, '[=] :Yes', '[AC]:Cancel'], back })
    }
    // OPTN — Tính toán
    case 'optCalc':
      return set(m, calcOptionSub(i, back))
    case 'optEng':
      return ins(ENG_TOKENS[i])
    case 'optHyp':
      return ins((['sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh'] as const)[i])
    case 'optAngle':
      return ins((['degU', 'radU', 'graU'] as const)[i])
    case 'optCmplx':
      return ins((['Arg', 'Conjg', 'ReP', 'ImP', 'toPolar', 'toRect'] as const)[i])
    case 'optBase':
      return ins((['preD', 'preH', 'preB', 'preO', 'and', 'or', 'xor', 'xnor', 'Not', 'Neg'] as const)[i])
    case 'optVerify':
      return ins((['eq', 'ne', 'gt', 'lt', 'ge', 'le'] as const)[i])
    case 'optMat': {
      if (i === 0) return set(m, list('defMat', 'Define Matrix', [...MAT_NAMES], back))
      if (i === 1) return set(m, list('editMat', 'Edit Matrix', [...MAT_NAMES], back))
      return ins((['MatA', 'MatB', 'MatC', 'MatD', 'MatAns', 'det', 'Trn', 'Identity'] as const)[i - 2])
    }
    case 'optVct': {
      if (i === 0) return set(m, list('defVct', 'Define Vector', [...VCT_NAMES], back))
      if (i === 1) return set(m, list('editVct', 'Edit Vector', [...VCT_NAMES], back))
      return ins((['VctA', 'VctB', 'VctC', 'VctD', 'VctAns', 'dot', 'Angle', 'UnitV'] as const)[i - 2])
    }
    case 'defMat':
      return set(m, { k: 'digit', id: 'matRows', lines: [`Matrix ${MAT_NAMES[i].slice(3)}`, 'Number of Rows?', 'Select 1~4'], back, arg: MAT_NAMES[i] })
    case 'editMat':
    case 'editVct': {
      const name = (s.id === 'editMat' ? MAT_NAMES : VCT_NAMES)[i]
      const cells = s.id === 'editMat' ? m.mem.mats[name as MatName] : m.mem.vcts[name as VctName]?.map((v) => [v])
      if (!cells) return set(m, { k: 'error', e: 'Dimension ERROR', back })
      return set(m, s.id === 'editMat' ? matGrid(name, cells) : vctGrid(name, cells.map((r) => r[0])))
    }
    case 'defVct':
      return set(m, { k: 'digit', id: 'vctDim', lines: [`Vector ${VCT_NAMES[i].slice(3)}`, 'Dimension?', 'Select 2~3'], back, arg: VCT_NAMES[i] })
    // Thống kê
    case 'statType': {
      const type = STAT_TYPES[i].id
      const mm = { ...m, data: { ...m.data, stat: { ...m.data.stat, type } } }
      return set(mm, statGrid(mm))
    }
    case 'optStatEd':
    case 'optStat':
      return pickStatOption(m, s, i)
    case 'statSum':
    case 'statVar':
    case 'statMinMax':
    case 'statReg':
      return ins(STAT_TOKENS[s.id](m.data.stat.type)[i])
    // Phân phối
    case 'distType': {
      const mm = { ...m, data: { ...m.data, dist: { ...m.data.dist, kind: i } } }
      if (i === 1 || i === 2) return set(mm, distForm(mm, false, s))
      return set(mm, list('distLV', DIST_KINDS[i], ['List', 'Variable'], s))
    }
    case 'distLV':
      if (i === 1) return set(m, distForm(m, false, s))
      return set(m, {
        k: 'grid',
        id: 'distList',
        arg: '',
        title: DIST_KINDS[m.data.dist.kind],
        cols: ['x'],
        cells: m.data.dist.xs.length ? m.data.dist.xs : [],
        r: 0,
        c: 0,
        ed: null,
        readonly: false,
        back: s,
      })
    // Phương trình
    case 'eqnType':
      // Máy hỏi bằng một màn hình chờ chữ số, không phải danh sách.
      if (i === 0) return set(m, { k: 'digit', id: 'eqnN', lines: ['Simul Equation', 'Number of Unknowns?', '', 'Select 2~4'], back: s })
      return set(m, { k: 'digit', id: 'polyDeg', lines: ['Polynomial', 'Degree?', '', 'Select 2~4'], back: s })
  }
  return pickList2(m, s, i)
}

function startEqn(m: Machine, s: Screen, id: 'eqnN' | 'polyDeg', n: number): Machine {
  switch (id) {
    case 'eqnN':
    case 'polyDeg': {
      const kind = id === 'eqnN' ? 'simul' : 'poly'
      const prev = m.data.eqn
      const rows = kind === 'simul' ? n : 1
      const cols = kind === 'simul' ? n + 1 : n + 1
      const cells = prev.kind === kind && prev.n === n ? prev.cells : Array.from({ length: rows }, () => Array(cols).fill(0))
      const mm = { ...m, data: { ...m.data, eqn: { kind, n, cells } as Data['eqn'] } }
      return set(mm, eqnGrid(mm, s))
    }
  }
}

function pickList2(m: Machine, s: Extract<Screen, { k: 'list' }>, i: number): Machine {
  switch (s.id) {
    case 'ineqDeg': {
      const deg = i + 2
      const shapes = [
        ['ax²+bx+c>0', 'ax²+bx+c<0', 'ax²+bx+c≥0', 'ax²+bx+c≤0'],
        ['ax³+bx²+cx+d>0', 'ax³+bx²+cx+d<0', 'ax³+bx²+cx+d≥0', 'ax³+bx²+cx+d≤0'],
        ['ax⁴+bx³+cx²+dx+e>0', 'ax⁴+bx³+cx²+dx+e<0', 'ax⁴+bx³+cx²+dx+e≥0', 'ax⁴+bx³+cx²+dx+e≤0'],
      ][i]
      return set(m, list('ineqType', 'Inequality', shapes, s, String(deg)))
    }
    case 'ineqType': {
      const deg = Number(s.arg)
      const prev = m.data.ineq
      const cells = prev.deg === deg ? prev.cells : [Array(deg + 1).fill(0)]
      const mm = { ...m, data: { ...m.data, ineq: { deg, type: i, cells } } }
      return set(mm, {
        k: 'grid',
        id: 'ineq',
        arg: s.items[i],
        title: s.items[i],
        cols: 'abcde'.slice(0, deg + 1).split(''),
        cells,
        r: 0,
        c: 0,
        ed: null,
        readonly: false,
        back: s,
      })
    }
    case 'ratioType': {
      const mm = { ...m, data: { ...m.data, ratio: { ...m.data.ratio, type: i } } }
      return set(mm, {
        k: 'form',
        id: 'ratio',
        title: s.items[i],
        labels: i === 0 ? ['A', 'B', 'D'] : ['A', 'B', 'C'],
        vals: mm.data.ratio.vals,
        idx: 0,
        ed: null,
        back: s,
      })
    }
  }
  return m
}

// ── Ô chọn một chữ số ──────────────────────────────────────────────────────

function digitKey(m: Machine, s: Extract<Screen, { k: 'digit' }>, key: KeyId): Machine {
  if (key === 'AC') return set(m, s.back)
  if (!/^\d$/.test(key)) return m
  const d = Number(key)
  switch (s.id) {
    case 'fmt': {
      if (s.arg === 'norm') {
        if (d !== 1 && d !== 2) return m
        return set({ ...m, setup: { ...m.setup, fmt: { k: 'norm', n: d } } }, s.back)
      }
      return set({ ...m, setup: { ...m.setup, fmt: { k: s.arg as 'fix' | 'sci', n: d } } }, s.back)
    }
    case 'matRows':
      if (d < 1 || d > 4) return m
      return set(m, { k: 'digit', id: 'matCols', lines: [s.lines[0], 'Number of Columns?', 'Select 1~4'], back: s.back, arg: `${s.arg}:${d}` })
    case 'matCols': {
      if (d < 1 || d > 4) return m
      const [name, rows] = s.arg!.split(':')
      const cells = Array.from({ length: Number(rows) }, () => Array(d).fill(0))
      const mm = { ...m, mem: { ...m.mem, mats: { ...m.mem.mats, [name]: cells } } }
      return set(mm, matGrid(name, cells))
    }
    case 'eqnN':
    case 'polyDeg':
      if (d < 2 || d > 4) return m
      return startEqn(m, s.back, s.id, d)
    case 'vctDim': {
      if (d !== 2 && d !== 3) return m
      const v = Array(d).fill(0)
      const mm = { ...m, mem: { ...m.mem, vcts: { ...m.mem.vcts, [s.arg!]: v } } }
      return set(mm, vctGrid(s.arg!, v))
    }
  }
  return m
}

function matGrid(name: string, cells: number[][]): Screen {
  return { k: 'grid', id: 'mat', arg: name, title: name, cols: cells[0].map((_, j) => String(j + 1)), cells, r: 0, c: 0, ed: null, readonly: false, back: emptyCalc() }
}

function vctGrid(name: string, v: number[]): Screen {
  return { k: 'grid', id: 'vct', arg: name, title: name, cols: v.map((_, j) => String(j + 1)), cells: [v], r: 0, c: 0, ed: null, readonly: false, back: emptyCalc() }
}

// ── Màn hình tính ──────────────────────────────────────────────────────────

/** Phím phép tính nối tiếp kết quả: bấm "+" ngay sau kết quả là "Ans+". */
function continuesAns(act: EditAct): boolean {
  if ('ins' in act) {
    const r = TOKENS[act.ins[0]].role
    return r === 'infix' || (r === 'postfix' && act.ins[0] !== 'toPolar' && act.ins[0] !== 'toRect')
  }
  return 'tpl' in act && act.tpl === 'pow' && !act.before
}

const CALC_OPTIONS = ['Hyperbolic Func', 'Angle Unit', 'Engineer Symbol']
const ENG_TOKENS = ['engk', 'engM', 'engG', 'engT', 'engP', 'engm', 'engu', 'engn', 'engp', 'engf'] as const

function calcOptionSub(i: number, back: Screen): Screen {
  if (i === 0) return list('optHyp', 'Hyperbolic Func', ['sinh', 'cosh', 'tanh', 'sinh⁻¹', 'cosh⁻¹', 'tanh⁻¹'], back)
  if (i === 1) return list('optAngle', 'Angle Unit', ['°', 'ʳ', 'ᵍ'], back)
  return list('optEng', 'Engineer Symbol', ENG_TOKENS.map((t) => TOKENS[t].show), back)
}

function optnList(m: Machine, back: Screen): Screen | null {
  switch (m.mode) {
    case 'calc':
      return list('optCalc', 'OPTN', CALC_OPTIONS, back)
    case 'cmplx':
      return list('optCmplx', 'OPTN', ['Argument', 'Conjugate', 'Real Part', 'Imaginary Part', 'Polar Coord (▸r∠θ)', 'Rectangular Coord (▸a+bi)'], back)
    case 'base':
      return list('optBase', 'OPTN', ['Decimal (d)', 'Hexadecimal (h)', 'Binary (b)', 'Octal (o)', 'and', 'or', 'xor', 'xnor', 'Not', 'Neg'], back)
    case 'matrix':
      return list('optMat', 'OPTN', ['Define Matrix', 'Edit Matrix', 'MatA', 'MatB', 'MatC', 'MatD', 'MatAns', 'Determinant', 'Transposition', 'Identity'], back)
    case 'vector':
      return list('optVct', 'OPTN', ['Define Vector', 'Edit Vector', 'VctA', 'VctB', 'VctC', 'VctD', 'VctAns', 'Dot Product', 'Angle', 'Unit Vector'], back)
    case 'verify':
      return list('optVerify', 'OPTN', ['=', '≠', '>', '<', '≥', '≤'], back)
    case 'stat':
      return list('optStat', 'OPTN', statOptions(m, false), back)
  }
  return null
}

function calcKey(m: Machine, s: Extract<Screen, { k: 'calc' }>, key: KeyId, mod: Mod): Machine {
  const act = editAction(key, mod, keyCtx(m))
  if (!act) return m
  if (s.res) return calcResultKey(m, s as CalcScreenWithRes, act)
  if ('cmd' in act) {
    switch (act.cmd) {
      case 'EQ':
        return runCalc(m, s.ed, false)
      case 'APPROX':
      case 'SD':
        return runCalc(m, s.ed, true)
      case 'CALC':
        return startVars(m, s.ed.row, 'calc')
      case 'SOLVE':
        return startVars(m, s.ed.row, 'solve')
      case 'OPTN': {
        const l = optnList(m, s)
        return l ? set(m, l) : m
      }
      case 'STO':
        return s.ed.row.length ? { ...m, sto: true } : m
      case 'RCL':
        return set(m, { k: 'rcl', back: s })
      case 'MPLUS':
      case 'MMINUS':
        return addToM(runCalc(m, s.ed, false), act.cmd === 'MPLUS' ? 1 : -1)
      case 'DMS':
        return editCalc(m, s, insertTokens(s.ed, ['dms']))
      case 'UNDO':
        return m.undo ? { ...set(m, { ...s, ed: m.undo }), undo: s.ed } : m
      case 'AC':
        return set(m, emptyCalc())
      case 'UP':
        if (s.ed.row.length === 0 && m.hist.length) return showHist(m, m.hist.length - 1)
        break
      case 'BASE10':
      case 'BASE16':
      case 'BASE2':
      case 'BASE8':
        return { ...m, radix: RADIX_OF[act.cmd] }
    }
  }
  const ed = applyEdit(s.ed, act)
  return ed ? editCalc(m, s, ed) : m
}

const RADIX_OF = { BASE10: 10, BASE16: 16, BASE2: 2, BASE8: 8 } as const

function editCalc(m: Machine, s: Extract<Screen, { k: 'calc' }>, ed: Editor): Machine {
  return { ...set(m, { ...s, ed, hist: null }), undo: s.ed }
}

type CalcScreenWithRes = Extract<Screen, { k: 'calc' }> & { res: CalcRes }

function showHist(m: Machine, i: number): Machine {
  const h = m.hist[i]
  return set(m, { k: 'calc', ed: editorAtEnd(h.row), res: h.res, hist: i })
}

function calcResultKey(m: Machine, s: CalcScreenWithRes, act: EditAct): Machine {
  const res = s.res
  const value = res.value
  const withView = (view: View) => set(m, { ...s, res: { ...res, view } })
  if ('cmd' in act) {
    switch (act.cmd) {
      case 'EQ':
        return runCalc(m, s.ed, false)
      case 'APPROX':
        return runCalc(m, s.ed, true)
      case 'SD':
        return res.canSD ? withView({ ...res.view, decimal: !res.view.decimal, eng: null, dms: false, fact: false }) : m
      case 'MIXED':
        return withView({ ...res.view, mixed: !res.view.mixed, decimal: false })
      case 'ENG':
      case 'ENGL': {
        if (!isScalar(value) || value.im !== 0 || m.mode === 'base') return m
        const cur = res.view.eng ?? engExpOf(value.re) + (act.cmd === 'ENG' ? 3 : -3)
        return withView({ ...res.view, eng: act.cmd === 'ENG' ? cur - 3 : cur + 3, dms: false, fact: false })
      }
      case 'DMS':
        return isScalar(value) && value.im === 0 ? withView({ ...res.view, dms: !res.view.dms, eng: null, fact: false }) : m
      case 'FACT':
        return isScalar(value) && value.im === 0 ? withView({ ...res.view, fact: !res.view.fact, eng: null, dms: false }) : m
      case 'LEFT':
      case 'DEL':
        return set(m, { k: 'calc', ed: editorAtEnd(s.ed.row), res: null, hist: null })
      case 'RIGHT':
        return set(m, { k: 'calc', ed: editorAtStart(s.ed.row), res: null, hist: null })
      case 'UP':
      case 'DOWN': {
        const cur = s.hist ?? m.hist.length - 1
        const next = cur + (act.cmd === 'UP' ? -1 : 1)
        return next >= 0 && next < m.hist.length ? showHist(m, next) : m
      }
      case 'AC':
        return set(m, emptyCalc())
      case 'CALC':
        return startVars(m, s.ed.row, 'calc')
      case 'SOLVE':
        return startVars(m, s.ed.row, 'solve')
      case 'STO':
        return { ...m, sto: true }
      case 'MPLUS':
      case 'MMINUS':
        return addToM(m, act.cmd === 'MPLUS' ? 1 : -1)
      case 'OPTN': {
        const l = optnList(m, s)
        return l ? set(m, l) : m
      }
      case 'RCL':
        return set(m, { k: 'rcl', back: emptyCalc() })
      case 'BASE10':
      case 'BASE16':
      case 'BASE2':
      case 'BASE8':
        return { ...m, radix: RADIX_OF[act.cmd] }
    }
    return m
  }
  const start: Editor = continuesAns(act) ? insertTokens(EMPTY_EDITOR, ['Ans']) : EMPTY_EDITOR
  const ed = applyEdit(start, act)
  return ed ? set(m, { k: 'calc', ed, res: null, hist: null }) : m
}

function addToM(m: Machine, sign: 1 | -1): Machine {
  const s = m.screen
  if (s.k !== 'calc' || !s.res || !isScalar(s.res.value)) return m
  const v = s.res.value
  const M = m.mem.vars.M
  return { ...m, mem: { ...m.mem, vars: { ...m.mem.vars, M: cx(M.re + sign * v.re, M.im + sign * v.im) } } }
}

function storeAns(m: Machine, v: Value): Machine {
  const mem = m.mem
  if (isScalar(v)) return { ...m, mem: { ...mem, preAns: mem.ans, ans: v } }
  if (isMat(v)) return { ...m, mem: { ...mem, mats: { ...mem.mats, MatAns: v.m } } }
  if (isVec(v)) return { ...m, mem: { ...mem, vcts: { ...mem.vcts, VctAns: v.v } } }
  if (v.k === 'pair') return { ...m, mem: { ...mem, preAns: mem.ans, ans: cx(v.a) } }
  return m
}

function storeVar(m: Machine, name: MemVar, v: Cx): Machine {
  return { ...m, mem: { ...m.mem, vars: { ...m.mem.vars, [name]: v } } }
}

function canToggleSD(v: Value, m: Machine): boolean {
  if (!isScalar(v)) return false
  if (m.mode === 'base') return false
  return hasExactForm(v.re, m.setup) || (v.im !== 0 && hasExactForm(v.im, m.setup))
}

/** Bấm "=": tính, lưu Ans, hiện kết quả (ma trận / vectơ mở màn hình riêng). */
function runCalc(m: Machine, ed: Editor, approx: boolean): Machine {
  const row = ed.row
  if (row.length === 0) return m
  const editing: Screen = { k: 'calc', ed: editorAtEnd(row), res: null, hist: null }
  let mm = m
  let last: Value = cx(0)
  try {
    for (const stmt of splitStatements(row)) {
      let target: MemVar | null = null
      let expr = stmt
      const n = stmt.length
      if (n >= 2) {
        const a = stmt[n - 2]
        const b = stmt[n - 1]
        if (a.t === 'tok' && a.id === 'sto' && b.t === 'tok' && isMemVar(b.id)) {
          target = b.id
          expr = stmt.slice(0, -2)
        }
      }
      if (expr.some((it) => it.t === 'tok' && it.id === 'sto')) throw new CalcError('Syntax ERROR')
      let ast: Ast
      try {
        ast = parseRow(expr)
      } catch {
        throw new CalcError('Syntax ERROR')
      }
      if (ast.k === 'rel' && mm.mode !== 'verify') throw new CalcError('Syntax ERROR')
      if (ast.k !== 'rel' && mm.mode === 'verify') throw new CalcError('Syntax ERROR')
      last = evaluate(ast, ctxOf(mm))
      mm = storeAns(mm, last)
      if (target) {
        if (!isScalar(last)) throw new CalcError('Syntax ERROR')
        mm = storeVar(mm, target, last)
      }
    }
  } catch (e) {
    return errorAt(m, e, editing)
  }

  if (isMat(last)) {
    const g = matGrid('MatAns', last.m)
    return set(mm, { ...g, readonly: true, back: emptyCalc() } as Screen)
  }
  if (isVec(last)) {
    const g = vctGrid('VctAns', last.v)
    return set(mm, { ...g, readonly: true, back: emptyCalc() } as Screen)
  }
  const real = isScalar(last) && last.im === 0
  const view: View = { ...PLAIN_VIEW, decimal: approx, dms: real && containsTok(row, 'dms') }
  const res: CalcRes = { value: last, view, canSD: canToggleSD(last, mm) }
  const hist = [...mm.hist, { row, res }].slice(-30)
  return set({ ...mm, hist, undo: null }, { k: 'calc', ed: editorAtEnd(row), res, hist: null })
}

// ── STO / RECALL ───────────────────────────────────────────────────────────

function stoKey(m: Machine, key: KeyId): Machine {
  const mm = { ...m, sto: false }
  const v = VAR_KEYS[key]
  const s = mm.screen
  if (!v || s.k !== 'calc') return mm
  const row: Row = [...s.ed.row, { t: 'tok', id: 'sto' }, { t: 'tok', id: v }]
  return runCalc(mm, editorAtEnd(row), false)
}

function rclKey(m: Machine, s: Extract<Screen, { k: 'rcl' }>, key: KeyId): Machine {
  if (key === 'AC') return set(m, s.back)
  const v = VAR_KEYS[key]
  if (!v) return m
  return insertInto(m, s.back, insTok(v))
}

// ── CALC / SOLVE ───────────────────────────────────────────────────────────

function startVars(m: Machine, src: Row, purpose: 'calc' | 'solve'): Machine {
  if (src.length === 0) return m
  const back: Screen = { k: 'calc', ed: editorAtEnd(src), res: null, hist: null }
  let ast: Ast
  try {
    ast = parseRow(splitStatements(src)[0])
  } catch {
    return set(m, { k: 'error', e: 'Syntax ERROR', back })
  }
  const vars = variablesIn(ast, MEMORY_VARS).filter(isMemVar)
  if (purpose === 'calc') {
    if (vars.length === 0) return runCalc(m, editorAtEnd(src), false)
    return set(m, { k: 'vars', purpose, src, queue: vars, idx: 0, ed: EMPTY_EDITOR, solveVar: null })
  }
  if (vars.length === 0) return set(m, { k: 'error', e: 'Variable ERROR', back })
  const solveVar: MemVar = vars.includes('x') ? 'x' : vars[0]
  const queue = [...vars.filter((v) => v !== solveVar), solveVar]
  return set(m, { k: 'vars', purpose, src, queue, idx: 0, ed: EMPTY_EDITOR, solveVar })
}

function varsKey(m: Machine, s: Extract<Screen, { k: 'vars' }>, key: KeyId, mod: Mod): Machine {
  const act = editAction(key, mod, keyCtx(m))
  if (!act) return m
  if ('cmd' in act) {
    if (act.cmd === 'AC') return set(m, { k: 'calc', ed: editorAtEnd(s.src), res: null, hist: null })
    if (act.cmd === 'EQ' || (act.cmd === 'DOWN' && s.ed.row.length === 0) || act.cmd === 'CALC') {
      let mm = m
      if (s.ed.row.length) {
        try {
          const v = evalRow(m, s.ed.row)
          if (!isScalar(v)) throw new CalcError('Syntax ERROR')
          mm = storeVar(m, s.queue[s.idx], v)
        } catch (e) {
          return errorAt(m, e, s)
        }
      }
      if (s.idx + 1 < s.queue.length) return set(mm, { ...s, idx: s.idx + 1, ed: EMPTY_EDITOR })
      return s.purpose === 'calc' ? runCalc(mm, editorAtEnd(s.src), false) : doSolve(mm, s.src, s.solveVar!)
    }
    if (act.cmd === 'UP' && s.ed.row.length === 0) return s.idx > 0 ? set(m, { ...s, idx: s.idx - 1 }) : m
    if (act.cmd === 'SOLVE' && s.purpose === 'solve') return varsKey(m, s, 'EQ', 'n')
  }
  const ed = applyEdit(s.ed, act)
  return ed ? set(m, { ...s, ed }) : m
}

function doSolve(m: Machine, src: Row, v: MemVar): Machine {
  const back: Screen = { k: 'calc', ed: editorAtEnd(src), res: null, hist: null }
  let ast: Ast
  try {
    ast = parseRow(splitStatements(src)[0])
  } catch {
    return set(m, { k: 'error', e: 'Syntax ERROR', back })
  }
  const body = ast
  const F = (t: number): number => {
    const ctx = ctxOf(storeVar(m, v, cx(t)))
    if (body.k === 'rel') {
      if (body.op !== 'eq') throw new CalcError('Syntax ERROR')
      const l = evaluate(body.a, ctx)
      const r = evaluate(body.b, ctx)
      if (!isScalar(l) || !isScalar(r)) throw new CalcError('Syntax ERROR')
      return l.re - r.re
    }
    const val = evaluate(body, ctx)
    if (!isScalar(val)) throw new CalcError('Syntax ERROR')
    return val.re
  }
  const safe = (t: number) => {
    try {
      return F(t)
    } catch (e) {
      if (e instanceof CalcError && e.kind === 'Syntax ERROR') throw e
      return NaN
    }
  }
  try {
    const res = numericSolve(safe, m.mem.vars[v].re)
    if (!res.ok) return set(m, { k: 'error', e: 'Can’t Solve', back })
    return set(storeVar(m, v, cx(res.x)), { k: 'solved', src, v, x: res.x, lr: res.lr })
  } catch (e) {
    return errorAt(m, e, back)
  }
}

function solvedKey(m: Machine, s: Extract<Screen, { k: 'solved' }>, key: KeyId): Machine {
  if (key === 'EQ') return startVars(m, s.src, 'solve')
  if (key === 'AC' || key === 'LEFT' || key === 'RIGHT' || key === 'DEL') {
    return set(m, { k: 'calc', ed: key === 'RIGHT' ? editorAtStart(s.src) : editorAtEnd(s.src), res: null, hist: null })
  }
  return m
}

// ── Lỗi, xác nhận ──────────────────────────────────────────────────────────

function errorKey(m: Machine, s: Extract<Screen, { k: 'error' }>, key: KeyId): Machine {
  if (key === 'LEFT' || key === 'RIGHT') return set(m, s.back)
  if (key === 'AC') {
    if (s.back.k === 'calc') return set(m, emptyCalc())
    if (s.back.k === 'form') return set(m, { ...s.back, ed: null })
    if (s.back.k === 'grid') return set(m, { ...s.back, ed: null })
    return set(m, s.back)
  }
  return m
}

function confirmKey(m: Machine, s: Extract<Screen, { k: 'confirm' }>, key: KeyId): Machine {
  if (key === 'AC') return set(m, s.back)
  if (key !== 'EQ') return m
  const i = Number(s.id)
  const done: Screen = { k: 'msg', lines: [['Reset Setup', 'Clear Memory', 'Initialize All'][i], 'Press [AC] Key'], back: modeHome(m, i === 2 ? 'calc' : m.mode) }
  if (i === 0) return set({ ...m, setup: { ...DEFAULT_SETUP } }, done)
  if (i === 1) return set({ ...m, mem: freshMem() }, done)
  const fresh = initMachine()
  return set(fresh, { ...done, back: emptyCalc() })
}

// ── Bảng giá trị (MENU 8) ──────────────────────────────────────────────────

function fnKey(m: Machine, s: Extract<Screen, { k: 'fn' }>, key: KeyId, mod: Mod): Machine {
  const act = editAction(key, mod, 'calc')
  if (!act) return m
  if ('cmd' in act) {
    if (act.cmd === 'AC') return set(m, { ...s, ed: EMPTY_EDITOR })
    if (act.cmd === 'EQ') {
      const data = s.which === 'f' ? { ...m.data, tblF: s.ed.row } : { ...m.data, tblG: s.ed.row }
      const mm = { ...m, data }
      if (s.which === 'f' && m.setup.table === 'fg') return set(mm, { k: 'fn', which: 'g', ed: editorAtEnd(m.data.tblG) })
      if (mm.data.tblF.length === 0) return mm
      return set(mm, { k: 'form', id: 'tblRange', title: 'Table Range', labels: ['Start', 'End', 'Step'], vals: mm.data.tblRange, idx: 0, ed: null, back: { k: 'fn', which: 'f', ed: editorAtEnd(mm.data.tblF) } })
    }
    if (act.cmd === 'UP' && s.which === 'g') return set(m, { k: 'fn', which: 'f', ed: editorAtEnd(m.data.tblF) })
    if (act.cmd === 'DOWN' && s.which === 'f' && m.setup.table === 'fg') return set({ ...m, data: { ...m.data, tblF: s.ed.row } }, { k: 'fn', which: 'g', ed: editorAtEnd(m.data.tblG) })
    if (act.cmd === 'OPTN') return set(m, list('optCalc', 'OPTN', CALC_OPTIONS, s))
  }
  const ed = applyEdit(s.ed, act)
  return ed ? set(m, { ...s, ed }) : m
}

export const TABLE_LIMIT = { f: 45, fg: 30 } as const

function buildTable(m: Machine): Machine {
  const [start, end, step] = m.data.tblRange
  const back: Screen = { k: 'form', id: 'tblRange', title: 'Table Range', labels: ['Start', 'End', 'Step'], vals: m.data.tblRange, idx: 2, ed: null, back: { k: 'fn', which: 'f', ed: editorAtEnd(m.data.tblF) } }
  if (step === 0 || (end - start) / step < 0) return set(m, { k: 'error', e: 'Range ERROR', back })
  const count = Math.floor((end - start) / step + 1e-9) + 1
  const useG = m.setup.table === 'fg' && m.data.tblG.length > 0
  if (count > TABLE_LIMIT[m.setup.table]) return set(m, { k: 'error', e: 'Range ERROR', back })
  let fAst: Ast
  let gAst: Ast | null = null
  try {
    fAst = parseRow(m.data.tblF)
    if (useG) gAst = parseRow(m.data.tblG)
  } catch {
    return set(m, { k: 'error', e: 'Syntax ERROR', back: { k: 'fn', which: 'f', ed: editorAtEnd(m.data.tblF) } })
  }
  const ctx = ctxOf(m)
  const at = (ast: Ast, x: number): number | null => {
    try {
      const v = evaluate(ast, { ...ctx, bound: { x } })
      return isScalar(v) && v.im === 0 ? v.re : null
    } catch {
      return null
    }
  }
  const rows: (number | null)[][] = []
  for (let i = 0; i < count; i++) {
    const x = Number((start + i * step).toPrecision(12))
    rows.push(gAst ? [x, at(fAst, x), at(gAst, x)] : [x, at(fAst, x)])
  }
  return set(m, { k: 'table', cols: gAst ? ['x', 'f(x)', 'g(x)'] : ['x', 'f(x)'], rows, r: 0, c: 1 })
}

function tableKey(m: Machine, s: Extract<Screen, { k: 'table' }>, key: KeyId): Machine {
  const nr = s.rows.length
  const nc = s.cols.length
  switch (key) {
    case 'UP':
      return set(m, { ...s, r: Math.max(0, s.r - 1) })
    case 'DOWN':
      return set(m, { ...s, r: Math.min(nr - 1, s.r + 1) })
    case 'LEFT':
      return set(m, { ...s, c: Math.max(0, s.c - 1) })
    case 'RIGHT':
      return set(m, { ...s, c: Math.min(nc - 1, s.c + 1) })
    case 'AC':
      return set(m, { k: 'fn', which: 'f', ed: editorAtEnd(m.data.tblF) })
  }
  return m
}

// ── Ô nhập dạng danh sách (form) ───────────────────────────────────────────

function formKey(m: Machine, s: Extract<Screen, { k: 'form' }>, key: KeyId, mod: Mod): Machine {
  const act = editAction(key, mod, 'number')
  if (!act) return m
  const commit = (): { m: Machine; s: Extract<Screen, { k: 'form' }> } | Machine => {
    if (!s.ed || s.ed.row.length === 0) return { m, s: { ...s, ed: null } }
    try {
      const v = evalReal(m, s.ed.row)
      const vals = s.vals.slice()
      vals[s.idx] = v
      const ns = { ...s, vals, ed: null }
      return { m: saveForm(m, ns), s: ns }
    } catch (e) {
      return errorAt(m, e, s)
    }
  }
  if ('cmd' in act) {
    switch (act.cmd) {
      case 'AC':
        return s.ed ? set(m, { ...s, ed: null }) : set(m, s.back)
      case 'EQ': {
        // Máy: "=" sau khi gõ thì lưu và xuống dòng; "=" khi không gõ gì thì tính.
        // Bảng giá trị thì tính luôn sau Step.
        if (!s.ed) return formDone(m, s)
        const c = commit()
        if (!('s' in c)) return c
        if (c.s.idx + 1 < c.s.labels.length) return set(c.m, { ...c.s, idx: c.s.idx + 1 })
        return s.id === 'tblRange' ? formDone(c.m, c.s) : set(c.m, c.s)
      }
      case 'UP':
      case 'DOWN': {
        if (s.ed && moveVertical(s.ed, act.cmd === 'UP' ? 'up' : 'down')) break
        const c = commit()
        if (!('s' in c)) return c
        const idx = Math.min(c.s.labels.length - 1, Math.max(0, c.s.idx + (act.cmd === 'UP' ? -1 : 1)))
        return set(c.m, { ...c.s, idx })
      }
      case 'LEFT':
      case 'RIGHT':
      case 'DEL':
        if (!s.ed) return m
        break
      case 'OPTN':
      case 'CALC':
      case 'SOLVE':
      case 'STO':
      case 'RCL':
        return m
    }
  }
  const ed = applyEdit(s.ed ?? EMPTY_EDITOR, act)
  return ed ? set(m, { ...s, ed }) : m
}

function saveForm(m: Machine, s: Extract<Screen, { k: 'form' }>): Machine {
  switch (s.id) {
    case 'tblRange':
      return { ...m, data: { ...m.data, tblRange: s.vals } }
    case 'ratio':
      return { ...m, data: { ...m.data, ratio: { ...m.data.ratio, vals: s.vals } } }
    case 'dist':
    case 'distL': {
      const vals = { ...m.data.dist.vals }
      s.labels.forEach((l, i) => (vals[l] = s.vals[i]))
      return { ...m, data: { ...m.data, dist: { ...m.data.dist, vals } } }
    }
  }
  return m
}

function formDone(m: Machine, s: Extract<Screen, { k: 'form' }>): Machine {
  switch (s.id) {
    case 'tblRange':
      return buildTable(m)
    case 'ratio': {
      const [a, b, c] = s.vals
      const t = m.data.ratio.type
      const den = t === 0 ? b : a
      if (den === 0) return set(m, { k: 'error', e: 'Math ERROR', back: s })
      const x = t === 0 ? (a * c) / b : (b * c) / a
      return set(m, resultsScreen(m, s.title, [{ label: 'X=', x }], s))
    }
    case 'dist':
      return distCompute(m, s)
    case 'distL':
      return distListCompute(m, s)
  }
  return m
}

function resultsScreen(m: Machine, title: string, items: { head?: string; label: string; x: number }[], back: Screen, per = 1): Screen {
  return {
    k: 'results',
    title,
    items: items.map((it) => ({ head: it.head, label: it.label, value: realRow(it.x, m.setup), alt: decimalRow(it.x, m.setup.fmt) })),
    idx: 0,
    per,
    dec: false,
    back,
  }
}

// ── Phân phối (MENU 7) ─────────────────────────────────────────────────────

function distForm(m: Machine, isList: boolean, back: Screen): Screen {
  const kind = m.data.dist.kind
  const labels = DIST_LABELS[kind].filter((l) => !(isList && l === 'x'))
  return {
    k: 'form',
    id: isList ? 'distL' : 'dist',
    title: DIST_KINDS[kind],
    labels,
    vals: labels.map((l) => m.data.dist.vals[l] ?? 0),
    idx: 0,
    ed: null,
    back,
  }
}

function distValue(kind: number, p: Record<string, number>): number {
  switch (kind) {
    case 0:
      return normalPD(p.x, p['σ'], p['μ'])
    case 1:
      return normalCD(p.Lower, p.Upper, p['σ'], p['μ'])
    case 2:
      return inverseNormal(p.Area, p['σ'], p['μ'])
    case 3:
      return binomialPD(p.x, p.N, p.p)
    case 4:
      return binomialCD(p.x, p.N, p.p)
    case 5:
      return poissonPD(p.x, p['λ'])
    default:
      return poissonCD(p.x, p['λ'])
  }
}

const DIST_RESULT = ['p=', 'P=', 'xInv=', 'P=', 'P=', 'P=', 'P=']

function distCompute(m: Machine, s: Extract<Screen, { k: 'form' }>): Machine {
  const kind = m.data.dist.kind
  const p: Record<string, number> = { ...m.data.dist.vals }
  s.labels.forEach((l, i) => (p[l] = s.vals[i]))
  try {
    const v = distValue(kind, p)
    if (!Number.isFinite(v)) throw new RangeError()
    return set({ ...m, mem: { ...m.mem, preAns: m.mem.ans, ans: cx(v) } }, {
      k: 'results',
      title: DIST_KINDS[kind],
      items: [{ label: DIST_RESULT[kind], value: decimalRow(v, m.setup.fmt) }],
      idx: 0,
      per: 1,
      dec: false,
      back: s,
    })
  } catch {
    return set(m, { k: 'error', e: 'Math ERROR', back: s })
  }
}

function distListCompute(m: Machine, s: Extract<Screen, { k: 'form' }>): Machine {
  const kind = m.data.dist.kind
  const p: Record<string, number> = { ...m.data.dist.vals }
  s.labels.forEach((l, i) => (p[l] = s.vals[i]))
  const xs = m.data.dist.xs.map((r) => r[0])
  const cells = xs.map((x) => {
    try {
      return [x, distValue(kind, { ...p, x })]
    } catch {
      return [x, NaN]
    }
  })
  return set(m, { k: 'grid', id: 'distOut', arg: '', title: DIST_KINDS[kind], cols: ['x', 'P'], cells, r: 0, c: 1, ed: null, readonly: true, back: s })
}

// ── Bảng ô (ma trận, hệ số, số liệu thống kê) ──────────────────────────────

function eqnGrid(m: Machine, back: Screen): Screen {
  const { kind, n, cells } = m.data.eqn
  const letters = 'abcde'.slice(0, n + 1).split('')
  return {
    k: 'grid',
    id: 'eqn',
    arg: kind,
    title: kind === 'simul' ? `${n} unknowns` : ['ax²+bx+c=0', 'ax³+bx²+cx+d=0', 'ax⁴+bx³+cx²+dx+e=0'][n - 2],
    cols: letters,
    cells,
    r: 0,
    c: 0,
    ed: null,
    readonly: false,
    back,
  }
}

function statCols(m: Machine): string[] {
  const two = m.data.stat.type !== '1var'
  return [...(two ? ['x', 'y'] : ['x']), ...(m.setup.freq ? ['Freq'] : [])]
}

function statGrid(m: Machine): Screen {
  const cols = statCols(m)
  const cells = m.data.stat.rows.map((r) => cols.map((c) => (c === 'x' ? r[0] : c === 'y' ? r[1] ?? 0 : r[2] ?? 1)))
  return { k: 'grid', id: 'stat', arg: m.data.stat.type, title: STAT_TYPES.find((t) => t.id === m.data.stat.type)!.label, cols, cells, r: 0, c: 0, ed: null, readonly: false, back: emptyCalc() }
}

/** Lưu bảng đang sửa về nơi nó thuộc (bộ nhớ ma trận, hệ số, số liệu). */
function saveGrid(m: Machine, s: Extract<Screen, { k: 'grid' }>): Machine {
  switch (s.id) {
    case 'mat':
      return { ...m, mem: { ...m.mem, mats: { ...m.mem.mats, [s.arg]: s.cells } } }
    case 'vct':
      return { ...m, mem: { ...m.mem, vcts: { ...m.mem.vcts, [s.arg]: s.cells[0] } } }
    case 'eqn':
      return { ...m, data: { ...m.data, eqn: { ...m.data.eqn, cells: s.cells } } }
    case 'ineq':
      return { ...m, data: { ...m.data, ineq: { ...m.data.ineq, cells: s.cells } } }
    case 'distList':
      return { ...m, data: { ...m.data, dist: { ...m.data.dist, xs: s.cells } } }
    case 'stat': {
      const cols = s.cols
      const rows = s.cells.map((r) => {
        const get = (name: string, dflt: number) => {
          const j = cols.indexOf(name)
          return j >= 0 ? r[j] : dflt
        }
        return [get('x', 0), get('y', 0), get('Freq', 1)]
      })
      return { ...m, data: { ...m.data, stat: { ...m.data.stat, rows } } }
    }
  }
  return m
}

/** Bảng thêm dòng khi nhập xuống cuối (số liệu thống kê, danh sách x). */
const GROWS = new Set(['stat', 'distList'])

function gridKey(m: Machine, s: Extract<Screen, { k: 'grid' }>, key: KeyId, mod: Mod): Machine {
  const nr = s.cells.length
  const nc = s.cols.length
  const grows = GROWS.has(s.id)
  const act = editAction(key, mod, 'number')
  if (!act) return m

  if (s.readonly) {
    if (!('cmd' in act)) return m
    switch (act.cmd) {
      case 'UP':
        return set(m, { ...s, r: Math.max(0, s.r - 1) })
      case 'DOWN':
        return set(m, { ...s, r: Math.min(nr - 1, s.r + 1) })
      case 'LEFT':
        return set(m, { ...s, c: Math.max(0, s.c - 1) })
      case 'RIGHT':
        return set(m, { ...s, c: Math.min(nc - 1, s.c + 1) })
      case 'AC':
      case 'EQ':
        return set(m, s.back)
      case 'OPTN':
        return m.mode === 'matrix' || m.mode === 'vector' ? set(m, optnList(m, emptyCalc())!) : m
    }
    return m
  }

  const commitCell = (): Extract<Screen, { k: 'grid' }> | Machine => {
    if (!s.ed || s.ed.row.length === 0) return { ...s, ed: null }
    try {
      const v = evalReal(m, s.ed.row)
      const cells = s.cells.map((r) => r.slice())
      if (s.r >= cells.length) {
        const blank = s.cols.map((c) => (c === 'Freq' ? 1 : 0))
        cells.push(blank)
      }
      cells[s.r][s.c] = v
      return { ...s, cells, ed: null }
    } catch (e) {
      return errorAt(m, e, s)
    }
  }
  const isScreen = (x: unknown): x is Extract<Screen, { k: 'grid' }> => !!x && (x as Screen).k === 'grid'

  if ('cmd' in act) {
    switch (act.cmd) {
      case 'EQ': {
        if (!s.ed) return gridEq(m, s)
        const c = commitCell()
        if (!isScreen(c)) return c
        // Số liệu: xuống dòng; hệ số / ma trận: sang phải rồi xuống.
        let { r, c: col } = c
        if (grows) r = Math.min(c.cells.length, r + 1)
        else if (col + 1 < nc) col += 1
        else if (r + 1 < c.cells.length) {
          r += 1
          col = 0
        }
        const next = { ...c, r, c: col }
        return set(saveGrid(m, next), next)
      }
      case 'AC':
        if (s.ed) return set(m, { ...s, ed: null })
        return gridAC(m, s)
      case 'DEL':
        if (s.ed) break
        if (grows && s.r < nr) {
          const cells = s.cells.filter((_, i) => i !== s.r)
          const next = { ...s, cells, r: Math.min(s.r, cells.length) }
          return set(saveGrid(m, next), next)
        }
        return m
      case 'UP':
      case 'DOWN':
      case 'LEFT':
      case 'RIGHT': {
        if (s.ed && (act.cmd === 'LEFT' || act.cmd === 'RIGHT')) break
        let base: Extract<Screen, { k: 'grid' }> = s
        if (s.ed) {
          const c = commitCell()
          if (!isScreen(c)) return c
          base = c
          m = saveGrid(m, base)
        }
        const r = act.cmd === 'UP' ? Math.max(0, base.r - 1) : act.cmd === 'DOWN' ? Math.min(grows ? base.cells.length : base.cells.length - 1, base.r + 1) : base.r
        const col = act.cmd === 'LEFT' ? Math.max(0, base.c - 1) : act.cmd === 'RIGHT' ? Math.min(nc - 1, base.c + 1) : base.c
        return set(m, { ...base, r, c: col })
      }
      case 'OPTN':
        if (s.id === 'stat' && !s.ed) return set(m, list('optStatEd', 'OPTN', statOptions(m, true), s))
        return m
      case 'CALC':
      case 'SOLVE':
      case 'STO':
      case 'RCL':
        return m
    }
  }
  const ed = applyEdit(s.ed ?? EMPTY_EDITOR, act)
  return ed ? set(m, { ...s, ed }) : m
}

function gridAC(m: Machine, s: Extract<Screen, { k: 'grid' }>): Machine {
  switch (s.id) {
    case 'stat':
      return set(saveGrid(m, s), s)
    case 'mat':
    case 'vct':
      return set(saveGrid(m, s), emptyCalc())
    case 'distList':
      return set(saveGrid(m, s), s.back)
  }
  return m
}

function gridEq(m: Machine, s: Extract<Screen, { k: 'grid' }>): Machine {
  const mm = saveGrid(m, s)
  switch (s.id) {
    case 'eqn':
      return solveEqn(mm, s)
    case 'ineq':
      return solveIneq(mm, s)
    case 'distList':
      if (!s.cells.length) return mm
      return set(mm, distForm(mm, true, s))
  }
  return mm
}

// ── Phương trình, bất phương trình ─────────────────────────────────────────

function rootRows(m: Machine, r: Root): { value: DRow; alt: DRow } {
  const part = (x: number, ex: Root['reExact'], dec: boolean): DRow =>
    dec || !ex || m.setup.output === 'decimal' ? decimalRow(x, m.setup.fmt) : exactRow(ex, m.setup.frac === 'abc')
  const build = (dec: boolean): DRow => {
    if (r.im === 0) return part(r.re, r.reExact, dec)
    const im = Math.abs(r.im)
    const imRow: DRow = im === 1 ? [{ t: 'tok', id: 'i' }] : [...part(im, r.imExact, dec), { t: 'tok', id: 'i' }]
    if (Math.abs(r.re) < 1e-15) return [...(r.im < 0 ? [{ t: 'tok', id: 'neg' } as const] : []), ...imRow]
    return [...part(r.re, r.reExact, dec), { t: 'tok', id: r.im < 0 ? '-' : '+' }, ...imRow]
  }
  return { value: build(false), alt: build(true) }
}

const SUB = ['₁', '₂', '₃', '₄']

function solveEqn(m: Machine, s: Extract<Screen, { k: 'grid' }>): Machine {
  const { kind, n, cells } = m.data.eqn
  if (kind === 'simul') {
    const res = solveLinear(cells)
    if (!res.ok) return set(m, { k: 'error', e: 'Math ERROR', back: s })
    if (res.result.kind === 'none') return set(m, { k: 'msg', lines: ['No Solution'], back: s })
    if (res.result.kind === 'infinite') return set(m, { k: 'msg', lines: ['Infinite Solution'], back: s })
    const names = n === 4 ? ['x', 'y', 'z', 't'] : ['x', 'y', 'z']
    const items: ResItem[] = res.result.values.map((r, i) => ({ label: `${names[i]}=`, ...rootRows(m, r) }))
    return set(m, { k: 'results', title: s.title, items, idx: 0, per: 1, dec: false, back: s })
  }
  const coefs = cells[0]
  if (coefs[0] === 0) return set(m, { k: 'error', e: 'Math ERROR', back: s })
  const res = solvePolynomial(coefs)
  if (!res.ok) return set(m, { k: 'error', e: 'Math ERROR', back: s })
  let roots = res.result.roots
  if (!m.setup.eqComplex) roots = roots.filter((r) => r.im === 0)
  const items: ResItem[] = roots.map((r, i) => ({ label: `x${SUB[i] ?? ''}=`, ...rootRows(m, r) }))
  if (items.length === 0) items.push({ label: '', value: [txt('No Real Roots')] })
  const v = res.result.vertex
  if (v) {
    const head = v.kind === 'min' ? 'Min of y=ax²+bx+c' : 'Max of y=ax²+bx+c'
    items.push({ head, label: 'x=', ...rootRows(m, v.x) }, { head, label: 'y=', ...rootRows(m, v.y) })
  }
  return set(m, { k: 'results', title: s.title, items, idx: 0, per: 1, dec: false, back: s })
}

function exactOrDec(m: Machine, x: number): DRow {
  const e = exactOf(x, m.setup)
  return e ? exactRow(e, false) : decimalRow(x, m.setup.fmt)
}

function solveIneq(m: Machine, s: Extract<Screen, { k: 'grid' }>): Machine {
  const coefs = m.data.ineq.cells[0]
  const type = m.data.ineq.type // 0 >, 1 <, 2 ≥, 3 ≤
  if (coefs[0] === 0) return set(m, { k: 'error', e: 'Math ERROR', back: s })
  const res = solvePolynomial(coefs)
  if (!res.ok) return set(m, { k: 'error', e: 'Math ERROR', back: s })
  const rs: number[] = []
  for (const r of res.result.roots) {
    if (r.im !== 0) continue
    if (!rs.some((x) => Math.abs(x - r.re) < 1e-9 * Math.max(1, Math.abs(x)))) rs.push(r.re)
  }
  rs.sort((a, b) => a - b)
  const f = (x: number) => coefs.reduce((acc, c) => acc * x + c, 0)
  const strict = type < 2
  const wantPos = type === 0 || type === 2
  const ok = (x: number) => (wantPos ? f(x) > 0 : f(x) < 0)
  // Khoảng giữa các nghiệm: (−∞, r₀), (r₀, r₁), …, (rₖ, +∞).
  const probes = rs.length === 0 ? [0] : [rs[0] - 1, ...rs.slice(1).map((r, i) => (rs[i] + r) / 2), rs[rs.length - 1] + 1]
  const good = probes.map(ok)
  type Seg = { lo: number | null; hi: number | null; loIn: boolean; hiIn: boolean }
  const segs: Seg[] = []
  good.forEach((g, i) => {
    if (!g) return
    const lo = i === 0 ? null : rs[i - 1]
    const hi = i === rs.length ? null : rs[i]
    const last = segs[segs.length - 1]
    if (last && !strict && last.hi !== null && lo !== null && last.hi === lo) {
      last.hi = hi
      last.hiIn = !strict
      return
    }
    segs.push({ lo, hi, loIn: !strict && lo !== null, hiIn: !strict && hi !== null })
  })
  if (!strict) {
    for (const r of rs) {
      const inside = segs.some((g) => (g.lo === null || g.lo <= r) && (g.hi === null || r <= g.hi))
      if (!inside) segs.push({ lo: r, hi: r, loIn: true, hiIn: true })
    }
    segs.sort((a, b) => (a.lo ?? -Infinity) - (b.lo ?? -Infinity))
  }
  const back = s
  if (segs.length === 0) return set(m, { k: 'results', title: s.title, items: [{ label: '', value: [txt('No Solution')] }], idx: 0, per: 4, dec: false, back })
  if (segs.length === 1 && segs[0].lo === null && segs[0].hi === null) {
    return set(m, { k: 'results', title: s.title, items: [{ label: '', value: [txt('All Real Numbers')] }], idx: 0, per: 4, dec: false, back })
  }
  const lt = (incl: boolean) => txt(incl ? '≤' : '<')
  const items: ResItem[] = segs.map((g) => {
    let row: DRow
    if (g.lo !== null && g.hi !== null && g.lo === g.hi) row = [txt('x='), ...exactOrDec(m, g.lo)]
    else if (g.lo === null) row = [txt('x'), lt(g.hiIn), ...exactOrDec(m, g.hi!)]
    else if (g.hi === null) row = [...exactOrDec(m, g.lo), lt(g.loIn), txt('x')]
    else row = [...exactOrDec(m, g.lo), lt(g.loIn), txt('x'), lt(g.hiIn), ...exactOrDec(m, g.hi)]
    return { label: '', value: row }
  })
  return set(m, { k: 'results', title: s.title, items, idx: 0, per: 4, dec: false, back })
}

// ── Thống kê: OPTN ─────────────────────────────────────────────────────────

/** Đúng thứ tự máy: trong bảng số liệu và ở màn hình tính thống kê. */
function statOptions(m: Machine, editor: boolean): string[] {
  const one = m.data.stat.type === '1var'
  const calcs = one ? ['1-Variable Calc'] : ['2-Variable Calc', 'Regression Calc']
  if (editor) return ['Select Type', 'Editor', ...calcs, 'Statistics Calc', PAGE_BREAK, ...CALC_OPTIONS]
  return ['Select Type', ...calcs, 'Data', PAGE_BREAK, 'Summation', 'Variable', 'Min/Max', ...(one ? [] : ['Regression']), PAGE_BREAK, ...CALC_OPTIONS]
}

const STAT_TOKENS: Record<string, (t: StatType) => TokId[]> = {
  statSum: (t) => (t === '1var' ? ['sSx', 'sSx2'] : ['sSx', 'sSx2', 'sSy', 'sSy2', 'sSxy', 'sSx3', 'sSx2y', 'sSx4']),
  statVar: (t) => (t === '1var' ? ['sXbar', 'sVarX', 'sSigX', 'sVarSX', 'sSX', 'sN'] : ['sXbar', 'sVarX', 'sSigX', 'sVarSX', 'sSX', 'sN', 'sYbar', 'sVarY', 'sSigY', 'sVarSY', 'sSY']),
  statMinMax: (t) => (t === '1var' ? ['sMinX', 'sMaxX', 'sQ1', 'sMed', 'sQ3'] : ['sMinX', 'sMaxX', 'sMinY', 'sMaxY']),
  statReg: (t) => (t === 'quad' ? ['sA', 'sB', 'sC', 'xhat1', 'xhat2', 'yhat'] : ['sA', 'sB', 'sR', 'xhat', 'yhat']),
}

const ONE_VAR_CALC: TokId[] = ['sXbar', 'sSx', 'sSx2', 'sVarX', 'sSigX', 'sVarSX', 'sSX', 'sN', 'sMinX', 'sQ1', 'sMed', 'sQ3', 'sMaxX']
const TWO_VAR_CALC: TokId[] = ['sXbar', 'sSx', 'sSx2', 'sVarX', 'sSigX', 'sVarSX', 'sSX', 'sN', 'sYbar', 'sSy', 'sSy2', 'sVarY', 'sSigY', 'sVarSY', 'sSY', 'sSxy', 'sSx3', 'sSx2y', 'sSx4', 'sMinX', 'sMaxX', 'sMinY', 'sMaxY']

function saveGridIf(m: Machine, s: Screen): Machine {
  return s.k === 'grid' ? saveGrid(m, s) : m
}

function pickStatOption(m: Machine, s: Extract<Screen, { k: 'list' }>, i: number): Machine {
  const name = s.items[i]
  const back = s.back
  const ci = CALC_OPTIONS.indexOf(name)
  if (ci >= 0) return set(m, calcOptionSub(ci, back.k === 'calc' ? back : emptyCalc()))
  switch (name) {
    case 'Select Type':
      return set(m, list('statType', 'Statistics', STAT_TYPES.map((t) => t.label), back))
    case 'Data':
    case 'Editor':
      return set(m, statGrid(m))
    case 'Statistics Calc':
      return set(saveGridIf(m, back), emptyCalc())
    case '1-Variable Calc':
    case '2-Variable Calc':
    case 'Regression Calc': {
      if (!m.data.stat.rows.length) return set(m, { k: 'error', e: 'Math ERROR', back })
      const sv = statVars(m.data.stat.type, statRows(m))
      const toks = name === 'Regression Calc' ? (m.data.stat.type === 'quad' ? (['sA', 'sB', 'sC'] as TokId[]) : (['sA', 'sB', 'sR'] as TokId[])) : name === '1-Variable Calc' ? ONE_VAR_CALC : TWO_VAR_CALC
      const items: ResItem[] = toks.map((t) => {
        const v = sv[t]
        const ok = v !== undefined && Number.isFinite(v)
        // Máy hiện kết quả thống kê bằng số thập phân (x̄ = 1.5, không phải 3/2).
        return { label: `${TOKENS[t].show}=`, value: ok ? decimalRow(v!, m.setup.fmt) : [txt('ERROR')] }
      })
      const title = name === 'Regression Calc' ? STAT_TYPES.find((t) => t.id === m.data.stat.type)!.label : name
      return set(saveGridIf(m, back), { k: 'results', title, items, idx: 0, per: 6, dec: false, back: back.k === 'grid' ? back : emptyCalc() })
    }
    case 'Summation':
      return set(m, list('statSum', 'Summation', STAT_TOKENS.statSum(m.data.stat.type).map((t) => TOKENS[t].show), back.k === 'calc' ? back : emptyCalc()))
    case 'Variable':
      return set(m, list('statVar', 'Variable', STAT_TOKENS.statVar(m.data.stat.type).map((t) => TOKENS[t].show), back.k === 'calc' ? back : emptyCalc()))
    case 'Min/Max':
      return set(m, list('statMinMax', 'Min/Max', STAT_TOKENS.statMinMax(m.data.stat.type).map((t) => TOKENS[t].show), back.k === 'calc' ? back : emptyCalc()))
    case 'Regression':
      return set(m, list('statReg', 'Regression', STAT_TOKENS.statReg(m.data.stat.type).map((t) => TOKENS[t].show), back.k === 'calc' ? back : emptyCalc()))
  }
  return m
}

// ── Màn hình kết quả nhiều mục ─────────────────────────────────────────────

function resultsKey(m: Machine, s: Extract<Screen, { k: 'results' }>, key: KeyId, mod: Mod): Machine {
  const n = s.items.length
  if (key === 'SD' && mod === 'n') return set(m, { ...s, dec: !s.dec })
  switch (key) {
    case 'DOWN':
      return s.idx + s.per < n ? set(m, { ...s, idx: s.idx + s.per }) : m
    case 'UP':
      return s.idx > 0 ? set(m, { ...s, idx: Math.max(0, s.idx - s.per) }) : m
    case 'EQ':
      if (s.per === 1 && s.idx + 1 < n) return set(m, { ...s, idx: s.idx + 1 })
      return set(m, s.back)
    case 'AC':
      return set(m, s.back)
  }
  return m
}
