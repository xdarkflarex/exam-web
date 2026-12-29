/**
 * Chuẩn hoá đề và phương án để so trùng, KHÔNG đổi nghĩa toán.
 *
 * Khác `../normalize.ts`: file đó bỏ hết ngoặc và hạ chữ hoa, nên `F(x)` với
 * `f(x)`, `[-3;3]` với `(-3;3)` ra cùng một chuỗi. Phần phân loại sống được với
 * chuyện đó, còn dò trùng thì không: gộp nhầm hai phương án khác nhau là coi hai
 * câu khác nhau là một. Đừng sửa `normalize.ts` cho giống file này, vì
 * `audit-rules.ts` và `classify.ts` đang dựa vào cách cũ.
 *
 * Mỗi bước dưới đây ứng với một nguyên nhân bỏ sót đo được trên kho thật, và thứ
 * tự các bước có ý nghĩa. Sửa một bước thì chạy lại
 * `npm run questions:duplicates:check`; phép tự kiểm trong đó bắt được trường hợp
 * chuẩn hoá quá tay.
 *
 * Cả thư mục này thuần: không đụng database, mạng, hay API riêng của Node, vì nó
 * còn chạy trong question-bank (Tauri).
 */

type Rewrite = readonly [RegExp, string]

function rewriteAll(text: string, rules: readonly Rewrite[]): string {
  let out = text
  for (const [pattern, replacement] of rules) out = out.replace(pattern, replacement)
  return out
}

// ---------------------------------------------------------------------------
// Nguồn đề ở đầu câu
// ---------------------------------------------------------------------------

/** Một ngoặc ở đầu câu chỉ là nguồn đề khi có một trong các từ này. */
const SOURCE_WORDS =
  /(sở|thpt|thcs|chuyên|cụm|liên trường|trường|đề|mã|hsg|hsa|tsa|đgnl|đgtd|đhsp|đh |ck1|ck2|gk1|gk2|kscl|khảo sát|minh họa|tham khảo|tn |tốt nghiệp|bộ gd|bgd|nbv|năm|điểm|20\d\d|câu|mức độ)/i

const QUESTION_LABEL = /^\s*(?:câu|bài|question)\s*\d+\s*[:.)\-–]?\s*/i
const LEADING_BRACKET = /^\s*[([]((?:[^()[\]]|\([^()]*\))*)[)\]]\s*[.:\-–]?\s*/

/**
 * Bỏ "Câu 12:" và "(Sở Hà Nội - Lần 2 - 2026)" ở đầu câu.
 *
 * Hơn nửa số câu trong kho mang nguồn đề ở đầu. Cùng một câu lấy từ hai đề thì
 * phần này khác nhau, nên phải cắt trước khi so. Ngoặc chứa công thức thì giữ
 * lại: đó là nội dung câu hỏi.
 */
export function stripSource(raw: string | null | undefined): string {
  let text = String(raw ?? '')
    .normalize('NFC')
    .replace(/^[\s*_#>-]+/, '')
  for (let round = 0; round < 4; round++) {
    const label = QUESTION_LABEL.exec(text)
    const bracket = label ? null : LEADING_BRACKET.exec(text)
    const isSource = bracket !== null && !bracket[1].includes('$') && SOURCE_WORDS.test(bracket[1])
    const cut = label ?? (isSource ? bracket : null)
    if (!cut) break
    text = text.slice(cut[0].length).replace(/^[\s*_]+/, '')
  }
  return text
}

// ---------------------------------------------------------------------------
// Bảng quy về một cách viết
// ---------------------------------------------------------------------------

const UNICODE_MATH: Readonly<Record<string, string>> = {
  '−': '-', '–': '-', '—': '-',
  '≤': '\\leq ', '≥': '\\geq ', '≠': '\\neq ', '∞': '\\infty ',
  π: '\\pi ', α: '\\alpha ', β: '\\beta ',
  '∈': '\\in ', '⊥': '\\perp ', '∩': '\\cap ', '∪': '\\cup ', '⊂': '\\subset ', '∅': '\\varnothing ',
  '×': '*', '·': '*', '°': '\\deg ', '√': '\\sqrt ', '∫': '\\int ',
  '“': '"', '”': '"', '’': "'", '‘': "'", '…': '...',
  '⇔': '\\leftrightarrow ', '⇒': '\\rightarrow ', '→': '\\rightarrow ', '′': "'",
}
const UNICODE_MATH_PATTERN = new RegExp(`[${Object.keys(UNICODE_MATH).join('')}]`, 'g')

/** "toạ độ" và "tọa độ" là một chữ gõ theo hai kiểu bỏ dấu. */
const TONE_PLACEMENT: Readonly<Record<string, string>> = {
  oà: 'òa', oá: 'óa', oả: 'ỏa', oã: 'õa', oạ: 'ọa',
  oè: 'òe', oé: 'óe', oẻ: 'ỏe', oẽ: 'õe', oẹ: 'ọe',
  uỳ: 'ùy', uý: 'úy', uỷ: 'ủy', uỹ: 'ũy', uỵ: 'ụy',
}

const SPELLED_NUMBERS: Readonly<Record<string, string>> = {
  hai: '2', ba: '3', bốn: '4', năm: '5', sáu: '6', bảy: '7', tám: '8', chín: '9', mười: '10',
}

/** Bảng số liệu: bỏ khung kẻ, giữ các ô. */
const TABLE_FRAME: readonly Rewrite[] = [
  [/\\begin\{(array|tabular)\}\s*(\[[^\]]*\])?\s*\{[^}]*\}/g, ' '],
  [/\\(begin|end)\{[^}]*\}/g, ' '],
  [/\\hline|\\cline\{[^}]*\}|\\multicolumn\{[^}]*\}\{[^}]*\}/g, ' '],
  [/:?-{3,}:?/g, ' '],
  [/\\\\(\[[^\]]*\])?/g, ' '],
  [/[&|]/g, ' '],
]

/** Lệnh chỉ đổi cách hiển thị: khoảng cách, cỡ ngoặc, kiểu chữ. */
const LAYOUT_COMMANDS: readonly Rewrite[] = [
  [/\\[,;:! ]/g, ' '],
  [/\\(quad|qquad|enspace|thinspace|displaystyle|textstyle|limits|nolimits|left|right|bigl|bigr|biggl|biggr|big|bigg|middle|hfill|noindent|allowbreak)(?![a-zA-Z])/g, ' '],
  [/\\[hv]space\*?\{[^}]*\}|\\label\{[^}]*\}/g, ' '],
  [/\\(text|textrm|textbf|textit|mathrm|mathbf|mathit|mathsf|mathcal|mathbb|operatorname|rm|bf|it|boldsymbol|mbox|hbox|underline|emph)(?![a-zA-Z])\*?/g, ' '],
]

/** Hai lệnh LaTeX vẽ ra cùng một ký hiệu. */
const LATEX_SYNONYMS: readonly Rewrite[] = [
  [/\\overrightarrow(?![a-zA-Z])/g, '\\vec'],
  [/\\(leqslant|le|leq)(?![a-zA-Z])/g, '\\leq'],
  [/\\(geqslant|ge|geq)(?![a-zA-Z])/g, '\\geq'],
  [/\\(ne|neq)(?![a-zA-Z])/g, '\\neq'],
  [/\\(to|rightarrow|longrightarrow|implies)(?![a-zA-Z])/g, '\\rightarrow'],
  [/\\(iff|leftrightarrow|longleftrightarrow)(?![a-zA-Z])/g, '\\leftrightarrow'],
  [/\\(cdot|times)(?![a-zA-Z])/g, '*'],
  [/\\(bot|perp)(?![a-zA-Z])/g, '\\perp'],
  [/\\(widehat|hat|angle)(?![a-zA-Z])/g, '\\goc'],
  [/\\(ldots|dots|cdots|dotsc|dotsb)(?![a-zA-Z])/g, '...'],
  [/\\(backslash|setminus)(?![a-zA-Z])/g, '\\setminus'],
  [/\\(emptyset|varnothing)(?![a-zA-Z])/g, '\\varnothing'],
]

/** `\frac{1}{2}x` và `\frac{x}{2}`, `\frac{3}{4}\pi` và `\frac{3\pi}{4}`: đưa phần đứng sau vào tử. */
const COEFFICIENT_FRACTION =
  /\\frac\s*\{\s*(\d+)\s*\}\s*\{\s*(\d+)\s*\}\s*(\\pi(?![a-zA-Z])|\\(?:sin|cos|tan|cot|ln)\s*\d*[a-z](?![a-zA-Z^])|[a-z](?:\^(?:\{[^{}]*\}|\d))?)/g

/** `10 000`, `10.000`, `10\,000` đều là 10000. `0.125` không phải, vì nhóm đầu không được bắt đầu bằng 0. */
const THOUSANDS =
  /(?<![\d.]|(?<!\\),)([1-9]\d{0,2})((?:(?:\\[,;: ]| |\{\s*\.\s*\}|\.|~)\d{3})+)(?![\d])/g

// ---------------------------------------------------------------------------
// Phần công thức và phần lời văn
// ---------------------------------------------------------------------------

const MATH_SEGMENT = /\$\$[\s\S]+?\$\$|\$[^$]+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]/g

/** Khoảng viết ngoài công thức, như `[2 ; 3,5)` trong bảng số liệu. */
const INTERVAL_IN_TEXT = /([[(])\s*(-?[\d.,{}]+)\s*;\s*(-?[\d.,{}]+)\s*([\])])/g

/**
 * Trong công thức, ngoặc vuông, ngoặc nhọn và dấu giá trị tuyệt đối mang nghĩa.
 * Đổi chúng sang ký hiệu riêng để các bước bỏ dấu câu phía sau không xoá mất.
 */
function protectMathMarks(math: string): string {
  return math
    .replace(/\\begin\{(array|tabular)\}\s*(\[[^\]]*\])?\s*\{[^}]*\}/g, '\\begin{$1}')
    .replace(/\\\\\s*\[[^\]]*(?:pt|em|ex|cm|mm)\s*\]/g, '\\\\ ')
    .replace(/\\(?:text|textrm|textbf|textit|mbox|hbox)\s*\{[^{}]*\}/g, (words) => words.toLowerCase())
    .replace(/\\[lr]brack(?![a-zA-Z])/g, (command) => (command[1] === 'l' ? '[' : ']'))
    .replace(/\[/g, '⟦')
    .replace(/\]/g, '⟧')
    .replace(/\\(?:\{|lbrace(?![a-zA-Z]))/g, '⦃')
    .replace(/\\(?:\}|rbrace(?![a-zA-Z]))/g, '⦄')
    .replace(/\\(?:mid|vert|lvert|rvert)(?![a-zA-Z])|\|/g, 'ǀ')
}

function normalizeProse(prose: string): string {
  return prose
    .toLowerCase()
    .replace(
      INTERVAL_IN_TEXT,
      (_match, open: string, from: string, to: string, close: string) =>
        `${open === '[' ? '⟦' : '('}${from} ; ${to}${close === ']' ? '⟧' : ')'}`
    )
}

/** Lời văn hạ chữ thường, công thức giữ hoa thường: `F(x)` khác `f(x)`. */
function splitProseAndMath(text: string): string {
  let out = ''
  let last = 0
  for (const match of text.matchAll(MATH_SEGMENT)) {
    const start = match.index ?? 0
    const math = match[0]
    out += normalizeProse(text.slice(last, start))
    // `\[ ... \]` phải bóc vỏ trước, nếu không chính dấu ngoặc của vỏ bị tính là ngoặc vuông.
    out += math.startsWith('\\[') ? ` ${protectMathMarks(math.slice(2, -2))} ` : protectMathMarks(math)
    last = start + math.length
  }
  return out + normalizeProse(text.slice(last))
}

// ---------------------------------------------------------------------------
// Chuẩn hoá
// ---------------------------------------------------------------------------

export interface CanonOptions {
  /** Đổi số viết bằng chữ ("hai", "ba mươi") ra chữ số. Mặc định có. */
  spelledNumbers?: boolean
  /** `raw` là phần bên trong công thức, không có dấu `$` bao ngoài. Mặc định không. */
  math?: boolean
}

/** Đoạn dài hơn mức này gần như không lặp lại, nhớ chỉ tốn chỗ. */
const REMEMBER_UP_TO = 200
const REMEMBER_ENTRIES = 20_000

/**
 * Kết quả của các đoạn ngắn đã chuẩn hoá.
 *
 * `$x$`, `$(0;2)$`, `$y=f(x)$` lặp lại hàng nghìn lần trong kho, và mỗi phương án
 * được chuẩn hoá hai lượt: một lần làm khoá, một lần lấy số và từ mang nghĩa.
 */
const remembered = new Map<string, string>()

export function canon(raw: string | null | undefined, options: CanonOptions = {}): string {
  const text = String(raw ?? '')
  if (text.length > REMEMBER_UP_TO) return canonicalize(text, options)

  const key = `${options.math ? 'm' : ''}${options.spelledNumbers === false ? 'n' : ''}|${text}`
  let result = remembered.get(key)
  if (result === undefined) {
    result = canonicalize(text, options)
    if (remembered.size >= REMEMBER_ENTRIES) remembered.clear()
    remembered.set(key, result)
  }
  return result
}

function canonicalize(raw: string, options: CanonOptions): string {
  let text = raw
    .normalize('NFC')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/&nbsp;/g, ' ')

  text = options.math ? protectMathMarks(text) : splitProseAndMath(text)

  text = text
    // `Oxyz` và `oxyz` là một hệ trục.
    .replace(/O(?=xyz?(?![a-zA-Z]))/g, 'o')
    .replace(/\\(?:Delta|triangle)(?![a-zA-Z])/g, '\\tamgiac')
    .replace(/\\(?:L|Longl)eftrightarrow/g, '\\leftrightarrow')
    .replace(/\\(?:R|Longr)ightarrow/g, '\\rightarrow')
    .replace(/\\B(ig[lr]?|igg[lr]?)(?![a-zA-Z])/g, '\\b$1')
    .replace(UNICODE_MATH_PATTERN, (symbol) => UNICODE_MATH[symbol] ?? symbol)
    // "quý" không phải kiểu bỏ dấu của "qúy", nên bỏ qua khi đứng sau chữ q.
    .replace(/(?:o[àáảãạèéẻẽẹ]|u[ỳýỷỹỵ])(?![\p{L}])/gu, (pair, at: number, whole: string) =>
      pair[0] === 'u' && whole[at - 1] === 'q' ? pair : (TONE_PLACEMENT[pair] ?? pair)
    )
    .replace(/v[eé]c\s*-?\s*t[oơ]r?(?![a-zà-ỹ])/g, 'vecto')

  text = rewriteAll(text, TABLE_FRAME)
  text = text.replace(THOUSANDS, (_match, head: string, rest: string) => head + rest.replace(/\D/g, ''))
  text = rewriteAll(text, LAYOUT_COMMANDS)

  text = text
    .replace(/\\[dtc]?frac\s*(\d)\s*(\d)/g, '\\frac{$1}{$2}')
    .replace(/\\sqrt\s*(\d)/g, '\\sqrt{$1}')
    .replace(/\\[dtc]frac(?![a-zA-Z])/g, '\\frac')
    .replace(/(\d)\s*\{\s*,\s*\}\s*(\d)/g, '$1.$2')
    .replace(
      COEFFICIENT_FRACTION,
      (_match, top: string, bottom: string, factor: string) =>
        `\\frac{${top === '1' ? '' : top}${factor}}{${bottom}}`
    )
  text = rewriteAll(text, LATEX_SYNONYMS)

  text = text
    .replace(/\^\s*\{?\s*\\(circ|deg)\s*\}?|\\deg(?![a-zA-Z])/g, ' độ ')
    // "1,2,3" là danh sách; "3,5" là số thập phân; "3, 5" là hai số.
    .replace(/(?<![\d.,])-?\d+(?:,-?\d+){2,}(?![\d])/g, (list) => list.replace(/,/g, ' ; '))
    .replace(/(\d)\s*,\s+(?=-?\d)/g, '$1 ; ')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\\%/g, '%')
    .replace(/\$\$?|\\\(|\\\)|\\\[|\\\]/g, ' ')
    .replace(/[{}*#`~]/g, ' ')
    .replace(/\\([a-zA-Z]+)/g, ' $1 ')
    .replace(/["“”!?:,()[\]]/g, ' ')
    .replace(/\.(?!\d)/g, ' ')

  if (options.spelledNumbers !== false) {
    text = text
      .replace(
        /(?<![\p{L}])(hai|ba|bốn|năm|sáu|bảy|tám|chín) mươi(?![\p{L}])/gu,
        (_match, digit: string) => `${SPELLED_NUMBERS[digit]}0`
      )
      // "năm" đứng một mình thường là năm lịch, nên không đổi thành 5.
      .replace(/(?<![\p{L}])(hai|ba|bốn|sáu|bảy|tám|chín|mười)(?![\p{L}])/gu, (word) => SPELLED_NUMBERS[word])
      .replace(/thứ nhất/g, 'thứ 1')
      .replace(/thứ tư(?![\p{L}])/gu, 'thứ 4')
  }

  return text
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}\-(⟦⦃ǀ]+/u, '')
    .trim()
}

/** Bỏ mọi khoảng trắng, nhưng hai số đứng cạnh nhau vẫn tách bằng `;`. */
export function tight(text: string): string {
  return text
    .replace(/\s*;\s*/g, ';')
    .replace(/(\d)\s+(?=\d)/g, '$1;')
    .replace(/\s+/g, '')
}

/** Mọi con số trong một chuỗi đã chuẩn hoá, giữ dấu âm và số lần lặp. */
export function numbersOf(text: string): string[] {
  return (text.match(/(?:-\s?)?\d+(?:\.\d+)?/g) ?? []).map((value) => value.replace(/\s/, ''))
}

/** Thay mọi con số bằng `#`. Hai câu cùng bộ xương là cùng dạng, khác số. */
export function templateOf(text: string): string {
  return tight(text).replace(/-?\d+(?:\.\d+)?/g, '#')
}

// ---------------------------------------------------------------------------
// Phương án
// ---------------------------------------------------------------------------

/** Nhãn "A." hay "a)" gõ lẫn trong nội dung. Phương án chỉ có mỗi "A." thì đó là nội dung. */
const ANSWER_LABEL = /^[\s*_]*[A-Da-d]\s*[.)][\s*_]*(?=\S)/

/** Khoá một phương án: bỏ nhãn, môi trường cases, "k thuộc Z"; nhiều nghiệm nối bằng `;`. */
function optionKey(raw: string): string {
  const flat = raw
    .replace(ANSWER_LABEL, '')
    .replace(/\\begin\{(cases|array|aligned|matrix)\}(\s*\{[^}]*\})?|\\end\{(cases|array|aligned|matrix)\}/g, ' ')
    .replace(/\\\\/g, ' ; ')
    .replace(/(?<![\p{L}])(hoặc|và)(?![\p{L}])/giu, ' ; ')
    .replace(/;(\s*;)+/g, ';')
  return tight(canon(flat))
    .replace(/^;|;$/g, '')
    .replace(/(?:với|,|;|ǀ)*k(?:in|thuộc)[zZ](⦄?)$/, '$1')
    .replace(/(?:với|,|;)*[cC](?:in|thuộc)[rR]$/, '')
    .replace(/;$/, '')
}

/**
 * Khoá cả bộ phương án.
 *
 * Phải nhìn cả bộ mới biết phần nào là vỏ: khi mọi phương án cùng mở đầu bằng
 * `S=`, `x=` hay `F(x)=` thì phần đó không phân biệt gì, và bản khác của cùng câu
 * thường không viết nó. Chỉ một phương án mở đầu như vậy thì phải giữ.
 */
export function optionKeys(options: ReadonlyArray<string | null | undefined>): string[] {
  let keys = options.map((option) => optionKey(String(option ?? '')))
  if (keys.length === 0) return keys

  const leftSides = keys.map((key) => /^([^=<>]{1,12}=)(?!=)/.exec(key)?.[1])
  const shared = leftSides[0]
  if (shared && leftSides.every((side) => side === shared)) {
    keys = keys.map((key) => key.slice(shared.length).split(`;${shared}`).join(';'))
  }

  if (keys.length > 1) {
    if (keys.every((key) => /^vec[a-z](?:_\d)?=?(?=-?[\d⟦])/.test(key))) {
      // Toạ độ vectơ: "\vec{n}=(1;2;3)" và "(1;2;3)".
      keys = keys.map((key) => key.replace(/^vec[a-z](?:_\d)?=?/, ''))
    } else if (keys.every((key) => /^[A-Z](?:_\d)?=?-?[^;=]{1,14}(;[^;=]{1,14}){1,2}$/.test(key))) {
      // Toạ độ điểm: "M(1;2;3)" và "(1;2;3)".
      keys = keys.map((key) => key.replace(/^[A-Z](?:_\d)?=?/, ''))
    }
  }

  // Tập nghiệm: "{1;2}" và "1;2".
  if (keys.every((key) => /^⦃.*⦄$/.test(key) && !key.slice(1, -1).includes('⦃'))) {
    keys = keys.map((key) => key.slice(1, -1).replace(/;$/, ''))
  }
  return keys
}

/** Khoá một ý của câu Đúng/Sai. Không bỏ vế trái: mỗi ý là một mệnh đề riêng. */
export function statementKey(raw: string | null | undefined): string {
  return tight(canon(String(raw ?? '').replace(ANSWER_LABEL, '')))
}

// ---------------------------------------------------------------------------
// Lời dẫn
// ---------------------------------------------------------------------------

/** Cách nói khác nhau của cùng một ý. Đổi lời, không đổi điều được hỏi. */
const SAME_PHRASES: readonly Rewrite[] = [
  [/(?<![\p{L}])(?:họ|tập) nghiệm(?: s(?![\p{L}]))?/gu, 'nghiệm'],
  [/trong không gian (?:với )?(?:hệ )?(?:trục )?(?:tọa độ )?(?:đề các )?(?:vuông góc )?oxyz/g, 'trong không gian oxyz'],
  [/trong mặt phẳng (?:với )?(?:hệ )?(?:trục )?(?:tọa độ )?oxy(?!z)/g, 'trong mặt phẳng oxy'],
  [/khẳng định|phát biểu/g, 'mệnh đề'],
  [/(?:đường cong|đồ thị) (?:như |trong |ở )*(?:hình vẽ|hình)/g, 'đồ thị hình'],
  [/(?:như |trong |ở |là )*(?:hình vẽ|hình) (?:bên dưới|dưới đây|sau đây|bên|sau|dưới)(?![\p{L}])/gu, 'hình'],
  [/(nào|như|mệnh đề|khoảng|hàm số|bảng) (?:trong các [\p{L} ]{3,20} )?(?:sau đây|dưới đây|bên dưới|sau|dưới)(?![\p{L}])/gu, '$1'],
  [/đường tiệm cận/g, 'tiệm cận'],
  [/họ (?:tất cả )?(?:các )?nguyên hàm/g, 'nguyên hàm'],
  [/(?<![\p{L}])(?:đã cho|nói trên|tương ứng)(?![\p{L}])/gu, ''],
  [/^(?:hãy )?(?:tìm|tính|hỏi|xác định)(?![\p{L}])/u, ''],
  [/(?:có phương trình|có giá trị|đường thẳng|được|là|bằng|bao nhiêu|gì|nào|:|\s)+$/u, ''],
]

/** Bỏ lời dẫn của một đề đã chuẩn hoá. Còn quá ngắn thì trả lại nguyên bản. */
export function plainWording(text: string): string {
  const short = rewriteAll(text, SAME_PHRASES).replace(/\s+/g, ' ').trim()
  return short.length >= 10 ? short : text
}

/** "Xét tính đúng sai của các mệnh đề sau" có ở mọi câu Đúng/Sai và không nói gì về nội dung. */
const TRUE_FALSE_LEAD =
  /(?:khi đó|hãy)?\s*(?:hãy\s+)?(?:xét|xác định|cho biết)?\s*(?:tính)?\s*(?:đúng|đúng,)\s*(?:hay|hoặc|,|\/)?\s*sai\s*(?:của)?\s*(?:các|mỗi|những)?\s*(?:mệnh đề|khẳng định|phát biểu|ý|câu)?\s*(?:sau|dưới đây|sau đây)?(?:\s*(?:đúng hay sai|là đúng hay sai))?|(?:các|những)\s+(?:mệnh đề|khẳng định|phát biểu)\s+(?:sau|sau đây|dưới đây)\s+(?:là\s+)?đúng\s+hay\s+sai|khi đó\s*$/gu

/** Bỏ lời dẫn của câu Đúng/Sai. Đề chỉ gồm lời dẫn thì giữ nguyên để còn cái mà so. */
export function dropTrueFalseLead(text: string): string {
  const rest = text.replace(TRUE_FALSE_LEAD, ' ').replace(/\s+/g, ' ').trim()
  return rest.length >= 12 ? rest : text
}
