import assert from 'node:assert/strict'
import { test } from 'node:test'

import { PARABOLA, VARIATION_TABLE } from '../../../../fixtures/question-duplicates/questions.ts'
import { compareFigures, readFigure } from './figure.ts'

const compare = (a: string | null, b: string | null) => compareFigures(readFigure(a), readFigure(b))

test('đọc được mốc, dấu và giá trị của bảng biến thiên', () => {
  assert.deepEqual(readFigure(VARIATION_TABLE)?.table, {
    head: '-infty,-1,2,infty',
    signs: '+,0,-,0,+',
    values: '-/-infty,+/3,-/-1,+/infty',
  })
})

test('bảng gõ lại vẫn là cùng một bảng, đổi một giá trị là bảng khác', () => {
  const retyped = VARIATION_TABLE
    .replace('[nocadre=false,lgt=1.2,espcl=2]', '[lgt=2, espcl=3]')
    .replace('{,+,$0$,-,$0$,+,}', '{ , + , z , - , z , + , }')
    .replace('$+\\infty$}\n\\tkzTabLine', '$\\infty$}\n% ghi chú\n\\tkzTabLine')
  assert.notEqual(retyped, VARIATION_TABLE)
  assert.equal(compare(VARIATION_TABLE, retyped), 'same')

  assert.equal(compare(VARIATION_TABLE, VARIATION_TABLE.replace('$3$', '$4$')), 'different')
  assert.equal(compare(VARIATION_TABLE, VARIATION_TABLE.replace('$-1$,$2$', '$-1$,$3$')), 'different')
})

test('bảng chỉ có hàng dấu so được với bảng đầy đủ, qua phần cả hai cùng có', () => {
  const signsOnly = VARIATION_TABLE.replace(/\\tkzTabVar.*\n/, '')
  const valuesOnly = VARIATION_TABLE.replace(/\\tkzTabLine.*\n/, '')
  assert.equal(compare(VARIATION_TABLE, signsOnly), 'same')
  assert.equal(compare(signsOnly, VARIATION_TABLE.replace('$0$,-', '$0$,+')), 'different')
  assert.equal(compare(signsOnly, valuesOnly), 'look')
})

test('hình vẽ tự do: chép nguyên thì giống, vẽ lại thì phải nhìn', () => {
  assert.equal(compare(PARABOLA, PARABOLA.replace(/\n/g, '\n  ')), 'same')
  assert.equal(compare(PARABOLA, PARABOLA.replace('scale=0.8', 'scale=1.2')), 'look')
})

test('thiếu hình ở một bên hay cả hai bên', () => {
  assert.equal(compare(null, null), 'none')
  assert.equal(compare('  ', null), 'none')
  assert.equal(compare(PARABOLA, null), 'one')
})

test('câu chỉ có ảnh dựng sẵn thì so địa chỉ ảnh', () => {
  const image = (url: string) => readFigure(null, url)
  assert.equal(compareFigures(image('https://vi.du/a.svg'), image('https://vi.du/a.svg')), 'same')
  assert.equal(compareFigures(image('https://vi.du/a.svg'), image('https://vi.du/b.svg')), 'look')
  assert.equal(compareFigures(image('https://vi.du/a.svg'), readFigure(PARABOLA)), 'look')
})

test('hai bảng rỗng không phải là hai bảng giống nhau', () => {
  const empty = String.raw`\tkzTabInit{}{} \draw (0,0)--(1,1);`
  assert.equal(compare(empty, `${empty} `.replace('(1,1)', '(2,2)')), 'look')
})
