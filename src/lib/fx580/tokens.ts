/**
 * Các "ký hiệu" (token) gõ được vào dòng nhập của máy tính ảo fx-580VN X.
 *
 * Mỗi lần bấm phím chèn MỘT token (hoặc một khuôn — xem `input.ts`). Như máy
 * thật, `sin(` là một token: DEL xoá cả cụm, không xoá từng chữ.
 *
 * `role` quyết định cách phân tích ở `parse.ts`:
 *   digit   — chữ số, dấu chấm thập phân (ghép thành số)
 *   atom    — biến, hằng (π, e, i, Ans), tên ma trận/vectơ…
 *   fn      — hàm mở ngoặc: `sin(` … `)`, nhận đối số ngăn bởi `,`
 *   postfix — đứng sau: ², ³, ⁻¹, !, %, °'"
 *   prefix  — đứng trước: (−), Not, Neg, tiền tố cơ số d h b o
 *   infix   — hai ngôi, kèm độ ưu tiên
 *   paren   — `(`, `)`, `,`
 *   rel     — quan hệ (=, ≠, >, <, ≥, ≤) cho Verify / phương trình SOLVE
 *   sep     — `:` nối nhiều lệnh
 */

export type Role = 'digit' | 'atom' | 'fn' | 'postfix' | 'prefix' | 'infix' | 'paren' | 'rel' | 'sep'

export interface TokenDef {
  /** Chữ hiện trên màn hình. */
  show: string
  role: Role
  /** Độ ưu tiên với `infix` (lớn hơn = làm trước). */
  prec?: number
}

/**
 * Độ ưu tiên hai ngôi theo bảng "Calculation Priority Sequence" của ClassWiz:
 * nPr nCr ∠ (8) › · tích vô hướng (9) › × ÷ ÷R (10) › + − (11) › and (12) › or xor xnor (13).
 * Nhân ẩn (7) và luỹ thừa (3) xử lý riêng trong `parse.ts`.
 */
export const PREC = {
  orx: 1,
  and: 2,
  add: 3,
  mul: 4,
  dot: 5,
  perm: 6,
} as const

const t = (show: string, role: Role, prec?: number): TokenDef => ({ show, role, prec })

export const TOKENS = {
  // Chữ số và dấu chấm. Chữ số hệ 16 A–F chỉ có nghĩa là chữ số ở chế độ Base-N.
  '0': t('0', 'digit'),
  '1': t('1', 'digit'),
  '2': t('2', 'digit'),
  '3': t('3', 'digit'),
  '4': t('4', 'digit'),
  '5': t('5', 'digit'),
  '6': t('6', 'digit'),
  '7': t('7', 'digit'),
  '8': t('8', 'digit'),
  '9': t('9', 'digit'),
  '.': t('.', 'digit'),
  // Chữ số hệ 16 — chỉ gõ được ở Base-N (phím (−) … tan không cần ALPHA).
  hA: t('A', 'digit'),
  hB: t('B', 'digit'),
  hC: t('C', 'digit'),
  hD: t('D', 'digit'),
  hE: t('E', 'digit'),
  hF: t('F', 'digit'),

  // Phép tính
  '+': t('+', 'infix', PREC.add),
  '-': t('−', 'infix', PREC.add),
  '*': t('×', 'infix', PREC.mul),
  '/': t('÷', 'infix', PREC.mul),
  divR: t('÷R', 'infix', PREC.mul),
  nPr: t('P', 'infix', PREC.perm),
  nCr: t('C', 'infix', PREC.perm),
  angle: t('∠', 'infix', PREC.perm),
  dot: t('·', 'infix', PREC.dot),
  and: t(' and ', 'infix', PREC.and),
  or: t(' or ', 'infix', PREC.orx),
  xor: t(' xor ', 'infix', PREC.orx),
  xnor: t(' xnor ', 'infix', PREC.orx),

  neg: t('−', 'prefix'),
  Not: t('Not(', 'fn'),
  Neg: t('Neg(', 'fn'),
  preD: t('d', 'prefix'),
  preH: t('h', 'prefix'),
  preB: t('b', 'prefix'),
  preO: t('o', 'prefix'),

  sq: t('²', 'postfix'),
  cube: t('³', 'postfix'),
  inv: t('⁻¹', 'postfix'),
  fact: t('!', 'postfix'),
  pct: t('%', 'postfix'),
  dms: t('°', 'postfix'),
  degU: t('°', 'postfix'),
  radU: t('ʳ', 'postfix'),
  graU: t('ᵍ', 'postfix'),
  // Ký hiệu kỹ thuật (OPTN → Engineer Symbol): 5k = 5000.
  engk: t('k', 'postfix'),
  engM: t('M', 'postfix'),
  engG: t('G', 'postfix'),
  engT: t('T', 'postfix'),
  engP: t('P', 'postfix'),
  engm: t('m', 'postfix'),
  engu: t('μ', 'postfix'),
  engn: t('n', 'postfix'),
  engp: t('p', 'postfix'),
  engf: t('f', 'postfix'),
  toPolar: t('▸r∠θ', 'postfix'),
  toRect: t('▸a+bi', 'postfix'),
  // Ước lượng theo hồi quy (Thống kê): 3ŷ = ŷ tại x = 3.
  yhat: t('ŷ', 'postfix'),
  xhat: t('x̂', 'postfix'),
  xhat1: t('x̂₁', 'postfix'),
  xhat2: t('x̂₂', 'postfix'),

  '(': t('(', 'paren'),
  ')': t(')', 'paren'),
  ',': t(',', 'paren'),

  // Biến nhớ và hằng
  x: t('x', 'atom'),
  y: t('y', 'atom'),
  z: t('z', 'atom'),
  A: t('A', 'atom'),
  B: t('B', 'atom'),
  C: t('C', 'atom'),
  D: t('D', 'atom'),
  E: t('E', 'atom'),
  F: t('F', 'atom'),
  M: t('M', 'atom'),
  Ans: t('Ans', 'atom'),
  PreAns: t('PreAns', 'atom'),
  pi: t('π', 'atom'),
  e: t('e', 'atom'),
  i: t('i', 'atom'),
  Ran: t('Ran#', 'atom'),
  MatA: t('MatA', 'atom'),
  MatB: t('MatB', 'atom'),
  MatC: t('MatC', 'atom'),
  MatD: t('MatD', 'atom'),
  MatAns: t('MatAns', 'atom'),
  VctA: t('VctA', 'atom'),
  VctB: t('VctB', 'atom'),
  VctC: t('VctC', 'atom'),
  VctD: t('VctD', 'atom'),
  VctAns: t('VctAns', 'atom'),
  // Biến thống kê (OPTN ở màn hình tính của chế độ Thống kê)
  sXbar: t('x̄', 'atom'),
  sSx: t('Σx', 'atom'),
  sSx2: t('Σx²', 'atom'),
  sSx3: t('Σx³', 'atom'),
  sSx4: t('Σx⁴', 'atom'),
  sSigX: t('σx', 'atom'),
  sSX: t('sx', 'atom'),
  sVarX: t('σ²x', 'atom'),
  sVarSX: t('s²x', 'atom'),
  sN: t('n', 'atom'),
  sYbar: t('ȳ', 'atom'),
  sSy: t('Σy', 'atom'),
  sSy2: t('Σy²', 'atom'),
  sSxy: t('Σxy', 'atom'),
  sSx2y: t('Σx²y', 'atom'),
  sSigY: t('σy', 'atom'),
  sSY: t('sy', 'atom'),
  sVarY: t('σ²y', 'atom'),
  sVarSY: t('s²y', 'atom'),
  sMinX: t('min(x)', 'atom'),
  sMaxX: t('max(x)', 'atom'),
  sMinY: t('min(y)', 'atom'),
  sMaxY: t('max(y)', 'atom'),
  sQ1: t('Q₁', 'atom'),
  sMed: t('Med', 'atom'),
  sQ3: t('Q₃', 'atom'),
  sA: t('a', 'atom'),
  sB: t('b', 'atom'),
  sC: t('c', 'atom'),
  sR: t('r', 'atom'),

  // Hàm (mở ngoặc)
  sin: t('sin(', 'fn'),
  cos: t('cos(', 'fn'),
  tan: t('tan(', 'fn'),
  asin: t('sin⁻¹(', 'fn'),
  acos: t('cos⁻¹(', 'fn'),
  atan: t('tan⁻¹(', 'fn'),
  sinh: t('sinh(', 'fn'),
  cosh: t('cosh(', 'fn'),
  tanh: t('tanh(', 'fn'),
  asinh: t('sinh⁻¹(', 'fn'),
  acosh: t('cosh⁻¹(', 'fn'),
  atanh: t('tanh⁻¹(', 'fn'),
  ln: t('ln(', 'fn'),
  log: t('log(', 'fn'),
  Pol: t('Pol(', 'fn'),
  Rec: t('Rec(', 'fn'),
  GCD: t('GCD(', 'fn'),
  LCM: t('LCM(', 'fn'),
  Int: t('Int(', 'fn'),
  Intg: t('Intg(', 'fn'),
  Rnd: t('Rnd(', 'fn'),
  RanInt: t('RanInt#(', 'fn'),
  Abs: t('Abs(', 'fn'),
  Conjg: t('Conjg(', 'fn'),
  Arg: t('Arg(', 'fn'),
  ReP: t('ReP(', 'fn'),
  ImP: t('ImP(', 'fn'),
  det: t('det(', 'fn'),
  Trn: t('Trn(', 'fn'),
  Identity: t('Identity(', 'fn'),
  Ref: t('Ref(', 'fn'),
  Rref: t('Rref(', 'fn'),
  UnitV: t('UnitV(', 'fn'),
  Angle: t('Angle(', 'fn'),

  // Quan hệ và dấu nối lệnh
  eq: t('=', 'rel'),
  ne: t('≠', 'rel'),
  gt: t('>', 'rel'),
  lt: t('<', 'rel'),
  ge: t('≥', 'rel'),
  le: t('≤', 'rel'),
  colon: t(':', 'sep'),
  sto: t('→', 'sep'),
} satisfies Record<string, TokenDef>

export type TokId = keyof typeof TOKENS

/** Biến nhớ của máy, theo thứ tự trên màn hình RECALL. */
export const MEMORY_VARS = ['A', 'B', 'C', 'D', 'E', 'F', 'x', 'y', 'z', 'M'] as const
export type MemVar = (typeof MEMORY_VARS)[number]

export function isMemVar(id: string): id is MemVar {
  return (MEMORY_VARS as readonly string[]).includes(id)
}
