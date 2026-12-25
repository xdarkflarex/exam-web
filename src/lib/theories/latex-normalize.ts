/**
 * Normalization helpers for LaTeX snippets that are rendered inside Markdown/MathJax.
 *
 * The browser renderer is not a full LaTeX engine. In particular, MathJax does not
 * handle text-mode `tabular` reliably, and a stray `\hline` outside an `array`
 * produces "Misplaced \hline". These helpers convert common table environments
 * into Markdown tables and remove unsupported rule commands outside protected
 * math/code blocks.
 */

const PROTECTED_PREFIX = '%%LATEX_NORMALIZE_PROTECTED_'

function protect(text: string, regex: RegExp, store: string[]) {
  return text.replace(regex, (match) => {
    const token = `${PROTECTED_PREFIX}${store.length}%%`
    store.push(match)
    return token
  })
}

/**
 * Khôi phục các đoạn đã giấu.
 *
 * Bắt buộc dùng HÀM thay thế. Nếu truyền chuỗi, `String.replace` coi `$$`,
 * `$&`, "$`", "$'" là ký hiệu đặc biệt — mà nội dung LaTeX thì đầy dấu `$`.
 * Chính lỗi này từng biến mọi `$$...$$` thành `$...$`.
 */
function restore(text: string, store: string[]) {
  if (!store.length) return text
  return text.replace(
    new RegExp(`${PROTECTED_PREFIX}(\\d+)%%`, 'g'),
    (match, index: string) => store[Number(index)] ?? match,
  )
}

/**
 * Môi trường công thức nằm trong ô bảng. `\\` và `&` ở đây là của công thức, không phải
 * dấu xuống hàng hay ngăn ô của bảng: hệ `cases` trong một ô từng bị chẻ thành hai hàng.
 *
 * Mã giấu mang tên riêng: ô bảng có thể đang chứa sẵn `%%PROTECTED_n%%` của nơi gọi (hình
 * TikZ, khối mã), dùng chung tên thì lúc khôi phục sẽ lấy nhầm công thức thay cho hình.
 */
const MATH_ENV_IN_CELL = /\\begin\{(cases|aligned|array|[pbvBV]?matrix)\}[\s\S]*?\\end\{\1\}/g

function splitLatexGrid(body: string): string[][] {
  const mathBlocks: string[] = []
  const hidden = body.replace(MATH_ENV_IN_CELL, match => `%%MATHCELL_${mathBlocks.push(match) - 1}%%`)
  return splitLatexRows(hidden).map(row => row
    .split(/(?<!\\)&/g)
    .map(cell => cell.replace(/%%MATHCELL_(\d+)%%/g, (_match, index: string) => mathBlocks[Number(index)])))
}

function splitLatexRows(body: string) {
  return body
    .replace(/\\(?:toprule|midrule|bottomrule|hline)\b/g, '\n')
    .replace(/\\cline\{[^}]*\}/g, '\n')
    .split(/\\\\(?:\[[^\]]*\])?/g)
    .map(row => row.trim())
    .filter(Boolean)
}

/**
 * Tách thân một môi trường bảng thành lưới ô, KHÔNG dọn dẹp gì thêm.
 *
 * Dùng cho những bảng không dựng được thành bảng Markdown (ví dụ có hình TikZ
 * trong ô) — bên gọi tự quyết định trình bày.
 */
export function splitLatexTableBody(body: string): string[][] {
  return splitLatexGrid(body)
    .map(row => row.map(cell => cell.trim()))
    .filter(row => row.some(Boolean))
}

function cleanupTableCell(cell: string) {
  return cell
    .replace(/\\multicolumn\{[^}]*\}\{[^}]*\}\{([^{}]*)\}/g, '$1')
    .replace(/\\multirow\{[^}]*\}\{[^}]*\}\{([^{}]*)\}/g, '$1')
    .replace(/\\(?:toprule|midrule|bottomrule|hline)\b/g, '')
    .replace(/\\cline\{[^}]*\}/g, '')
    .replace(/\\displaystyle\b/g, '')
    // Ô bảng Markdown không xuống dòng được; `;` tách hai ý mà không dính liền.
    .replace(/([.;:,]?)\s*\\newline\b\s*/g, (_match, mark: string) => `${mark || ';'} `)
    .replace(/\\textbf\{([^{}]*)\}/g, '**$1**')
    .replace(/\\textit\{([^{}]*)\}/g, '*$1*')
    .replace(/\\quad|\\qquad/g, ' ')
    .replace(/\\,/g, ' ')
    .replace(/\\;/g, ' ')
    .replace(/\|/g, '\\|')
    .replace(/\s+/g, ' ')
    .trim()
}

function padRow(row: string[], length: number) {
  return [...row, ...Array.from({ length: Math.max(0, length - row.length) }, () => '')]
}

function rowsToMarkdownTable(rows: string[][]) {
  if (!rows.length) return ''

  const width = Math.max(...rows.map(row => row.length), 1)
  const normalizedRows = rows.map(row => padRow(row, width))
  const header = normalizedRows[0]
  const body = normalizedRows.slice(1)

  if (normalizedRows.length === 1) {
    body.push(Array.from({ length: width }, () => ''))
  }

  const line = (row: string[]) => `| ${row.map(cell => cell || ' ').join(' | ')} |`
  return [
    '',
    line(header),
    line(Array.from({ length: width }, () => '---')),
    ...body.map(line),
    '',
  ].join('\n')
}

/**
 * `\begin{tabular}` + đối số vị trí + khai báo cột.
 *
 * Khai báo cột chịu được hai mức ngoặc lồng: `{|p{0.40\textwidth}|p{0.24\textwidth}|}`
 * và `{@{}p{0.48\linewidth}@{\hspace{0.02\linewidth}}p{0.48\linewidth}@{}}` đều là kiểu
 * soạn có thật trong bộ bài, mẫu `\{[^{}]*\}` cũ trượt hoàn toàn.
 */
export const TABULAR_ENV_REGEX =
  /\\begin\{(tabular\*?|tabularx|longtable)\}(?:\[[^\]]*\])?(?:\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}){1,3}([\s\S]*?)\\end\{\1\}/g

function convertTabularToMarkdown(text: string) {
  return text.replace(
    new RegExp(TABULAR_ENV_REGEX.source, 'g'),
    (_match, _env, body) => {
      const rows = splitLatexGrid(body).map(row => row.map(cleanupTableCell)).filter(row => row.some(Boolean))
      return rowsToMarkdownTable(rows)
    },
  )
}

/**
 * Gỡ `\hline` đứng ngoài bảng. `store` phải là CHÍNH kho của nơi gọi: dùng kho riêng thì mã giấu
 * lại đếm từ 0, trùng với mã của khối hình đã giấu trước đó, và lúc khôi phục công thức thế
 * chỗ cho hình. Ngày 2026-12-25 đo được 20 hình của 9 bài mất vì lỗi này.
 */
function stripUnsafeRuleCommands(text: string, store: string[]) {
  return protect(text, /\\begin\{(array|aligned)\}[\s\S]*?\\end\{\1\}/g, store)
    .replace(/\\(?:toprule|midrule|bottomrule|hline)\b/g, '')
    .replace(/\\cline\{[^}]*\}/g, '')
}

export function normalizeLatexTablesForMarkdown(input: string) {
  if (!input) return ''

  const protectedBlocks: string[] = []
  let value = input

  value = protect(value, /```[\s\S]*?```/g, protectedBlocks)
  value = convertTabularToMarkdown(value)
  value = stripUnsafeRuleCommands(value, protectedBlocks)

  return restore(value, protectedBlocks)
}
