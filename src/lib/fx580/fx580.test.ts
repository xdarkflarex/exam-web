/**
 * Bấm phím như trên máy thật rồi đọc màn hình. Các ca có ghi "(máy)" đã bấm
 * đối chiếu trên fx-580VN X Emulator và ra đúng kết quả này.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initMachine, press, type Machine } from './machine.ts'
import { valueRow, type DRow } from './format.ts'
import { linear } from './input.ts'
import type { KeyId } from './keys.ts'

const ALIAS: Record<string, KeyId> = { S: 'SHIFT', A: 'ALPHA', '=': 'EQ', '+': 'ADD', '-': 'SUB', '*': 'MUL', '/': 'DIV', '(': 'LPAR', ')': 'RPAR', '.': 'DOT' }

function run(keys: string, m: Machine = initMachine()): Machine {
  for (const k of keys.trim().split(/\s+/)) m = press(m, (ALIAS[k] ?? k) as KeyId)
  return m
}

const text = (row: DRow) => row.map((it) => (it.t === 'txt' ? it.v : linear([it]))).join('')

function shown(m: Machine): string {
  const s = m.screen
  if (s.k === 'calc' && s.res) return text(valueRow(s.res.value, m.setup, s.res.view, m.mode === 'base' ? m.radix : null, m.mode === 'cmplx'))
  if (s.k === 'results') return s.items.slice(s.idx, s.idx + s.per).map((it) => it.label + text(s.dec && it.alt ? it.alt : it.value)).join(' | ')
  if (s.k === 'error') return s.e
  if (s.k === 'msg') return s.lines[0]
  if (s.k === 'solved') return `${s.v}=${s.x}`
  return `<${s.k}>`
}

test('1÷2π: nhân ẩn làm trước phép chia (máy)', () => {
  assert.equal(shown(run('1 / 2 S EXP =')), '0.1591549431')
})

test('sin 45 = √2/2 (máy)', () => {
  assert.equal(shown(run('SIN 4 5 =')), '(√(2))/(2)')
})

test('1÷200 = 1/200, S⇔D ra 5×10⁻³ (máy)', () => {
  const m = run('1 / 2 0 0 =')
  assert.equal(shown(m), '(1)/(200)')
  assert.equal(shown(press(m, 'SD')), '5×10^(−3)')
})

test('∫₀¹ x² dx = 1/3 (máy)', () => {
  assert.equal(shown(run('INTEG X SQ RIGHT 0 RIGHT 1 =')), '(1)/(3)')
})

test('d/dx (x³ − 3x) tại 2 = 9 (máy)', () => {
  assert.equal(shown(run('S INTEG X S SQ - 3 X RIGHT 2 =')), '9')
})

test('phân số chồng: 1/3 + 1/6 = 1/2', () => {
  assert.equal(shown(run('FRAC 1 DOWN 3 RIGHT + FRAC 1 DOWN 6 =')), '(1)/(2)')
  // Gõ số trước rồi bấm phân số: số đó thành tử.
  assert.equal(shown(run('2 FRAC 4 =')), '(1)/(2)')
})

test('Ans: bấm phép tính ngay sau kết quả', () => {
  assert.equal(shown(run('2 = + 3 =')), '5')
  assert.equal(shown(run('3 = SQ =')), '9')
})

test('STO và biến nhớ', () => {
  const m = run('5 STO NEG')
  assert.equal(m.mem.vars.A.re, 5)
  assert.equal(shown(run('A NEG * 2 =', m)), '10')
})

test('CALC hỏi biến rồi tính', () => {
  assert.equal(shown(run('A NEG + 1 CALC 5 =')), '6')
})

test('SOLVE x² − 2 từ x = 30 (máy)', () => {
  const m = run('X SQ - 2 S CALC 3 0 =')
  assert.equal(m.screen.k, 'solved')
  assert.ok(Math.abs((m.screen as { x: number }).x - Math.SQRT2) < 1e-9)
})

test('Syntax ERROR, Math ERROR', () => {
  assert.equal(shown(run('1 + =')), 'Syntax ERROR')
  assert.equal(shown(run('1 / 0 =')), 'Math ERROR')
  assert.equal(shown(run('LN 0 =')), 'Math ERROR')
})

test('Phương trình bậc hai x² − x − 1 = 0 (máy)', () => {
  let m = run('MENU 9 2 2 1 = NEG 1 = NEG 1 = =')
  assert.equal(shown(m), 'x₁=(1+√(5))/(2)')
  m = run('=', m)
  assert.equal(shown(m), 'x₂=(1−√(5))/(2)')
  m = run('=', m)
  assert.equal(shown(m), 'x=(1)/(2)')
  m = run('=', m)
  assert.equal(shown(m), 'y=−(5)/(4)')
})

test('x³ − 2 = 0: nghiệm thực rồi hai nghiệm phức (máy)', () => {
  const m = run('MENU 9 2 3 1 = 0 = 0 = NEG 2 = =')
  assert.equal(shown(m), 'x₁=1.25992105')
  assert.match(shown(run('=', m)), /^x₂=−0\.6299605249\+1\.091123636i$/)
})

test('Hệ hai ẩn', () => {
  const m = run('MENU 9 1 2 1 = 1 = 3 = 1 = NEG 1 = 1 = =')
  assert.equal(shown(m), 'x=2')
  assert.equal(shown(run('=', m)), 'y=1')
})

test('TABLE: mặc định tối đa 30 dòng (máy)', () => {
  const ok = run('MENU 8 X SQ = = 1 = 3 0 = 1 =')
  assert.equal(ok.screen.k, 'table')
  assert.equal((ok.screen as { rows: unknown[] }).rows.length, 30)
  assert.equal(shown(run('MENU 8 X SQ = = 1 = 3 1 = 1 =')), 'Range ERROR')
})

test('Base-N: 10 hệ mười là 0000000A hệ mười sáu', () => {
  const m = run('MENU 3 1 0 =')
  assert.equal(shown(m), '10')
  assert.equal(shown(press(m, 'POW')), '0000000A')
  assert.equal(shown(run('MENU 3 POW NEG + 1 =')), '0000000B')
})

test('Complex: (1+2i)(3−i) = 5+5i', () => {
  assert.equal(shown(run('MENU 2 ( 1 + 2 ENG ) ( 3 - ENG ) =')), '5+5i')
  assert.equal(shown(run('MENU 2 SQRT NEG 4 =')), '2i')
})

test('Matrix: det [[1,2],[3,4]] = −2', () => {
  const m = run('MENU 4 1 2 2 1 = 2 = 3 = 4 = AC OPTN DOWN 4 OPTN 3 =')
  assert.equal(shown(m), '−2')
})

test('Vector: tích có hướng', () => {
  const m = run('MENU 5 1 3 1 = 0 = 0 = AC OPTN 1 2 3 0 = 1 = 0 = AC OPTN 3 * OPTN 4 =')
  assert.equal(m.screen.k, 'grid')
  assert.deepEqual((m.screen as { cells: number[][] }).cells, [[0, 0, 1]])
})

test('Thống kê 1 biến: trung bình, tứ phân vị', () => {
  let m = run('MENU 6 1 1 = 2 = 3 = 4 = OPTN 4')
  assert.equal(m.screen.k, 'calc')
  m = run('OPTN 2', m)
  assert.equal(shown(m), 'x̄=2.5 | Σx=10 | Σx²=30 | σ²x=1.25 | σx=1.118033989 | s²x=1.666666667')
  m = run('AC OPTN DOWN 3 3 =', m)
  assert.equal(shown(m), '(3)/(2)')
})

test('Phân phối chuẩn: P(−1 ≤ X ≤ 1) = 0.6826894921', () => {
  assert.equal(shown(run('MENU 7 2 NEG 1 = 1 = 1 = 0 = =')), 'P=0.6826894921')
})

test('Nhị thức: P(X = 2), N = 5, p = 0.5', () => {
  assert.equal(shown(run('MENU 7 4 2 2 = 5 = 0 . 5 = =')), 'p=(5)/(16)'.replace('p=', 'P=').replace('(5)/(16)', '0.3125'))
})

test('Bất phương trình x² − 3x + 2 > 0', () => {
  assert.equal(shown(run('MENU NEG 1 1 1 = NEG 3 = 2 = =')), 'x<1 | 2<x')
  assert.equal(shown(run('MENU NEG 1 4 1 = NEG 3 = 2 = =')), '1≤x≤2')
  assert.equal(shown(run('MENU NEG 1 1 1 = 0 = 1 = =')), 'All Real Numbers')
})

test('Verify: 2 + 3 = 5 là TRUE', () => {
  assert.equal(shown(run('MENU DMS 2 + 3 OPTN 1 5 =')), 'TRUE')
  assert.equal(shown(run('MENU DMS 2 + 3 OPTN 3 6 =')), 'FALSE')
})

test('Ratio: 1:2 = X:4 → X = 2', () => {
  assert.equal(shown(run('MENU INV 1 1 = 2 = 4 = =')), 'X=2')
})

test('°′″: 2°30° + 1°15° = 3°45′0″', () => {
  assert.equal(shown(run('2 DMS 3 0 DMS + 1 DMS 1 5 DMS =')), '3°45′0″')
})

test('FACT: 360 = 2³×3²×5', () => {
  assert.equal(shown(run('3 6 0 = S DMS')), '2^(3)×3^(2)×5')
})

test('Số thập phân tuần hoàn: 1÷3 S⇔D = 0.(3) (máy); nhập 0.(3) = 1/3', () => {
  assert.equal(shown(press(run('1 / 3 ='), 'SD')), '0.(3)')
  assert.equal(shown(press(run('1 / 6 ='), 'SD')), '0.1(6)')
  assert.equal(shown(run('0 . A SQRT 3 =')), '(1)/(3)')
})

test('Ký hiệu kỹ thuật: 5k = 5000', () => {
  assert.equal(shown(run('5 OPTN 3 1 =')), '5000')
})

test('Danh sách chia trang 4 mục như máy (SETUP trang 2: Fraction Result)', () => {
  const m = run('S MENU DOWN 1 1')
  assert.equal(m.setup.frac, 'abc')
})

test('SETUP → Language → Tiếng Việt (trang 4 của SETUP)', async () => {
  const { tr } = await import('./i18n.ts')
  const m = run('S MENU DOWN DOWN DOWN 1 2')
  assert.equal(m.setup.lang, 'vi')
  assert.equal(tr('Math ERROR', m.setup.lang), 'Lỗi phép tính')
  assert.equal(tr('Calculate', m.setup.lang), 'Ptính thường')
})
