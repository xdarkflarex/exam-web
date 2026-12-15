/**
 * Phân tích dòng nhập (`input.ts`) thành cây biểu thức, theo đúng bảng thứ tự
 * ưu tiên của Casio ClassWiz:
 *
 *   1  ngoặc, hàm có ngoặc (sin(, Pol(…)
 *   2  hậu tố: x², x³, x⁻¹, x!, °'", %
 *   3  luỹ thừa, căn (khuôn x■, ■√□)
 *   4  phân số
 *   5  tiền tố: (−), d h b o
 *   7  nhân ẩn: 2π, 5A, 2sin(30), x(x+1)
 *   8  nPr, nCr, ∠
 *   9  · (tích vô hướng)
 *  10  ×, ÷, ÷R
 *  11  +, −
 *  12  and      13  or, xor, xnor
 *
 * Nhân ẩn đứng TRƯỚC ÷ — `1÷2π` là 1÷(2π); đã bấm đối chiếu trên máy.
 */

import type { Item, Row, TemplateKind } from './input.ts'
import { TOKENS, type TokId } from './tokens.ts'

export type Ast =
  | { k: 'num'; v: number; text: string }
  | { k: 'atom'; id: TokId }
  | { k: 'neg'; a: Ast }
  | { k: 'pre'; id: TokId; a: Ast }
  | { k: 'bin'; op: TokId | '^' | 'impl'; a: Ast; b: Ast }
  | { k: 'post'; id: TokId; a: Ast }
  | { k: 'call'; id: TokId; args: Ast[] }
  | { k: 'tpl'; t: TemplateKind; s: Ast[] }
  | { k: 'rel'; op: TokId; a: Ast; b: Ast }
  /** 2°30°15° — độ, phút, giây nhập bằng phím °'". */
  | { k: 'dms'; parts: Ast[] }

export class SyntaxError580 extends Error {
  constructor() {
    super('Syntax ERROR')
  }
}

const INFIX_LEVELS: TokId[][] = [
  ['or', 'xor', 'xnor'],
  ['and'],
  ['+', '-'],
  ['*', '/', 'divR'],
  ['dot'],
  ['nPr', 'nCr', 'angle'],
]

class Parser {
  private readonly items: Row
  private pos = 0

  constructor(items: Row) {
    this.items = items
  }

  private peek(): Item | undefined {
    return this.items[this.pos]
  }

  private tokIs(...ids: TokId[]): TokId | null {
    const it = this.peek()
    return it && it.t === 'tok' && ids.includes(it.id) ? it.id : null
  }

  parseTop(): Ast {
    if (this.items.length === 0) throw new SyntaxError580()
    const a = this.level(0)
    const rel = this.tokIs('eq', 'ne', 'gt', 'lt', 'ge', 'le')
    if (rel) {
      this.pos++
      const b = this.level(0)
      this.expectEnd()
      return { k: 'rel', op: rel, a, b }
    }
    this.expectEnd()
    return a
  }

  parseExpr(): Ast {
    if (this.items.length === 0) throw new SyntaxError580()
    const a = this.level(0)
    this.expectEnd()
    return a
  }

  private expectEnd() {
    if (this.pos < this.items.length) throw new SyntaxError580()
  }

  private level(n: number): Ast {
    if (n >= INFIX_LEVELS.length) return this.implicit()
    let acc = this.level(n + 1)
    for (;;) {
      const op = this.tokIs(...INFIX_LEVELS[n])
      if (!op) return acc
      this.pos++
      acc = { k: 'bin', op, a: acc, b: this.level(n + 1) }
    }
  }

  private startsOperand(): boolean {
    const it = this.peek()
    if (!it) return false
    if (it.t !== 'tok') return it.t !== 'pow' && it.t !== 'exp10'
    const role = TOKENS[it.id].role
    return role === 'digit' || role === 'atom' || role === 'fn' || it.id === '('
  }

  /** Nhân ẩn: chỉ nối các toán hạng đứng liền nhau, không qua dấu phép tính. */
  private implicit(): Ast {
    let acc = this.prefixed()
    while (this.startsOperand()) acc = { k: 'bin', op: 'impl', a: acc, b: this.prefixed() }
    return acc
  }

  private prefixed(): Ast {
    const pre = this.tokIs('neg', 'preD', 'preH', 'preB', 'preO')
    if (pre) {
      this.pos++
      const a = this.prefixed()
      return pre === 'neg' ? { k: 'neg', a } : { k: 'pre', id: pre, a }
    }
    return this.postfixed()
  }

  private postfixed(): Ast {
    let a = this.atom()
    for (;;) {
      const it = this.peek()
      if (!it) return a
      if (it.t === 'pow') {
        this.pos++
        a = { k: 'bin', op: '^', a, b: sub(it.s[0]) }
      } else if (it.t === 'exp10') {
        this.pos++
        a = { k: 'bin', op: '*', a, b: { k: 'bin', op: '^', a: { k: 'num', v: 10, text: '10' }, b: sub(it.s[0]) } }
      } else if (it.t === 'tok' && it.id === 'dms') {
        this.pos++
        a = this.dmsRest(a)
      } else if (it.t === 'tok' && TOKENS[it.id].role === 'postfix') {
        this.pos++
        a = { k: 'post', id: it.id, a }
      } else return a
    }
  }

  /** Sau "2°": nhận tiếp "30°" và "15°" nếu có — tối đa ba phần. */
  private dmsRest(first: Ast): Ast {
    const parts = [first]
    while (parts.length < 3) {
      const save = this.pos
      const it = this.peek()
      if (!it || it.t !== 'tok' || TOKENS[it.id].role !== 'digit') break
      const n = this.number()
      if (!this.tokIs('dms')) {
        this.pos = save
        break
      }
      this.pos++
      parts.push(n)
    }
    return { k: 'dms', parts }
  }

  private number(): Ast {
    let text = ''
    while (this.peek()?.t === 'tok') {
      const it = this.peek() as { t: 'tok'; id: TokId }
      if (TOKENS[it.id].role !== 'digit') break
      text += TOKENS[it.id].show
      this.pos++
    }
    if ((text.match(/\./g) ?? []).length > 1 || text === '.') throw new SyntaxError580()
    // Số thập phân tuần hoàn: 0.1(6) = 0,1666…
    const rec = this.peek()
    if (rec && rec.t === 'recur') {
      this.pos++
      const digits = rec.s[0]
      if (!digits.length || !digits.every((d) => d.t === 'tok' && /^\d$/.test(d.id))) throw new SyntaxError580()
      const period = digits.map((d) => (d as { id: string }).id).join('')
      const base = text.includes('.') ? text : `${text}.`
      const k = base.length - base.indexOf('.') - 1
      const v = Number(base.startsWith('.') ? `0${base}` : base) + Number(period) / (10 ** k * (10 ** period.length - 1))
      return { k: 'num', v, text: `${base}(${period})` }
    }
    // Chữ số A–F chỉ có nghĩa ở Base-N; `v` khi đó tính lại theo cơ số ở evaluate.
    return { k: 'num', v: /[A-F]/.test(text) ? NaN : Number(text.startsWith('.') ? `0${text}` : text), text }
  }

  /** Ngoặc thiếu ở CUỐI được tự đóng, như máy. */
  private close() {
    if (this.tokIs(')')) this.pos++
    else if (this.pos < this.items.length) throw new SyntaxError580()
  }

  private atom(): Ast {
    const it = this.peek()
    if (!it) throw new SyntaxError580()
    if (it.t !== 'tok') {
      this.pos++
      if (it.t === 'pow' || it.t === 'exp10') {
        // ×10^n đứng đầu nghĩa là 1×10^n; x■ đứng đầu thì không có cơ số.
        if (it.t === 'exp10') return { k: 'bin', op: '^', a: { k: 'num', v: 10, text: '10' }, b: sub(it.s[0]) }
        throw new SyntaxError580()
      }
      return { k: 'tpl', t: it.t, s: it.s.map(sub) }
    }
    const def = TOKENS[it.id]
    if (def.role === 'digit') return this.number()
    if (def.role === 'atom') {
      this.pos++
      return { k: 'atom', id: it.id }
    }
    if (it.id === '(') {
      this.pos++
      const inner = this.level(0)
      this.close()
      return inner
    }
    if (def.role === 'fn') {
      this.pos++
      const args = [this.level(0)]
      while (this.tokIs(',')) {
        this.pos++
        args.push(this.level(0))
      }
      this.close()
      return { k: 'call', id: it.id, args }
    }
    throw new SyntaxError580()
  }
}

function sub(row: Row): Ast {
  return new Parser(row).parseExpr()
}

/** Cả dòng: được có MỘT quan hệ (=, ≠, >, …) ở cấp ngoài cùng. */
export function parseRow(row: Row): Ast {
  return new Parser(row).parseTop()
}

/** Tách theo dấu `:` ở cấp ngoài cùng (nhiều lệnh trên một dòng). */
export function splitStatements(row: Row): Row[] {
  const out: Row[] = [[]]
  for (const it of row) {
    if (it.t === 'tok' && it.id === 'colon') out.push([])
    else out[out.length - 1].push(it)
  }
  return out
}

/** Biến nhớ xuất hiện trong biểu thức, theo thứ tự — thứ tự CALC hỏi. */
export function variablesIn(ast: Ast, vars: readonly string[]): string[] {
  const seen: string[] = []
  const walk = (a: Ast, bound: boolean) => {
    switch (a.k) {
      case 'atom':
        if (vars.includes(a.id) && !(bound && a.id === 'x') && !seen.includes(a.id)) seen.push(a.id)
        return
      case 'neg':
      case 'pre':
      case 'post':
        walk(a.a, bound)
        return
      case 'dms':
        a.parts.forEach((x) => walk(x, bound))
        return
      case 'bin':
      case 'rel':
        walk(a.a, bound)
        walk(a.b, bound)
        return
      case 'call':
        a.args.forEach((x) => walk(x, bound))
        return
      case 'tpl': {
        // Trong ∫, d/dx, Σ, Π thì x là biến chạy, không phải biến nhớ.
        const binds = a.t === 'int' || a.t === 'deriv' || a.t === 'sum' || a.t === 'prod'
        a.s.forEach((x, i) => walk(x, bound || (binds && i === 0)))
        return
      }
      default:
        return
    }
  }
  walk(ast, false)
  return seen
}
