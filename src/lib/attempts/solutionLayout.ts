/**
 * Tách lời giải (chuỗi Markdown + LaTeX trong `questions.solution`) thành các
 * phần có tên và các bước, để trang kết quả trình bày theo bố cục thay vì in
 * một khối chữ.
 *
 * VÌ SAO CẦN. Đo trên ngân hàng ngày 2026-12-15 (3 371 câu có lời giải):
 *
 *   - 1 725 câu theo khuôn năm phần `**Phân tích đề.**`, `**Kiến thức cần
 *     nhớ.**`, `**Lời giải chi tiết.**`, `**Kết luận.**`, `**Nhận xét.**`;
 *     bên trong là `*Bước 1.*` hoặc `*Ý a)*`. In nguyên khối thì năm tiêu đề
 *     chỉ là năm chữ đậm lẫn giữa các đoạn, không mắt nào bám được.
 *   - ~800 câu kiểu cũ, mỗi ý một dòng, ngăn bằng MỘT dấu xuống dòng. Markdown
 *     (và cả nhánh chữ thường của `MathContent`) gộp các dòng đó thành một
 *     đoạn: "a) Sai. Tập xác định ... b) Sai. Hàm số ..." dính liền một mạch.
 *   - Vài chục câu dùng biến thể: `**Phân tích đề bài:**`, `**Kiến thức cần
 *     dùng**`, `**Bước 1: Tìm tập xác định**`, `**Lưu ý:**`...
 *
 * Module thuần (không React) để test được bằng `node --test`.
 */

export type SolutionSectionKind = 'intro' | 'analysis' | 'knowledge' | 'solution' | 'conclusion' | 'remark'

export type SolutionBlock =
  | { kind: 'text'; markdown: string }
  /** Một bước/ý: nhãn đứng riêng ("Bước 1", "a)"), nội dung là Markdown. */
  | { kind: 'step'; label: string; markdown: string }

export interface SolutionSection {
  kind: SolutionSectionKind
  /** Tiêu đề hiển thị, đã chuẩn hoá ("Lời giải chi tiết"); rỗng với `intro`. */
  title: string
  blocks: SolutionBlock[]
}

/*
  Tiêu đề phần nhận theo danh sách đóng, không theo mẫu "chữ đậm đầu dòng":
  `**Đáp án đúng: A**` hay `**Tiêu chí chấm:**` cũng là chữ đậm đầu dòng nhưng
  không phải tên phần. Nhận nhầm thì một câu văn bị nhấc lên làm tiêu đề; bỏ
  sót thì nó vẫn hiện như chữ đậm bình thường — sai kiểu sau rẻ hơn.
*/
const SECTION_TITLES: Array<{ kind: Exclude<SolutionSectionKind, 'intro'>; title: string; pattern: RegExp }> = [
  { kind: 'analysis', title: 'Phân tích đề', pattern: /^phân tích(?: đề(?: bài)?)?$/ },
  { kind: 'knowledge', title: 'Kiến thức cần nhớ', pattern: /^kiến thức(?: cần (?:nhớ|dùng))?$/ },
  { kind: 'solution', title: 'Lời giải chi tiết', pattern: /^lời giải(?: chi tiết)?$/ },
  { kind: 'conclusion', title: 'Kết luận', pattern: /^kết luận$/ },
  { kind: 'remark', title: 'Nhận xét', pattern: /^nhận xét$/ },
  { kind: 'remark', title: 'Lưu ý', pattern: /^(?:lưu ý(?: quan trọng)?|nhấn mạnh)$/ },
]

/** `**Tên phần.**`, `**Tên phần:**`, `**Tên phần**` ở đầu đoạn, phần còn lại của dòng là nội dung. */
const SECTION_HEAD = /^\*\*([^*\n]{2,40}?)[.:]?\*\*[.:]?[ \t]*/

function matchSection(chunk: string): { kind: Exclude<SolutionSectionKind, 'intro'>; title: string; rest: string } | null {
  const head = SECTION_HEAD.exec(chunk)
  if (!head) return null
  const name = head[1].trim().replace(/[.:]$/, '').toLocaleLowerCase('vi')
  const found = SECTION_TITLES.find((entry) => entry.pattern.test(name))
  if (!found) return null
  return { kind: found.kind, title: found.title, rest: chunk.slice(head[0].length).trim() }
}

/*
  Nhãn bước ở đầu đoạn:
    *Bước 1.* ...            *Bước 1. Tại $x=-3$.* ...      **Bước 2: Tính đạo hàm** ...
    *Ý a)* ...               **Ý b)** ...                   a) Sai.   (kiểu cũ)
  Phần chữ sau số bước (nếu có) là tên bước, giữ lại thành chữ đậm.
*/
const STEP_BUOC = /^(\*{1,2})Bước\s*(\d+)\s*[.:]?\s*([^*\n]*?)\s*\1[ \t]*/
const STEP_Y = /^(\*{1,2})Ý\s*([a-d])\)?\s*\1[ \t]*/
const STEP_LEGACY = /^([a-d])\)[ \t]+(?=\S)/

function matchStep(chunk: string): { label: string; markdown: string } | null {
  let m = STEP_BUOC.exec(chunk)
  if (m) {
    const title = m[3].trim()
    const rest = chunk.slice(m[0].length).trim()
    const body = title ? `**${title}**${rest ? ` ${rest}` : ''}` : rest
    return { label: `Bước ${m[2]}`, markdown: body }
  }
  m = STEP_Y.exec(chunk)
  if (m) return { label: `${m[2]})`, markdown: chunk.slice(m[0].length).trim() }
  m = STEP_LEGACY.exec(chunk)
  if (m) return { label: `${m[1]})`, markdown: chunk.slice(m[0].length).trim() }
  return null
}

const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/
const TABLE_ROW = /^\s*\|/

/** Số lần một mẫu xuất hiện trong dòng. */
function count(line: string, pattern: RegExp): number {
  return line.match(pattern)?.length ?? 0
}

/**
 * Chia lời giải thành các đoạn. Một dòng mới mở đoạn mới, trừ khi nó còn
 * thuộc về dòng trước:
 *   - đang ở giữa công thức nhiều dòng (`$$…$$`, `\[…\]`, `$…$` vắt dòng) hoặc
 *     giữa `\begin{…}…\end{…}` — tách ra là MathJax nhận hai nửa công thức;
 *   - dòng bảng tiếp dòng bảng, mục danh sách tiếp mục danh sách (hoặc dòng
 *     thụt lề dưới một mục) — Markdown cần chúng liền nhau.
 * Dòng trống luôn kết thúc đoạn (trừ khi đang trong công thức).
 */
export function splitSolutionChunks(text: string): string[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const chunks: string[] = []
  let current: string[] = []
  let displayDollar = false
  let displayBracket = false
  let inlineDollar = false
  let envDepth = 0
  let prev = ''

  const flush = () => {
    const chunk = current.join('\n').trim()
    if (chunk) chunks.push(chunk)
    current = []
  }

  for (const line of lines) {
    const protectedContext = displayDollar || displayBracket || inlineDollar || envDepth > 0

    if (!protectedContext) {
      if (line.trim() === '') {
        flush()
        prev = ''
        continue
      }
      const continues =
        current.length > 0 &&
        ((TABLE_ROW.test(line) && TABLE_ROW.test(prev)) ||
          (LIST_ITEM.test(line) && LIST_ITEM.test(current[0])) ||
          (/^\s{2,}\S/.test(line) && LIST_ITEM.test(current[0])))
      /*
        Kiểu cũ "+ ý chính" rồi dòng giải thích ngay dưới, không thụt lề: dòng
        đó thuộc về gạch đầu dòng. Giữ trong cùng mục nhưng xuống dòng thật
        (hai dấu cách cuối dòng = ngắt dòng Markdown). Không áp cho `-`/`*`:
        ở khuôn mới danh sách `-` đứng cuối phần, dòng sau nó là đoạn khác.
      */
      const plusContinuation =
        current.length > 0 &&
        /^\s*\+\s/.test(current[0]) &&
        !LIST_ITEM.test(line) &&
        !STEP_LEGACY.test(line) &&
        !SECTION_HEAD.test(line) &&
        !TABLE_ROW.test(line)
      if (plusContinuation) {
        current[current.length - 1] = `${current[current.length - 1].trimEnd()}  `
      } else if (!continues) {
        flush()
      }
    }
    current.push(line)
    prev = line

    // Cập nhật trạng thái công thức SAU khi đã xếp dòng. Bỏ `\\` trước (xuống
    // dòng LaTeX, kể cả `\\[2pt]` — chứa `\[` nhưng không mở công thức) và
    // `\$` (dấu đô la thật).
    const bare = line.replace(/\\\\/g, '').replace(/\\\$/g, '')
    if (count(bare, /\$\$/g) % 2 === 1) displayDollar = !displayDollar
    if (!displayDollar && count(bare.replace(/\$\$/g, ''), /\$/g) % 2 === 1) inlineDollar = !inlineDollar
    const opens = count(bare, /\\\[/g)
    const closes = count(bare, /\\\]/g)
    if (displayBracket ? closes > opens : opens > closes) displayBracket = !displayBracket
    envDepth = Math.max(0, envDepth + count(line, /\\begin\{/g) - count(line, /\\end\{/g))
  }
  flush()
  return chunks
}

/**
 * Dựng bố cục lời giải.
 *
 * Trả về một danh sách phần. Lời giải không có tiêu đề phần nào vẫn ra đúng
 * một phần `intro` — bên gọi không cần nhánh riêng cho kiểu cũ, các ý `a)`,
 * `b)` vẫn được tách thành bước.
 *
 * Đoạn văn đứng SAU một bước (không mở bằng nhãn) được gộp vào bước đó, đến
 * khi gặp bước kế hoặc phần kế: kiểu cũ viết "a) Sai." rồi lý do ở dòng dưới,
 * tách lý do ra khỏi ý của nó là sai nghĩa.
 */
export function parseSolutionLayout(text: string | null | undefined): SolutionSection[] {
  if (!text || !text.trim()) return []

  const sections: SolutionSection[] = []
  let section: SolutionSection = { kind: 'intro', title: '', blocks: [] }

  const pushSection = () => {
    if (section.blocks.length > 0 || section.kind !== 'intro') sections.push(section)
  }

  const addChunk = (chunk: string) => {
    if (!chunk) return
    /*
      Bước chỉ có nghĩa trong phần lời giải (hoặc lời giải kiểu cũ không chia
      phần). "**Kết luận.** a) Đúng, b) Sai." mà nhận "a)" làm nhãn thì cả câu
      kết luận bị cắt đôi.
    */
    const step = section.kind === 'solution' || section.kind === 'intro' ? matchStep(chunk) : null
    if (step) {
      section.blocks.push({ kind: 'step', ...step })
      return
    }
    const last = section.blocks[section.blocks.length - 1]
    if (last?.kind === 'step') {
      last.markdown = last.markdown ? `${last.markdown}\n\n${chunk}` : chunk
      return
    }
    section.blocks.push({ kind: 'text', markdown: chunk })
  }

  for (const chunk of splitSolutionChunks(text)) {
    const head = matchSection(chunk)
    if (head) {
      pushSection()
      section = { kind: head.kind, title: head.title, blocks: [] }
      addChunk(head.rest)
      continue
    }
    addChunk(chunk)
  }
  pushSection()

  // Một phần có tên mà trống (ví dụ `**Nhận xét.**` không có gì theo sau) thì bỏ.
  return sections.filter((entry) => entry.blocks.length > 0)
}
