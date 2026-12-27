/**
 * Đọc hình của câu hỏi từ mã TikZ.
 *
 * Bảng biến thiên viết bằng `tkz-tab` là dữ liệu có cấu trúc: đọc được mốc, dấu
 * và giá trị, nên kết luận chắc chắn được hai bảng giống hay khác. Hình vẽ tự do
 * thì chỉ lấy được các nhãn; vẽ lại cùng một hình thường ra mã khác hẳn, nên
 * không giống mã không có nghĩa là khác hình. Khi đó kết quả là "phải nhìn".
 */

import { canon, tight } from './canon.ts'

/** Hình của một câu. */
export interface Figure {
  /** Mã bỏ chú thích và khoảng trắng; rỗng khi câu chỉ có ảnh dựng sẵn. */
  code: string
  /** Địa chỉ ảnh dựng sẵn, dùng khi không có mã. */
  image: string
  table: VariationTable | null
  /** Các con số và nhãn đặc trưng trong hình, đã xếp thứ tự. */
  labels: string[]
}

export interface VariationTable {
  /** Các mốc trên hàng đầu. */
  head: string
  /** Hàng dấu của đạo hàm. */
  signs: string
  /** Hàng giá trị của hàm số. */
  values: string
}

/**
 * - `none`: cả hai câu không có hình và đề không nhắc tới hình
 * - `same`: chắc chắn cùng hình
 * - `different`: chắc chắn khác hình
 * - `one`: chỉ một câu có hình
 * - `look`: máy không kết luận được, phải nhìn
 */
export type FigureComparison = 'none' | 'same' | 'different' | 'one' | 'look'

/** Nhãn trục, tên hàm, tên đồ thị: hình nào cũng có. */
const COMMON_LABEL = /^(x|t|n|y|y'|y''|f|f'|f''|fx|f'x|f''x|gx|g'x|hx|h'x|o|c|d|\(c\)|p|a|b)$/

function clean(label: string): string {
  return tight(canon(label.replace(/[{}$]/g, ' '))).replace(/^\+(?=infty)/, '')
}

/** Đọc các tham số `{a}{b}` đứng liền sau một lệnh, bỏ qua `[tuỳ chọn]`, có cân ngoặc. */
function readArguments(source: string, from: number): string[] {
  const values: string[] = []
  let at = from
  while (at < source.length) {
    while (/\s/.test(source[at] ?? '')) at++
    if (source[at] === '[') {
      const close = source.indexOf(']', at)
      if (close < 0) break
      at = close + 1
      continue
    }
    if (source[at] !== '{') break
    let depth = 0
    let end = at
    for (; end < source.length; end++) {
      if (source[end] === '{') depth++
      else if (source[end] === '}' && --depth === 0) break
    }
    values.push(source.slice(at + 1, end))
    at = end + 1
  }
  return values
}

/** Tách theo dấu phân cách, trừ khi nó nằm trong `{...}` hay `$...$`. */
function splitOutside(text: string, separator: string): string[] {
  const parts: string[] = []
  let depth = 0
  let inMath = false
  let current = ''
  for (const char of text) {
    if (char === '{') depth++
    else if (char === '}') depth--
    else if (char === '$') inMath = !inMath
    if (char === separator && depth === 0 && !inMath) {
      parts.push(current)
      current = ''
    } else current += char
  }
  parts.push(current)
  return parts
}

function lines(source: string, command: RegExp): string[] {
  return [...source.matchAll(command)].map(
    (match) => readArguments(source, (match.index ?? 0) + match[0].length)[0] ?? ''
  )
}

/** Một ô của hàng dấu. `z` và `t` là hai cách viết số 0 của tkz-tab. */
function readSign(cell: string): string {
  const bare = cell.replace(/[\s${}]/g, '')
  if (bare === '+' || bare === '-') return bare
  const value = clean(cell)
  return value === 'z' || value === 't' ? '0' : value
}

/** Đọc bảng `tkz-tab`. Hai bảng trong một hình thì không đọc, để người nhìn. */
function readVariationTable(source: string): { table: VariationTable; labels: string[] } | null {
  const start = source.indexOf('\\tkzTabInit')
  if (start < 0 || source.includes('\\tkzTabInit', start + 5)) return null

  const head = splitOutside(readArguments(source, start + '\\tkzTabInit'.length)[1] ?? '', ',').map(clean)
  const labels = [...head]

  const signs = lines(source, /\\tkzTabLine(?![a-z])/gi).map((line) =>
    splitOutside(line, ',').map(readSign).join(',').replace(/^,+|,+$/g, '')
  )
  const values = lines(source, /\\tkzTabVar(?![a-z])/gi).map((line) =>
    splitOutside(line, ',')
      .map((cell) => {
        const [position, ...rest] = splitOutside(cell, '/')
        const numbers = rest.map(clean).filter(Boolean)
        labels.push(...numbers)
        return [position.replace(/\s/g, ''), ...numbers].join('/')
      })
      .join(',')
  )
  const table = { head: head.join(','), signs: signs.join('|'), values: values.join('|') }
  // Bảng rỗng thì không có gì để so: hai bảng rỗng không phải hai bảng giống nhau.
  return table.head || table.signs || table.values ? { table, labels } : null
}

/** Nhãn của hình vẽ tự do: chữ trong `$...$` và danh sách nhãn trục của `\foreach`. */
function readLabels(source: string): string[] {
  const labels = [...source.matchAll(/\$([^$]*)\$/g)].map((match) => clean(match[1]))
  if (source.includes('\\tkzTabInit')) return labels
  for (const match of source.matchAll(/\\foreach\s*\\\w+(?:\/\\\w+)*\s*in\s*\{([^}]*)\}/g)) {
    if (match[1].includes('...')) continue
    for (const item of match[1].split(',')) labels.push(clean(item.slice(item.lastIndexOf('/') + 1)))
  }
  return labels
}

export function readFigure(
  tikz: string | null | undefined,
  image?: string | null
): Figure | null {
  const source = String(tikz ?? '').replace(/(^|[^\\])%.*$/gm, '$1')
  if (!source.trim()) {
    const url = String(image ?? '').trim()
    return url ? { code: '', image: url, table: null, labels: [] } : null
  }
  const read = readVariationTable(source)
  const labels = (read?.labels ?? readLabels(source))
    .filter((label) => label !== '' && label !== '0' && label !== '+' && label !== '-')
    .filter((label) => !COMMON_LABEL.test(label) && !/^\\?[a-z]$/.test(label))
    .sort()
  return {
    code: String(tikz ?? '').replace(/\s+/g, ''),
    image: '',
    table: read?.table ?? null,
    labels,
  }
}

function compareTables(a: VariationTable, b: VariationTable): FigureComparison {
  if (a.head === b.head && a.signs === b.signs && a.values === b.values) return 'same'
  // Một bảng có thể chỉ có hàng dấu hoặc chỉ có hàng giá trị: so phần cả hai cùng có.
  const row = a.values && b.values ? 'values' : a.signs && b.signs ? 'signs' : null
  if (!row) return 'look'
  return a.head === b.head && a[row] === b[row] ? 'same' : 'different'
}

export function compareFigures(a: Figure | null, b: Figure | null): FigureComparison {
  if (!a && !b) return 'none'
  if (!a || !b) return 'one'
  if (a.code && b.code) {
    if (a.code === b.code) return 'same'
    if (a.table && b.table) return compareTables(a.table, b.table)
    // Bốn nhãn đặc trưng trở lên mà trùng hết thì là một hình vẽ lại.
    return a.labels.length >= 4 && a.labels.join(' ') === b.labels.join(' ') ? 'same' : 'look'
  }
  return a.image !== '' && a.image === b.image ? 'same' : 'look'
}
