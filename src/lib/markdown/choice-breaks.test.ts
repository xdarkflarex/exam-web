import assert from 'node:assert/strict'
import test from 'node:test'

import { breakChoiceLines } from './choice-breaks.ts'
import { latexToMarkdown } from '../theories/latex-parser.ts'

test('bốn phương án liền nhau được ngắt dòng cứng', () => {
  assert.equal(
    breakChoiceLines('Độ dài bằng\n\n**A.** $1$\n**B.** $2$\n**C.** $3$\n**D.** $4$\n\nCâu sau'),
    'Độ dài bằng\n\n**A.** $1$  \n**B.** $2$  \n**C.** $3$  \n**D.** $4$\n\nCâu sau',
  )
})

test('đúng với đầu ra thật của \\choice', () => {
  const md = breakChoiceLines(latexToMarkdown('Độ dài bằng\n\\choice{$14$}{$7$}{$6$}{$5$}'))
  assert.match(md, /\*\*A\.\*\* \$14\$ {2}\n\*\*B\.\*\* \$7\$ {2}\n\*\*C\.\*\* \$6\$ {2}\n\*\*D\.\*\* \$5\$/)
})

test('không đụng xuống dòng giữa câu và phương án đã cách nhau bằng dòng trống', () => {
  for (const md of [
    'Một câu dài\nngắt giữa chừng, có **đậm**\nrồi hết.',
    '**A.** Một\n\n**B.** Hai',
    '**A.** Một\ncòn tiếp\n**C.** Ba',
    '**B.** Hai\n**A.** Một',
  ]) {
    assert.equal(breakChoiceLines(md), md)
  }
})

test('chạy lại lần nữa không thêm gì', () => {
  const once = breakChoiceLines('**A.** 1\n**B.** 2')
  assert.equal(breakChoiceLines(once), once)
})
