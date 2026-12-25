import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeLatexTablesForMarkdown } from './latex-normalize.ts'

const FIGURE = '```tikz\n\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}\n```'
const ARRAY = String.raw`$$\begin{array}{c|c}a & b\\ \hline 1 & 2\end{array}$$`

test('khối có cả hình lẫn bảng công thức giữ nguyên cả hai, dù hình đứng trước hay sau', () => {
  for (const content of [`${ARRAY}\n\n${FIGURE}`, `${FIGURE}\n\n${ARRAY}`, `${FIGURE}\n\n${ARRAY}\n\n${FIGURE}`]) {
    assert.equal(normalizeLatexTablesForMarkdown(content), content)
  }
})

test('array nằm trong aligned không để lọt mã giấu ra ngoài', () => {
  const nested = String.raw`$$\begin{aligned}x &= \begin{array}{c}1\\ \hline 2\end{array}\end{aligned}$$`
  assert.equal(normalizeLatexTablesForMarkdown(nested), nested)
})

test('hline đứng ngoài bảng bị gỡ, tabular thành bảng Markdown', () => {
  assert.equal(normalizeLatexTablesForMarkdown(String.raw`Hết.\hline`), 'Hết.')
  const table = normalizeLatexTablesForMarkdown(String.raw`\begin{tabular}{|c|c|}\hline A & B\\ \hline 1 & 2\\ \hline\end{tabular}`)
  assert.ok(table.includes('| A | B |') && table.includes('| 1 | 2 |'), table)
})
