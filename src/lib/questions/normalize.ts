/**
 * Chuẩn hoá nội dung câu hỏi Toán viết bằng LaTeX.
 *
 * Dùng cho phân loại theo luật và để soát phương án lặp trong cùng một câu
 * (`audit-rules.ts`). Chuỗi thô thì không so được: cùng một nội dung gõ hai lần
 * trong LaTeX gần như luôn khác nhau vài ký tự. Bộ dò câu trùng có bộ chuẩn hoá
 * riêng, kỹ hơn, ở `duplicates/canon.ts`.
 *
 * KHÔNG dùng cho chấm điểm hay so khớp đáp án. Chuẩn hoá ở đây cố ý làm MẤT
 * thông tin (bỏ khoảng trắng, gộp `\dfrac` với `\frac`), nên dùng nó để kết
 * luận "học sinh trả lời đúng" là sai mục đích.
 */

/**
 * Tiền tố đánh số câu do người soạn gõ tay hoặc do bộ nhập đề sinh ra.
 * Phải cắt, nếu không cùng một câu đứng ở vị trí khác nhau trong hai đề sẽ
 * không bao giờ khớp.
 */
const QUESTION_PREFIX = /^\s*(câu|bài|question|c)\s*\d+\s*[:.)\-–]?\s*/i

/** Lệnh chỉ điều chỉnh khoảng cách hiển thị, không mang nghĩa toán học. */
const SPACING_COMMANDS = /\\(?:,|;|:|!|quad|qquad|hspace\{[^}]*\}|vspace\{[^}]*\})/g

/**
 * Cặp lệnh đồng nghĩa. Người soạn dùng lẫn lộn, nên phải quy về một dạng —
 * nếu không thì `\dfrac` và `\frac` của cùng một câu bị coi là hai câu khác.
 */
const SYNONYMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\\dfrac|\\tfrac/g, '\\frac'],
  [/\\geqslant/g, '\\geq'],
  [/\\leqslant/g, '\\leq'],
  [/\\ge\b/g, '\\geq'],
  [/\\le\b/g, '\\leq'],
  [/\\ne\b/g, '\\neq'],
  [/\\to\b/g, '\\rightarrow'],
  [/\\cdot|\\times/g, '*'],
  [/\\lbrace/g, '{'],
  [/\\rbrace/g, '}'],
]

/**
 * Chuẩn hoá một nội dung câu hỏi về dạng so sánh được.
 *
 * Thứ tự các bước có ý nghĩa: cắt tiền tố TRƯỚC khi bỏ dấu câu, vì "Câu 1:"
 * cần dấu hai chấm để nhận ra; gộp khoảng trắng SAU CÙNG, vì các bước trên đều
 * sinh thêm khoảng trắng.
 */
export function normalizeQuestion(raw: string): string {
  if (!raw) return ''

  let text = raw.normalize('NFC')

  // HTML thường lẫn vào khi nhập từ Word.
  text = text.replace(/<[^>]+>/g, ' ')
  text = text.replace(/&nbsp;/gi, ' ')

  text = text.replace(QUESTION_PREFIX, '')

  // Dấu phân định công thức không mang nghĩa; nội dung bên trong mới có.
  text = text.replace(/\$\$?|\\\(|\\\)|\\\[|\\\]/g, ' ')

  // `\left(` và `(` vẽ ra khác nhau nhưng là cùng một dấu ngoặc.
  text = text.replace(/\\left|\\right|\\big[lr]?|\\Big[lr]?/g, '')

  text = text.replace(SPACING_COMMANDS, ' ')
  for (const [pattern, replacement] of SYNONYMS) {
    text = text.replace(pattern, replacement)
  }

  // Ngoặc nhóm của LaTeX: `x^{2}` và `x^2` là một.
  text = text.replace(/[{}]/g, '')

  text = text.toLowerCase()

  // Bỏ dấu câu ở mức ký tự, giữ lại ký hiệu toán học có nghĩa.
  text = text.replace(/[.,;:!?"'`]/g, ' ')

  return text.replace(/\s+/g, ' ').trim()
}

/**
 * Khoá dùng để SO SÁNH hai câu — bỏ luôn mọi khoảng trắng.
 *
 * `normalizeQuestion` giữ khoảng trắng vì kết quả của nó còn để người đọc.
 * Nhưng để so trùng thì khoảng trắng là nhiễu thuần tuý: cùng một công thức gõ
 * `f(x) = x^2 + 1` và `f(x)=x^2+1` là một câu, mà so chuỗi thì ra hai. Người
 * soạn không hề gõ nhất quán khoảng trắng quanh `=` và `+`, nên đây là nguồn
 * âm-tính-giả lớn nhất nếu bỏ qua.
 */
export function compareKey(raw: string): string {
  return normalizeQuestion(raw).replace(/\s+/g, '')
}
