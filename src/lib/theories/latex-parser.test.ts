/**
 * Test cho parser LaTeX của lý thuyết.
 *
 * Mọi trường hợp dưới đây đều là lỗi CÓ THẬT quan sát được khi nhập file
 * `bai02-tinh-don-dieu-cua-ham-so.tex` lần đầu (2026-08-09), không phải tình
 * huống tưởng tượng. Bản sao file đó nằm ở `fixtures/theory-bai02-tinh-don-dieu.tex`
 * để test chạy được mà không cần kho LaTeX bên cạnh.
 *
 * Ba nhóm quan trọng nhất:
 * - Display math `\[...\]` phải ra `$$...$$`. Bản cũ khôi phục placeholder bằng
 *   chuỗi, mà trong chuỗi thay thế `$$` nghĩa là MỘT dấu `$` — nên mọi công
 *   thức tách dòng tụt xuống thành inline.
 * - Hình TikZ phải ra khối ```tikz, kể cả khi nằm trong ô của `tabular`.
 * - Tiêu đề khối đọc bằng ngoặc cân bằng, vì có tiêu đề chứa `$\{0\}$`.
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { latexToMarkdown, parseKnowledgeBlocks, parseTexFile } from './latex-parser.ts'

const FIXTURE = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../fixtures/theory-bai02-tinh-don-dieu.tex',
)

const countOf = (text: string, pattern: RegExp) => (text.match(pattern) || []).length

// ==============================================
// DISPLAY MATH
// ==============================================

test('\\[...\\] ra $$...$$ chứ không tụt xuống một dấu $', () => {
  const md = latexToMarkdown('Ta có\n\\[\ny=x^3-3x.\n\\]\nxong.')

  assert.match(md, /\$\$\ny=x\^3-3x\.\n\$\$/)
  assert.equal(countOf(md, /\$\$/g), 2)
})

test('nội dung có $ không bị String.replace nuốt khi khôi phục placeholder', () => {
  // "$&" và "$`" là ký hiệu đặc biệt của chuỗi thay thế; phải giữ nguyên văn
  const md = latexToMarkdown('\\[\na \\& b \\quad c\n\\]')

  assert.ok(md.includes('a \\& b'), md)
})

// ==============================================
// TIKZ
// ==============================================

test('mỗi tikzpicture thành đúng một khối ```tikz', () => {
  const tex = readFileSync(FIXTURE, 'utf8')
  const parsed = parseTexFile(tex)

  assert.equal(parsed.tikzBlocks.length, 8)
  assert.equal(countOf(parsed.contentMd, /```tikz/g), 8)
  // Không còn tikzpicture nào nằm trần cho MathJax gặm
  assert.equal(countOf(parsed.contentMd, /```/g), 16)
})

test('tikz trong ô tabular vẫn giữ nguyên hình', () => {
  const tex = [
    '\\begin{tabular}{|c|c|}',
    '\\hline',
    '\\textbf{Tên} & \\textbf{Hình}\\\\ \\hline',
    'Đoạn $[a;b]$ & \\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}\\\\ \\hline',
    '\\end{tabular}',
  ].join('\n')

  const md = latexToMarkdown(tex)

  assert.equal(countOf(md, /```tikz/g), 1)
  assert.ok(md.includes('\\draw (0,0)--(1,1);'), md)
  // Trải thành dòng chứ không nhét hình vào ô bảng Markdown
  assert.ok(!/\|.*```tikz/.test(md), md)
  assert.ok(md.includes('**Đoạn $[a;b]$**'), md)
  assert.ok(md.includes('**Hình:**') === false, md)
})

test('khai báo cột có ngoặc lồng vẫn thành bảng Markdown', () => {
  const tex = [
    '\\begin{tabular}{|p{0.40\\textwidth}|p{0.24\\textwidth}|}',
    '\\hline',
    'Một & Hai\\\\ \\hline',
    'Ba & Bốn\\\\ \\hline',
    '\\end{tabular}',
  ].join('\n')

  const md = latexToMarkdown(tex)

  assert.ok(md.includes('| Một | Hai |'), md)
  assert.ok(!md.includes('\\textwidth'), md)
})

// ==============================================
// KHỐI TRI THỨC
// ==============================================

test('tiêu đề khối có ngoặc không bị cắt cụt', () => {
  const tex =
    '\\begin{chuy}[id-rong]{Phân biệt $\\varnothing$, $\\{0\\}$ và $\\{\\varnothing\\}$}\n' +
    '\\begin{itemize}\n' +
    '\\item $\\varnothing$ không có phần tử.\n' +
    '\\end{itemize}\n' +
    '\\end{chuy}'

  const [block] = parseKnowledgeBlocks(tex)

  assert.equal(block.title, 'Phân biệt $\\varnothing$, $\\{0\\}$ và $\\{\\varnothing\\}$')
  assert.equal(block.externalId, 'id-rong')
  // Thân khối phải sạch \item — trước đây phần đuôi tiêu đề trôi vào đây
  assert.ok(!block.bodyMd.includes('\\item'), block.bodyMd)
  assert.ok(block.bodyMd.startsWith('- '), block.bodyMd)
})

test('đọc đủ khối và cạnh của bài thật', () => {
  const parsed = parseTexFile(readFileSync(FIXTURE, 'utf8'))

  assert.equal(parsed.title, 'TÍNH ĐƠN ĐIỆU CỦA HÀM SỐ')
  assert.equal(parsed.externalId, 'lop12-bai02')
  assert.equal(parsed.blocks.length, 10)
  assert.equal(
    parsed.blocks.reduce((sum, block) => sum + block.edges.length, 0),
    9,
  )
  assert.deepEqual(parsed.blocks[0].edges, [])
  assert.deepEqual(parsed.blocks[1].edges, [
    { relation: 'prerequisite', toExternalId: 'bai02-dn-tinh-don-dieu' },
  ])
})

test('không tự sinh ký tự # ngoài các heading Markdown', () => {
  const parsed = parseTexFile(readFileSync(FIXTURE, 'utf8'))

  // File nguồn không có dấu # nào; mọi dấu # trong kết quả phải là heading `## `
  assert.equal(countOf(readFileSync(FIXTURE, 'utf8'), /#/g), 0)
  assert.equal(countOf(parsed.contentMd, /#/g), countOf(parsed.contentMd, /^## /gm) * 2)
})

// ==============================================
// LỆNH VĂN BẢN
// ==============================================

test('\\textbf có ngoặc lồng bên trong vẫn được chuyển', () => {
  const md = latexToMarkdown('\\textbf{Vectơ $\\vec{a}$ khác $\\vec{0}$}')

  assert.equal(md, '**Vectơ $\\vec{a}$ khác $\\vec{0}$**')
})

test('enumerate ra danh sách đánh số, itemize ra gạch đầu dòng', () => {
  const md = latexToMarkdown(
    '\\begin{enumerate}[leftmargin=2.3em]\n\\item Tìm tập xác định.\n\\item Tính đạo hàm.\n\\end{enumerate}',
  )

  assert.ok(md.includes('1. Tìm tập xác định.'), md)
  assert.ok(md.includes('2. Tính đạo hàm.'), md)

  const bullets = latexToMarkdown('\\begin{itemize}\n\\item Một\n\\item Hai\n\\end{itemize}')
  assert.ok(bullets.includes('- Một'), bullets)
  assert.ok(bullets.includes('- Hai'), bullets)
})

test('\\choice thành bốn phương án A B C D', () => {
  const md = latexToMarkdown('Độ dài bằng\n\\choice{$14$}{$\\sqrt{14}$}{$6$}{$\\sqrt6$}')

  assert.ok(md.includes('**A.** $14$'), md)
  assert.ok(md.includes('**B.** $\\sqrt{14}$'), md)
  assert.ok(md.includes('**D.** $\\sqrt6$'), md)
  assert.ok(!md.includes('\\choice'), md)
})

test('\\renewcommand{\\arraystretch} bị gỡ khỏi math', () => {
  const md = latexToMarkdown(
    '\\[\n\\renewcommand{\\arraystretch}{1.8}\n\\begin{array}{c|c}a & b\\end{array}\n\\]',
  )

  assert.ok(!md.includes('renewcommand'), md)
  assert.ok(!md.includes('arraystretch'), md)
  assert.ok(md.includes('\\begin{array}{c|c}'), md)
})

test('lệnh cỡ chữ bị gỡ, không rơi vào Markdown', () => {
  const md = latexToMarkdown('\\small Bảng dưới đây \\normalsize xong.')

  assert.ok(!md.includes('\\small'), md)
  assert.ok(!md.includes('\\normalsize'), md)
  assert.ok(md.includes('Bảng dưới đây'), md)
})

/*
  Placeholder nội bộ KHÔNG được lọt ra nội dung cuối.

  Lỗi thật, đo ngày 2026-09-04: 8 chỗ trên 2 bài đã nạp hiện nguyên chuỗi
  `%%PROTECTED_0%%` giữa bài cho học sinh đọc. Nguyên nhân là bảo vệ lồng nhau:
  bước bảo vệ môi trường chạy TRƯỚC bước bảo vệ `$...$`, nên khối `aligned` bên
  trong một công thức inline bị thay bằng placeholder, rồi cả công thức đó bị bọc
  thành placeholder thứ hai — mà bước khôi phục chỉ quét một lượt.
*/
test('môi trường toán trong $...$ không để lọt placeholder ra ngoài', () => {
  const md = latexToMarkdown(
    String.raw`Hệ $\left\{\begin{aligned} x &\le 1 \\ x &\ge 3 \end{aligned}\right.$ vô nghiệm.`,
  )

  assert.ok(!md.includes('%%PROTECTED'), md)
  assert.ok(md.includes(String.raw`\begin{aligned}`), md)
  // Công thức phải ở nguyên dạng INLINE, không bị chèn `$$` vào giữa.
  assert.ok(!md.includes('$$'), md)
  assert.ok(md.includes('vô nghiệm'), md)
})

test('không placeholder nào sót lại dù công thức lồng nhiều tầng', () => {
  const md = latexToMarkdown(
    String.raw`\[` + '\n' +
    String.raw`\begin{cases} a\\ b \end{cases}` + '\n' +
    String.raw`\]` + '\n\n' +
    String.raw`và $\left\{\begin{array}{l} u \\ v \end{array}\right.$ nữa.`,
  )

  assert.ok(!md.includes('%%PROTECTED'), md)
})

test('môi trường toán đứng NGOÀI math vẫn được bọc thành display', () => {
  // Bước bảo vệ môi trường vẫn phải làm việc của nó sau khi đổi thứ tự.
  const md = latexToMarkdown(String.raw`\begin{aligned} x &= 1 \end{aligned}`)

  assert.ok(!md.includes('%%PROTECTED'), md)
  assert.ok(md.includes('$$'), md)
  assert.ok(md.includes(String.raw`\begin{aligned}`), md)
})

test('chú thích % của người soạn không ra web, còn dấu phần trăm và mã hình giữ nguyên', () => {
  const md = latexToMarkdown(
    [
      String.raw`Tăng $5\%$, tức 5\% mỗi năm. % nhớ kiểm lại`,
      '% Tỉ lệ hộp chọn cho dễ nhìn',
      String.raw`\begin{tikzpicture}`,
      '  % chú thích trong hình',
      String.raw`\draw (0,0)--(1,1);`,
      String.raw`\end{tikzpicture}`,
      'Hết.',
    ].join('\n'),
  )

  assert.ok(!md.includes('nhớ kiểm lại') && !md.includes('Tỉ lệ hộp'), md)
  assert.ok(md.includes(String.raw`$5\%$, tức 5% mỗi năm.`), md)
  // Khoá hình băm cả chú thích bên trong: mất dòng này là mất SVG dựng sẵn.
  assert.ok(md.includes('% chú thích trong hình'), md)
  assert.ok(md.includes('Hết.'), md)
})

test('mục có nhãn riêng thì bỏ số thứ tự, ngoặc vuông và ngoặc nhóm', () => {
  const md = latexToMarkdown(
    [
      String.raw`\begin{enumerate}[leftmargin=4em]`,
      String.raw`\item[\textbf{Bài 39.}] {\color{Accent}$\bigstar$}\ Tính.`,
      '',
      String.raw`{\small\color{TextGray}\textit{Nguồn: đề A.}}`,
      String.raw`\item[\textbf{Bài 40.}] Tìm.`,
      String.raw`\end{enumerate}`,
    ].join('\n'),
  )

  assert.ok(md.includes(String.raw`**Bài 39.** $\bigstar$ Tính.`), md)
  assert.ok(md.includes('\n*Nguồn: đề A.*'), md)
  assert.ok(md.includes('\n\n**Bài 40.** Tìm.'), md)
  assert.ok(!md.includes('[**') && !md.includes('{') && !md.includes('1. '), md)
})

test('bảng chỉ để xếp ý a) b) c) thành từng đoạn, bảng kẻ khung vẫn là bảng', () => {
  const layout = latexToMarkdown(
    [
      String.raw`\begin{tabular}{@{}p{0.48\linewidth}@{\hspace{0.02\linewidth}}p{0.48\linewidth}@{}}`,
      String.raw`\multicolumn{2}{@{}l@{}}{a) $\frac{1}{2}$}\\[2ex]`,
      String.raw`b) $y$ & c) $z$`,
      String.raw`\end{tabular}`,
    ].join('\n'),
  )
  assert.equal(layout.trim(), 'a) $\\frac{1}{2}$\n\nb) $y$\n\nc) $z$')

  const ruled = latexToMarkdown(
    String.raw`\begin{tabular}{|c|c|}\hline A & B\\ \hline 1 & 2\newline 3\\ \hline\end{tabular}`,
  )
  assert.ok(ruled.includes('| 1 | 2; 3 |'), ruled)
})

test('ngắt dòng có giãn cách trong công thức không bị đọc thành dấu mở công thức', () => {
  const md = latexToMarkdown(
    [
      String.raw`Cho $f=\begin{cases}1\\[2mm] 2\end{cases}$.`,
      String.raw`\[`,
      'x=1.',
      String.raw`\]`,
      String.raw`Và \(a`,
      String.raw`=b\).`,
    ].join('\n'),
  )

  assert.ok(md.includes(String.raw`$f=\begin{cases}1\\[2mm] 2\end{cases}$`), md)
  assert.ok(md.includes('$$\nx=1.\n$$'), md)
  assert.ok(md.includes('Và $a =b$.'), md)
})

test('phím máy tính, mbox, dấu nháy kép và gạch nối ra chữ đọc được', () => {
  const md = latexToMarkdown(
    String.raw`Bấm \phim{SHIFT}\phim{sin}, \mbox{a) $1$;} ` + "``Nguồn'' và ``đề'' 2025--2026 --- hết.",
  )

  assert.equal(md, 'Bấm **[SHIFT]** **[sin]**, a) $1$; “Nguồn” và “đề” 2025–2026 — hết.')

  const table = latexToMarkdown(String.raw`\begin{tabular}{|c|c|}\hline A & B\\ \hline 1--2 & 3\\ \hline\end{tabular}`)
  assert.ok(table.includes('| --- | --- |') && table.includes('| 1–2 | 3 |'), table)

  const inMath = latexToMarkdown(String.raw`\[ x & \text{\phim{2} \phim{$\times10^x$}} \]`)
  assert.ok(inMath.includes(String.raw`\text{[2] [$\times10^x$]}`), inMath)
})

test('hệ phương trình trong ô bảng giữ nguyên, không chẻ bảng thành hai hàng', () => {
  const md = latexToMarkdown(
    [
      String.raw`\begin{tabular}{|l|c|c|}\hline`,
      String.raw`& \textbf{Tổng quát} & \textbf{Tham số}\\ \hline`,
      String.raw`Công thức & $ax+by=0$ & $\begin{cases}x=x_0+at\\ y=y_0+bt\end{cases}$ ($t$ là tham số)\\ \hline`,
      String.raw`Ma trận & $\begin{pmatrix}1 & 2\\ 3 & 4\end{pmatrix}$ & hết\\ \hline`,
      String.raw`\end{tabular}`,
    ].join('\n'),
  )

  assert.ok(md.includes(String.raw`| Công thức | $ax+by=0$ | $\begin{cases}x=x_0+at\\ y=y_0+bt\end{cases}$ ($t$ là tham số) |`), md)
  assert.ok(md.includes(String.raw`| Ma trận | $\begin{pmatrix}1 & 2\\ 3 & 4\end{pmatrix}$ | hết |`), md)
  assert.equal(md.split('\n').filter(line => line.startsWith('|')).length, 4, md)
})

test('bảng vừa có hình vừa có hệ phương trình không lẫn hình với công thức', () => {
  const md = latexToMarkdown(
    [
      String.raw`\begin{tabular}{|c|c|}\hline Hệ & Hình\\ \hline`,
      String.raw`$\begin{cases}x=1\\ y=2\end{cases}$ & \begin{tikzpicture}\draw (0,0)--(1,1);\end{tikzpicture}\\ \hline`,
      String.raw`\end{tabular}`,
    ].join('\n'),
  )

  assert.ok(md.includes(String.raw`$\begin{cases}x=1\\ y=2\end{cases}$`), md)
  assert.ok(md.includes('```tikz\n\\begin{tikzpicture}'), md)
  assert.ok(!/%%(?:PROTECTED|MATHCELL)_/.test(md), md)
})

test('phím vẽ bằng fbox ra chữ đọc được', () => {
  assert.equal(latexToMarkdown(String.raw`bấm $10$ \ \fbox{\small nPr} \ $3$`), 'bấm $10$  **[nPr]**  $3$')
})

test('nhãn a) b) c) và A. B. C. của enumerate giữ nguyên chữ, không thành số', () => {
  const md = latexToMarkdown(
    [
      String.raw`\begin{enumerate}[label=\alph*),itemsep=0pt,topsep=2pt]`,
      String.raw`\item Tính $u_1$.`,
      String.raw`\item Tính $u_2$.`,
      String.raw`\end{enumerate}`,
      'Hết.',
    ].join('\n'),
  )
  assert.match(md, /a\) Tính \$u_1\$\.\s*\n\nb\) Tính \$u_2\$\.\s*\n\nHết\./)
  assert.ok(!/^\d+\. /m.test(md), md)

  const choices = latexToMarkdown(
    String.raw`\begin{enumerate}[label=\textbf{\Alph*.},leftmargin=2em]\item Một \item Hai\end{enumerate}`,
  )
  assert.match(choices, /\*\*A\.\*\* Một\s*\n\n\*\*B\.\*\* Hai/)
})

test('ý a) b) nằm trong câu đánh số không làm lệch số câu sau', () => {
  const md = latexToMarkdown(
    [
      String.raw`\begin{enumerate}[label=\textbf{Câu \arabic*.},leftmargin=4em]`,
      String.raw`\item Cho $f$.`,
      String.raw`\begin{enumerate}[label=\alph*)]\item Ý một. \item Ý hai.\end{enumerate}`,
      String.raw`\item Cho $g$.`,
      String.raw`\end{enumerate}`,
    ].join('\n'),
  )
  assert.match(md, /1\. Cho \$f\$\.\s*\n\na\) Ý một\.\s*\n\nb\) Ý hai\.\s*\n\n2\. Cho \$g\$\./)
})

test('danh sách có resume đếm tiếp số câu của danh sách trước', () => {
  const md = latexToMarkdown(
    [
      String.raw`\begin{enumerate}[label=\textbf{Câu \arabic*.}]\item Một.`,
      String.raw`\begin{itemize}\item gạch\end{itemize}`,
      String.raw`\item Hai.\end{enumerate}`,
      'Phần II.',
      String.raw`\begin{enumerate}[label=\textbf{Câu \arabic*.},resume]\item Ba.`,
      String.raw`\begin{enumerate}[label=\alph*)]\item ý.\end{enumerate}\end{enumerate}`,
      'Phần III.',
      String.raw`\begin{enumerate}[label=\textbf{Câu \arabic*.},resume]\item Bốn.\end{enumerate}`,
      String.raw`\begin{enumerate}\item Lại từ đầu.\end{enumerate}`,
    ].join('\n'),
  )
  assert.deepEqual(md.match(/^\d+\. .*$/gm)?.map(line => line.trim()), ['1. Một.', '2. Hai.', '3. Ba.', '4. Bốn.', '1. Lại từ đầu.'])
})
