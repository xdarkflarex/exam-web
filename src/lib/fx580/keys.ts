/**
 * Phím vật lý của máy và việc mỗi phím làm khi soạn biểu thức, theo ba lớp:
 * thường (n), SHIFT (s, chữ vàng), ALPHA (a, chữ đỏ). Nhãn đã chép từ mặt máy
 * fx-580VN X.
 */

import type { TemplateKind, Row } from './input.ts'
import type { TokId } from './tokens.ts'

export const KEY_IDS = [
  'SHIFT', 'ALPHA', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'MENU', 'ON',
  'OPTN', 'CALC', 'INTEG', 'X',
  'FRAC', 'SQRT', 'SQ', 'POW', 'LOG', 'LN',
  'NEG', 'DMS', 'INV', 'SIN', 'COS', 'TAN',
  'STO', 'ENG', 'LPAR', 'RPAR', 'SD', 'MPLUS',
  '7', '8', '9', 'DEL', 'AC',
  '4', '5', '6', 'MUL', 'DIV',
  '1', '2', '3', 'ADD', 'SUB',
  '0', 'DOT', 'EXP', 'ANS', 'EQ',
] as const

export type KeyId = (typeof KEY_IDS)[number]
export type Mod = 'n' | 's' | 'a'

export type Cmd =
  | 'EQ' | 'APPROX' | 'CALC' | 'SOLVE' | 'OPTN' | 'STO' | 'RCL' | 'MPLUS' | 'MMINUS'
  | 'SD' | 'MIXED' | 'ENG' | 'ENGL' | 'FACT' | 'DMS' | 'DEL' | 'INS' | 'UNDO' | 'AC'
  | 'CONST' | 'CONV' | 'RESET' | 'LEFT' | 'RIGHT' | 'UP' | 'DOWN'
  | 'BASE10' | 'BASE16' | 'BASE2' | 'BASE8'

export type EditAct =
  | { ins: TokId[] }
  | { tpl: TemplateKind; enter?: number; absorb?: boolean; filled?: Row[]; before?: TokId[] }
  | { cmd: Cmd }

const ins = (...ids: TokId[]): EditAct => ({ ins: ids })
const cmd = (c: Cmd): EditAct => ({ cmd: c })

const NORMAL: Partial<Record<KeyId, EditAct>> = {
  '0': ins('0'), '1': ins('1'), '2': ins('2'), '3': ins('3'), '4': ins('4'),
  '5': ins('5'), '6': ins('6'), '7': ins('7'), '8': ins('8'), '9': ins('9'),
  DOT: ins('.'), ADD: ins('+'), SUB: ins('-'), MUL: ins('*'), DIV: ins('/'),
  NEG: ins('neg'), LPAR: ins('('), RPAR: ins(')'),
  FRAC: { tpl: 'frac', absorb: true },
  SQRT: { tpl: 'sqrt' },
  SQ: ins('sq'),
  POW: { tpl: 'pow' },
  LOG: { tpl: 'logab' },
  LN: ins('ln'),
  DMS: cmd('DMS'),
  INV: ins('inv'),
  SIN: ins('sin'), COS: ins('cos'), TAN: ins('tan'),
  STO: cmd('STO'), ENG: cmd('ENG'), SD: cmd('SD'), MPLUS: cmd('MPLUS'),
  X: ins('x'),
  INTEG: { tpl: 'int' },
  CALC: cmd('CALC'), OPTN: cmd('OPTN'),
  EXP: { tpl: 'exp10' },
  ANS: ins('Ans'),
  EQ: cmd('EQ'), DEL: cmd('DEL'), AC: cmd('AC'),
  LEFT: cmd('LEFT'), RIGHT: cmd('RIGHT'), UP: cmd('UP'), DOWN: cmd('DOWN'),
}

const SHIFTED: Partial<Record<KeyId, EditAct>> = {
  CALC: cmd('SOLVE'),
  INTEG: { tpl: 'deriv' },
  X: { tpl: 'sum' },
  FRAC: { tpl: 'mixed' },
  SQRT: { tpl: 'root', filled: [[{ t: 'tok', id: '3' }]], enter: 1 },
  SQ: ins('cube'),
  POW: { tpl: 'root' },
  LOG: { tpl: 'pow', before: ['1', '0'] },
  LN: { tpl: 'pow', before: ['e'] },
  NEG: ins('log'),
  DMS: cmd('FACT'),
  INV: ins('fact'),
  SIN: ins('asin'), COS: ins('acos'), TAN: ins('atan'),
  STO: cmd('RCL'),
  ENG: cmd('ENGL'),
  LPAR: { tpl: 'abs' },
  RPAR: ins(','),
  SD: cmd('MIXED'),
  MPLUS: cmd('MMINUS'),
  '7': cmd('CONST'), '8': cmd('CONV'), '9': cmd('RESET'),
  DEL: cmd('INS'),
  MUL: ins('nPr'), DIV: ins('nCr'),
  ADD: ins('Pol'), SUB: ins('Rec'),
  '0': ins('Rnd'), DOT: ins('Ran'),
  EXP: ins('pi'),
  ANS: ins('pct'),
  EQ: cmd('APPROX'),
  LEFT: cmd('LEFT'), RIGHT: cmd('RIGHT'), UP: cmd('UP'), DOWN: cmd('DOWN'),
}

const ALPHA: Partial<Record<KeyId, EditAct>> = {
  CALC: ins('eq'),
  INTEG: ins('colon'),
  X: { tpl: 'prod' },
  FRAC: ins('divR'),
  SQRT: { tpl: 'recur' },
  NEG: ins('A'), DMS: ins('B'), INV: ins('C'), SIN: ins('D'), COS: ins('E'), TAN: ins('F'),
  LPAR: ins('x'), RPAR: ins('y'), SD: ins('z'), MPLUS: ins('M'),
  DEL: cmd('UNDO'),
  MUL: ins('GCD'), DIV: ins('LCM'),
  ADD: ins('Int'), SUB: ins('Intg'),
  DOT: ins('RanInt'),
  EXP: ins('e'),
  ANS: ins('PreAns'),
  LEFT: cmd('LEFT'), RIGHT: cmd('RIGHT'), UP: cmd('UP'), DOWN: cmd('DOWN'),
}

/** Base-N: x² x■ log ln đổi cơ số; (−) … tan là chữ số A–F. */
const BASE_N: Partial<Record<KeyId, EditAct>> = {
  SQ: cmd('BASE10'), POW: cmd('BASE16'), LOG: cmd('BASE2'), LN: cmd('BASE8'),
  NEG: ins('hA'), DMS: ins('hB'), INV: ins('hC'), SIN: ins('hD'), COS: ins('hE'), TAN: ins('hF'),
}
const BASE_N_OFF = new Set<KeyId>(['FRAC', 'SQRT', 'INTEG', 'X', 'EXP', 'ENG', 'SD', 'DOT'])

export type KeyContext = 'calc' | 'cmplx' | 'base' | 'number'

/**
 * Việc một phím làm khi con trỏ đang ở dòng nhập. `number` là ô nhập số
 * (hệ số phương trình, ô bảng thống kê…): vẫn gõ được biểu thức như √2, 1/3.
 */
export function editAction(key: KeyId, mod: Mod, ctx: KeyContext): EditAct | null {
  if (ctx === 'base' && mod === 'n') {
    if (BASE_N[key]) return BASE_N[key]!
    if (BASE_N_OFF.has(key)) return null
  }
  if (ctx === 'cmplx' && key === 'ENG') return mod === 's' ? ins('angle') : mod === 'n' ? ins('i') : null
  const table = mod === 's' ? SHIFTED : mod === 'a' ? ALPHA : NORMAL
  return table[key] ?? null
}

/** Sau STO / trong RECALL: phím nào là biến nào (không cần ALPHA). */
export const VAR_KEYS: Partial<Record<KeyId, TokId>> = {
  NEG: 'A', DMS: 'B', INV: 'C', SIN: 'D', COS: 'E', TAN: 'F', LPAR: 'x', RPAR: 'y', SD: 'z', MPLUS: 'M',
}

/** Phím chọn mục trong danh sách: 1–9, rồi (−) °'" x⁻¹ là A B C (như màn MENU). */
export function listIndexOfKey(key: KeyId): number | null {
  if (/^[1-9]$/.test(key)) return Number(key) - 1
  if (key === 'NEG') return 9
  if (key === 'DMS') return 10
  if (key === 'INV') return 11
  return null
}

/** Nhãn của phím trên mặt máy: chính, SHIFT (vàng), ALPHA (đỏ), Base-N/phức (xanh). */
export interface KeyFace {
  id: KeyId
  main: string
  shift?: string
  alpha?: string
  extra?: string
}
