/**
 * Test bố cục lời giải. Mẫu lấy từ ngân hàng thật (2026-12-15), rút gọn.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseSolutionLayout, splitSolutionChunks } from './solutionLayout.ts'

const STRUCTURED = [
  '**Phân tích đề.** Hàm số $y=\\tan^2x-1$: tập xác định, tính chẵn lẻ.',
  '',
  '**Kiến thức cần nhớ.**',
  '- $\\tan x$ xác định khi $x\\ne\\dfrac\\pi2+k\\pi$.',
  '- $\\tan^2x\\ge0$.',
  '',
  '**Lời giải chi tiết.**',
  '',
  'Sắp xếp lại các giá trị.',
  '',
  '*Ý a)* Tập xác định là tập xác định của $\\tan x$. Ý a) **Đúng**.',
  '',
  '*Ý b)* $\\tan^2(-x)-1=\\tan^2x-1$. Ý b) **Đúng**.',
  '',
  '**Kết luận.** a) Đúng, b) Đúng.',
  '',
  '**Nhận xét.**',
  '- Ý c): $[0;+\\infty)$ là tập giá trị của $\\tan^2x$.',
].join('\n')

test('khuôn năm phần: đủ phần, đúng thứ tự, đúng tên', () => {
  const sections = parseSolutionLayout(STRUCTURED)
  assert.deepEqual(
    sections.map((s) => [s.kind, s.title]),
    [
      ['analysis', 'Phân tích đề'],
      ['knowledge', 'Kiến thức cần nhớ'],
      ['solution', 'Lời giải chi tiết'],
      ['conclusion', 'Kết luận'],
      ['remark', 'Nhận xét'],
    ],
  )
  assert.equal(sections[0].blocks[0].markdown, 'Hàm số $y=\\tan^2x-1$: tập xác định, tính chẵn lẻ.')
  // Danh sách hai mục giữ trong MỘT khối, không tách thành hai đoạn.
  assert.equal(sections[1].blocks.length, 1)
  assert.match(sections[1].blocks[0].markdown, /^- .*\n- /)
  // Kết luận nằm cùng dòng với tiêu đề — không được nhận "a) Đúng" là một bước.
  assert.deepEqual(sections[3].blocks, [{ kind: 'text', markdown: 'a) Đúng, b) Đúng.' }])
})

test('ý a), b) trong lời giải chi tiết thành bước có nhãn', () => {
  const solution = parseSolutionLayout(STRUCTURED).find((s) => s.kind === 'solution')!
  assert.deepEqual(
    solution.blocks.map((b) => (b.kind === 'step' ? b.label : 'text')),
    ['text', 'a)', 'b)'],
  )
  const a = solution.blocks[1]
  assert.equal(a.kind === 'step' && a.markdown, 'Tập xác định là tập xác định của $\\tan x$. Ý a) **Đúng**.')
})

test('*Bước n. Tên bước.* giữ tên bước thành chữ đậm', () => {
  const [section] = parseSolutionLayout(
    '**Lời giải chi tiết.**\n\n*Bước 1. Tại $x=-3$.* $y\'$ đổi dấu: cực tiểu.\n\n*Bước 2.* Đếm: $2$ điểm.',
  )
  assert.deepEqual(section.blocks, [
    { kind: 'step', label: 'Bước 1', markdown: "**Tại $x=-3$.** $y'$ đổi dấu: cực tiểu." },
    { kind: 'step', label: 'Bước 2', markdown: 'Đếm: $2$ điểm.' },
  ])
})

test('biến thể tiêu đề cũ: **Phân tích đề bài:**, **Kiến thức cần dùng**, **Bước 1: ...**', () => {
  const sections = parseSolutionLayout(
    '**Phân tích đề bài:** Tìm $m$.\n\n**Kiến thức cần dùng**\nHàm đồng biến khi $y\'\\ge0$.\n\n**Lời giải chi tiết:**\n**Bước 1: Tìm tập xác định** $D=\\mathbb R$.\n\n**Lưu ý quan trọng:** Đừng quên dấu bằng.',
  )
  assert.deepEqual(sections.map((s) => s.kind), ['analysis', 'knowledge', 'solution', 'remark'])
  assert.deepEqual(sections[2].blocks, [
    { kind: 'step', label: 'Bước 1', markdown: '**Tìm tập xác định** $D=\\mathbb R$.' },
  ])
  assert.equal(sections[3].title, 'Lưu ý')
})

test('chữ đậm đầu dòng không phải tên phần thì vẫn là chữ', () => {
  const sections = parseSolutionLayout('**Đáp án đúng: A**\n\n**Lời giải.** Ta có $x=1$.')
  assert.deepEqual(sections.map((s) => s.kind), ['intro', 'solution'])
  assert.deepEqual(sections[0].blocks, [{ kind: 'text', markdown: '**Đáp án đúng: A**' }])
})

test('kiểu cũ: mỗi dòng một đoạn, lý do dưới "a) Sai." thuộc về ý a)', () => {
  const sections = parseSolutionLayout(
    [
      '+ Theo đồ thị, TCĐ là $x=-2 \\Rightarrow d=2$.',
      'Suy ra TCX: $y=ax+(b-2a)$.',
      'a) Sai.',
      'Tập xác định là $\\mathbb{R}\\setminus\\{-2\\}$.',
      'b) Đúng.',
      'Ta có: $a+b+c+d=-2$.',
    ].join('\n'),
  )
  assert.equal(sections.length, 1)
  assert.equal(sections[0].kind, 'intro')
  assert.deepEqual(sections[0].blocks, [
    // Dòng không dấu ngay dưới "+ ..." thuộc về gạch đầu dòng đó (ngắt dòng cứng).
    { kind: 'text', markdown: '+ Theo đồ thị, TCĐ là $x=-2 \\Rightarrow d=2$.  \nSuy ra TCX: $y=ax+(b-2a)$.' },
    { kind: 'step', label: 'a)', markdown: 'Sai.\n\nTập xác định là $\\mathbb{R}\\setminus\\{-2\\}$.' },
    { kind: 'step', label: 'b)', markdown: 'Đúng.\n\nTa có: $a+b+c+d=-2$.' },
  ])
})

test('không tách giữa công thức nhiều dòng, môi trường, bảng', () => {
  assert.deepEqual(splitSolutionChunks('Ta có\n$$\na=1\n\nb=2\n$$\nVậy xong.'), [
    'Ta có',
    '$$\na=1\n\nb=2\n$$',
    'Vậy xong.',
  ])
  assert.deepEqual(splitSolutionChunks('Hệ $\\begin{cases} x=1 \\\\\ny=2 \\end{cases}$ nên đúng.\nDòng sau.'), [
    'Hệ $\\begin{cases} x=1 \\\\\ny=2 \\end{cases}$ nên đúng.',
    'Dòng sau.',
  ])
  assert.deepEqual(splitSolutionChunks('\\[\nx^2\n\\]\nVậy'), ['\\[\nx^2\n\\]', 'Vậy'])
  assert.deepEqual(splitSolutionChunks('Bảng:\n| x | y |\n|---|---|\n| 1 | 2 |\nHết.'), [
    'Bảng:',
    '| x | y |\n|---|---|\n| 1 | 2 |',
    'Hết.',
  ])
  // `\\[2pt]` là xuống dòng LaTeX, không mở công thức hiển thị.
  assert.deepEqual(splitSolutionChunks('$\\begin{aligned}a\\\\[2pt]b\\end{aligned}$\nSau.'), [
    '$\\begin{aligned}a\\\\[2pt]b\\end{aligned}$',
    'Sau.',
  ])
})

test('rỗng hoặc null thì không có phần nào', () => {
  assert.deepEqual(parseSolutionLayout(null), [])
  assert.deepEqual(parseSolutionLayout('  \n '), [])
})

test('tiêu đề không dấu chấm, danh sách ngay dòng dưới, công thức \\[…\\] nhiều dòng', () => {
  const sections = parseSolutionLayout(
    [
      '**Phân tích đề bài**',
      '- Cho $A(2;1;3)$ và $B(1;-1;5)$.',
      '- Tính $AB$.',
      '',
      '**Kiến thức cần dùng**',
      'Công thức:',
      '$$AB = \\sqrt{(x_B - x_A)^2}.$$',
      '',
      '**Lời giải chi tiết**',
      'Áp dụng công thức:',
      '\\[',
      '\\begin{aligned}',
      'AB &= \\sqrt{9} \\\\',
      '&= 3.',
      '\\end{aligned}',
      '\\]',
      '',
      '**Kết luận**',
      'Độ dài $AB$ bằng $3$.',
    ].join('\n'),
  )
  assert.deepEqual(sections.map((s) => s.kind), ['analysis', 'knowledge', 'solution', 'conclusion'])
  assert.equal(sections[0].blocks.length, 1)
  assert.deepEqual(sections[1].blocks.map((b) => b.markdown), ['Công thức:', '$$AB = \\sqrt{(x_B - x_A)^2}.$$'])
  assert.deepEqual(sections[2].blocks.map((b) => b.markdown), [
    'Áp dụng công thức:',
    '\\[\n\\begin{aligned}\nAB &= \\sqrt{9} \\\\\n&= 3.\n\\end{aligned}\n\\]',
  ])
})
