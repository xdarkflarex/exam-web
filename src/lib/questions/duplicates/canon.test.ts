import assert from 'node:assert/strict'
import { test } from 'node:test'

import { canon, optionKeys, plainWording, stripSource, templateOf, tight } from './canon.ts'

const key = (text: string) => tight(canon(text))

test('hai cách gõ của cùng một nội dung ra cùng một khoá', () => {
  const pairs = [
    [String.raw`$\dfrac{1}{2}$`, String.raw`\(\frac12\)`],
    [String.raw`$\overrightarrow{AB}$`, String.raw`$\vec{AB}$`],
    [String.raw`$x \leqslant 3$`, String.raw`$x\le3$`],
    [String.raw`$\left(1;2\right)$`, '$(1;2)$'],
    [String.raw`$0{,}5$`, '$0,5$'],
    [String.raw`$\dfrac{1}{2}x^2$`, String.raw`$\dfrac{x^2}{2}$`],
    [String.raw`$\dfrac{5}{2}e^{-0{,}4t}$`, String.raw`$\frac{5}{2}e^{-0,4t}$`],
    [String.raw`$10\,000$ đồng`, '10.000 đồng'],
    [String.raw`$\pm\,50\,000$`, String.raw`$\pm 50 000$`],
    [String.raw`$45^\circ$`, '45°'],
    [String.raw`$\widehat{ABC}$`, String.raw`$\angle ABC$`],
    [String.raw`$\mathbb{R}\backslash\{0\}$`, String.raw`$\mathbb{R}\setminus\left\{0\right\}$`],
    [String.raw`\[x^2=1\]`, '$$x^2=1$$'],
    [String.raw`$$\begin{array}{|c|c|}\hline 1 & 2 \\ \hline\end{array}$$`, '| $1$ | $2$ |\n|---|---|'],
    ['toạ độ của véc-tơ', 'tọa độ của vectơ'],
    ['ba mươi học sinh', '30 học sinh'],
    ['tứ phân vị thứ nhất', 'tứ phân vị thứ 1'],
  ]
  for (const [a, b] of pairs) assert.equal(key(a), key(b), `${a}  và  ${b}`)
})

test('nội dung khác nhau không bao giờ ra cùng một khoá', () => {
  const pairs = [
    ['$[-3;3]$', '$(-3;3)$'],
    ['thuộc nhóm [20;40)', 'thuộc nhóm (20;40]'],
    ['$F(x)$', '$f(x)$'],
    ['$|x|=2$', '$x=2$'],
    [String.raw`$\{1;2\}$`, '$(1;2)$'],
    ['$x=-1$', '$x=1$'],
    ['$3,5$', '$3;5$'],
    ['$12$', '$1;2$'],
    ['$x^2$', '$x_2$'],
    ['$x>1$', String.raw`$x\ge 1$`],
    [String.raw`$0{,}125$`, String.raw`$0{,}25$`],
    [String.raw`$\sqrt{2}$`, '$2$'],
  ]
  for (const [a, b] of pairs) assert.notEqual(key(a), key(b), `${a}  và  ${b}`)
})

test('nguồn đề ở đầu câu bị bỏ, nội dung trong ngoặc thì không', () => {
  const stem = 'Cho hàm số $y=x^2$.'
  for (const source of [
    'Câu 12: ',
    '(Sở Hà Nội - Lần 2 - 2026) ',
    '[Đề minh họa 2025] ',
    '**Câu 3.** (THPT Lê Lợi (Đà Nẵng) 2026) ',
    '(1,0 điểm) ',
  ]) {
    assert.equal(stripSource(source + stem), stem, source)
  }
  for (const kept of ['(P) là mặt phẳng đi qua $A$.', '(Với $m$ là tham số) Tìm $m$.']) {
    assert.equal(stripSource(kept), kept)
  }
})

test('phần vỏ của phương án chỉ bị bỏ khi mọi phương án đều có', () => {
  assert.deepEqual(optionKeys(['$x=1$', '$x=-2$']), ['1', '-2'])
  assert.deepEqual(optionKeys(['$x=1$', '$y=1$']), ['x=1', 'y=1'])
  assert.deepEqual(optionKeys(['A. $M(1;2;3)$', 'B. $M(1;2;-3)$']), optionKeys(['$(1;2;3)$', '$(1;2;-3)$']))
  assert.deepEqual(optionKeys([String.raw`$S=\{1;2\}$`, String.raw`$S=\{1\}$`]), ['1;2', '1'])
  assert.deepEqual(
    optionKeys([String.raw`$x=\dfrac{\pi}{2}+k\pi,\ k\in\mathbb{Z}$`, '$x=1$']),
    optionKeys([String.raw`$x=\frac{\pi}{2}+k\pi$`, '$x=1$'])
  )
  assert.deepEqual(optionKeys([]), [])
})

test('cách nói khác nhau của cùng một ý được coi là một', () => {
  const same = [
    ['khẳng định nào dưới đây đúng', 'mệnh đề nào sau đây đúng'],
    ['họ tất cả các nguyên hàm của hàm số đã cho là', 'nguyên hàm của hàm số'],
    ['đường tiệm cận đứng của đồ thị hàm số', 'tiệm cận đứng của đồ thị hàm số đã cho'],
  ]
  for (const [a, b] of same) assert.equal(tight(plainWording(a)), tight(plainWording(b)), a)
  assert.notEqual(plainWording('mệnh đề nào sau đây đúng'), plainWording('mệnh đề nào sau đây sai'))
})

test('hai câu chỉ khác con số thì cùng bộ xương nhưng khác khoá', () => {
  const a = canon('Cho cấp số nhân $(u_n)$ có $u_1=2$ và công bội $q=-3$. Tính $u_3$.')
  const b = canon('Cho cấp số nhân $(u_n)$ có $u_1=5$ và công bội $q=2$. Tính $u_3$.')
  assert.equal(templateOf(a), templateOf(b))
  assert.notEqual(tight(a), tight(b))
})
