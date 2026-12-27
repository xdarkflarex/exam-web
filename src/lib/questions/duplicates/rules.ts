/**
 * Xếp loại một cặp câu hỏi, và chỉ ra chỗ lệch giữa hai câu.
 *
 * NGUYÊN TẮC
 *
 *  - Chữ giống nhau không đủ để kết luận trùng, chữ khác nhau không đủ để kết
 *    luận khác. Đáp án, bộ phương án, công thức, số và hình là bằng chứng chính.
 *  - Khác một con số là câu khác. Không chỗ nào ở đây bỏ qua số.
 *  - Máy không đọc được hình thì nói "phải nhìn", không đoán.
 *  - Kết quả là gợi ý cho người duyệt. Không nơi nào được tự xoá hay tự gộp.
 *
 * Các ngưỡng được chỉnh trên 688 cặp đã đọc tay. Đổi một ngưỡng thì chạy lại
 * `npm run questions:duplicates:check` và tăng `DUPLICATE_RULES_VERSION`.
 */

import { stripSource } from './canon.ts'
import type { QuestionFeatures } from './features.ts'
import { compareFigures, type FigureComparison } from './figure.ts'
import { marksAgree, marksOnlyMissing } from './marks.ts'
import { mathAtoms, type MathAtom } from './math.ts'
import { commonCount, listSimilarity, setSimilarity, textSimilarity, without } from './similarity.ts'
import { contentWords } from './words.ts'

/** Lưu cùng mỗi lượt quét, để biết kết quả cũ sinh ra từ bộ luật nào. */
export const DUPLICATE_RULES_VERSION = '2026-12-27'

/**
 * - `trung`: cùng đề, cùng phương án, cùng đáp án
 * - `viet_khac`: cùng một bài nhưng viết khác
 * - `lech_dap_an`: cùng đề nhưng đáp án ghi khác nhau, nên có thể một bên sai
 * - `nhin_hinh`: chữ giống nhau, phải nhìn hình mới biết
 * - `mot_phan`: hai câu Đúng/Sai chung ít nhất nửa số ý
 * - `khac_dang`: cùng một bài ở hai dạng câu hỏi
 */
export type DuplicateKind = 'trung' | 'viet_khac' | 'lech_dap_an' | 'nhin_hinh' | 'mot_phan' | 'khac_dang'

export type DifferenceKind = 'con_so' | 'cong_thuc' | 'tu_ngu' | 'phuong_an' | 'dap_an' | 'hinh'

/** Một chỗ lệch. `a` và `b` là phần chỉ có ở mỗi câu, viết như trong đề. */
export interface PairDifference {
  kind: DifferenceKind
  a: string[]
  b: string[]
}

export interface PairVerdict {
  kind: DuplicateKind
  /** Câu ngắn nói vì sao máy xếp như vậy. */
  reason: string
  /** Độ giống từ 0 tới 1. */
  text: number
  numbers: number
  math: number
  figure: FigureComparison
}

export interface PairContext {
  /** Số câu trong kho có đúng bộ phương án này. Bộ hiếm mới là bằng chứng. */
  optionSetCount?: ReadonlyMap<string, number>
}

// ---------------------------------------------------------------------------
// Bằng chứng
// ---------------------------------------------------------------------------

interface Evidence {
  a: QuestionFeatures
  b: QuestionFeatures
  /** Cùng đề, cùng hình, cùng mọi phương án và đáp án: không còn gì để nghi. */
  identical: boolean
  text: number
  numbers: number
  math: number
  /** Không nói ngược nhau ở từ mang nghĩa nào. */
  marks: boolean
  figure: FigureComparison
  /** Không có hình, hoặc chắc chắn cùng hình. */
  figureOk: boolean
  /** Phần toán của câu ngắn hơn: ít quá thì giống nhau cũng chưa nói lên gì. */
  mathSize: number
  numberCount: number
  /** Nhiều công thức và gần như giống hệt: bằng chứng mạnh, lời văn khác cũng được. */
  richMath: boolean
}

function gather(a: QuestionFeatures, b: QuestionFeatures): Evidence {
  const text = textSimilarity(a.stem, b.stem)
  const numbers = Math.max(
    listSimilarity(a.numbers, b.numbers),
    listSimilarity(a.numbersSpelled, b.numbersSpelled)
  )
  const math = setSimilarity(a.math, b.math)
  const mathSize = Math.min(a.math.size, b.math.size)
  // Cả hai đều nhắc hình mà đều mất hình: chữ giống hệt vẫn có thể là hai câu.
  const figure = a.figureMissing && b.figureMissing ? 'look' : compareFigures(a.figure, b.figure)
  const figureOk = figure === 'none' || figure === 'same'
  return {
    a,
    b,
    identical:
      a.stem === b.stem && figureOk && a.optionSet === b.optionSet && a.correctSet === b.correctSet,
    text,
    numbers,
    math,
    marks: marksAgree(a.marks, b.marks),
    figure,
    figureOk,
    mathSize,
    numberCount: Math.min(a.numbers.length, b.numbers.length),
    richMath: math >= 0.95 && numbers >= 0.95 && mathSize >= 12,
  }
}

function verdict(e: Evidence, kind: DuplicateKind, reason: string): PairVerdict {
  return { kind, reason, text: e.text, numbers: e.numbers, math: e.math, figure: e.figure }
}

/**
 * Bộ phương án nói lên được bao nhiêu.
 *
 * `1|2|3|4`, `30°|45°|60°|90°`, `x=1|y=1` xuất hiện ở hàng chục câu không liên
 * quan; toạ độ, công thức và số thập phân thì gần như chỉ có ở một câu.
 */
export function optionWeight(options: readonly string[]): number {
  let weight = 0
  for (const option of options) {
    const numbers = option.match(/\d+(?:\.\d+)?/g) ?? []
    const letters = option
      .replace(/frac|infty|độ/g, '')
      .replace(/sqrt|sin|cos|tan|cot|ln|log|int|pi/g, 'F')
      .replace(/^[xy]=/, '')
      .replace(/[^\p{L}]/gu, '')
    weight += Math.max(0, numbers.length - 1) + letters.length
    for (const value of numbers) weight += Math.max(0, value.replace('.', '').length - 1)
  }
  return weight
}

const isWeak = (options: readonly string[]) => options.length > 0 && optionWeight(options) < 5

/** Phương án chép lại từ đề, như các khoảng của bảng số liệu, thì không đặc trưng cho câu. */
const comesFromStem = (question: QuestionFeatures) =>
  question.options.filter((option) => question.stem.includes(option.toLowerCase())).length >=
  question.options.length - 1

// ---------------------------------------------------------------------------
// Trắc nghiệm
// ---------------------------------------------------------------------------

function classifyMultipleChoice(e: Evidence, context: PairContext): PairVerdict | null {
  const { a, b, text, math, numbers, figure, figureOk } = e
  const shared = commonCount(a.options, b.options) / Math.max(a.options.length, b.options.length, 1)
  const sameOptions = shared === 1
  const sameKey = a.correctSet !== '' && a.correctSet === b.correctSet
  const weak = isWeak(a.options) || isWeak(b.options)
  const uses = (question: QuestionFeatures) => context.optionSetCount?.get(question.optionSet) ?? 1
  const rare = Math.max(uses(a), uses(b)) <= 6
  const optionLength = Math.min(a.optionLength, b.optionLength)

  const identicalMath =
    sameKey && sameOptions && math >= 0.98 && numbers === 1 && figureOk && e.mathSize >= 5

  if (!e.marks) {
    return identicalMath && text >= 0.6 && marksOnlyMissing(a.marks, b.marks)
      ? verdict(e, 'viet_khac', 'Giống hệt, trừ một từ bị mất ở một bên')
      : null
  }

  if (identicalMath && text >= 0.4) {
    return verdict(
      e,
      e.identical ? 'trung' : 'viet_khac',
      'Chung phương án, đáp án, công thức và số'
    )
  }

  if (sameKey && sameOptions) {
    if (e.identical) return verdict(e, 'trung', 'Đề, phương án và đáp án giống hệt')

    if (figureOk) {
      const sameData = math >= 0.9 || numbers >= 0.9
      const looselySameStem = numbers >= 0.6 && text >= 0.5
      // Bộ phương án dài và hiếm tự nó đã gần như chỉ ra câu, dù lời đề viết lại hẳn.
      const telling =
        !weak &&
        (looselySameStem ||
          text >= 0.8 ||
          (optionLength >= 40 && rare && (math >= 0.3 || a.math.size === 0 || b.math.size === 0)) ||
          (optionLength >= 20 && rare && math >= 0.4 && text >= 0.15 && !comesFromStem(a) && !comesFromStem(b)))
      if (
        (sameData && text >= (weak ? 0.6 : 0.25) && (math >= 0.5 || (!weak && optionLength >= 15))) ||
        (e.richMath && text >= 0.3) ||
        (text >= 0.8 && numbers === 1) ||
        (figure === 'same' && text >= (weak ? 0.4 : 0.3)) ||
        telling
      ) {
        return verdict(e, 'viet_khac', 'Chung cả phương án lẫn đáp án')
      }
      return null
    }

    if (text >= (weak ? 0.85 : 0.45) || (!weak && optionLength >= 40 && rare && text >= 0.25)) {
      return verdict(e, 'nhin_hinh', 'Chữ giống nhau, hình phải nhìn')
    }
    return null
  }

  if (sameKey) {
    if (
      !weak &&
      ((figure === 'same' && math >= 0.9 && text >= 0.3) ||
        (figureOk &&
          shared >= 0.75 &&
          numbers === 1 &&
          ((text >= 0.5 && math >= 0.25) || (text >= 0.25 && math >= 0.7))))
    ) {
      return verdict(e, 'viet_khac', 'Cùng đáp án, đổi phương án nhiễu')
    }
    if (!weak && !figureOk && shared >= 0.75 && math >= 0.9 && text >= 0.3) {
      return verdict(e, 'nhin_hinh', 'Cùng đáp án, hình phải nhìn')
    }
    if (
      math >= 0.9 &&
      numbers >= 0.9 &&
      text >= 0.35 &&
      (e.richMath ||
        (!weak && (text >= 0.45 || shared >= 0.5) && e.mathSize >= 4) ||
        (shared >= 0.5 && math >= 0.95 && numbers === 1 && e.numberCount >= 3))
    ) {
      return figureOk
        ? verdict(e, 'viet_khac', 'Cùng công thức, cùng số, cùng đáp án')
        : verdict(e, 'nhin_hinh', 'Cùng công thức, cùng đáp án, hình phải nhìn')
    }
    if (
      figureOk &&
      numbers === 1 &&
      e.numberCount >= 4 &&
      math >= 0.8 &&
      text >= 0.3 &&
      optionWeight(a.correct) >= 1
    ) {
      return verdict(e, 'viet_khac', 'Cùng dữ kiện, cùng đáp án')
    }
    if (math >= 0.9 && numbers >= 0.8 && text >= 0.6) {
      if (figureOk) return verdict(e, 'viet_khac', 'Cùng đáp án, đổi phương án nhiễu')
      if (!weak && text >= 0.8) return verdict(e, 'nhin_hinh', 'Cùng đáp án, hình phải nhìn')
    }
    return null
  }

  // Từ đây trở xuống đáp án khác nhau: chỉ báo khi đề gần như giống hệt.
  if (sameOptions && math >= 0.9 && numbers >= 0.9 && text >= 0.8 && figureOk) {
    return verdict(e, 'lech_dap_an', 'Cùng đề, cùng phương án, đáp án khác')
  }
  if (
    !sameOptions &&
    text >= 0.98 &&
    math >= 0.95 &&
    numbers === 1 &&
    figure === 'none' &&
    e.mathSize >= 5 &&
    !asksToPick(a) &&
    !asksToPick(b)
  ) {
    return verdict(e, 'lech_dap_an', 'Cùng đề, đáp án ghi khác: khác cách viết hoặc một bên sai')
  }
  if (sameOptions && !weak && rare && optionLength >= 14 && figure === 'one' && text >= 0.5) {
    return verdict(e, 'lech_dap_an', 'Cùng phương án, đáp án khác, một bên để dữ liệu trong hình')
  }
  return null
}

/** "Mệnh đề nào đúng": đề giống hệt mà phương án khác nhau là hai câu khác nhau. */
const asksToPick = (question: QuestionFeatures) =>
  /(?<![\p{L}])nào(?![\p{L}])|mệnh đề|(?<![\p{L}])(?:đúng|sai)(?![\p{L}])/u.test(question.text)

// ---------------------------------------------------------------------------
// Trả lời ngắn
// ---------------------------------------------------------------------------

const leadingNumber = (key: string) => {
  const match = /^(-?\d+(?:\.\d+)?)/.exec(key)
  return match ? Number(match[1]) : null
}
const decimals = (key: string) => /\.(\d+)/.exec(key)?.[1].length ?? 0

/** Đáp số bằng nhau, kể cả khi một bên làm tròn thô hơn: 4,47 và 4,5. */
export function sameShortAnswer(a: QuestionFeatures, b: QuestionFeatures): boolean {
  const x = a.correct[0]
  const y = b.correct[0]
  if (x === undefined || y === undefined) return false
  if (x === y) return true
  const u = leadingNumber(x)
  const v = leadingNumber(y)
  if (u === null || v === null) return false
  const coarse = Math.min(decimals(x), decimals(y))
  return (
    decimals(x) !== decimals(y) &&
    coarse >= 1 &&
    Math.abs(Number(u.toFixed(coarse)) - Number(v.toFixed(coarse))) < 1e-9
  )
}

function classifyShortAnswer(e: Evidence): PairVerdict | null {
  const { text, numbers, math } = e
  const same = sameShortAnswer(e.a, e.b)
  if (!e.marks && !(same && numbers >= 0.9 && e.numberCount >= 3)) return null

  if (
    same &&
    ((numbers >= 0.7 && text >= 0.55) ||
      (numbers >= 0.85 && e.numberCount >= 4 && text >= 0.3) ||
      (e.richMath && text >= 0.1))
  ) {
    return verdict(e, e.identical ? 'trung' : 'viet_khac', 'Cùng dữ kiện, cùng đáp số')
  }
  // Đáp số từ ba chữ số trở lên khó trùng tình cờ: nhiều khả năng một bên đọc sai số.
  if (same && text >= 0.8 && numbers >= 0.5 && (e.a.correct[0].match(/\d/g) ?? []).length >= 3) {
    return verdict(e, 'viet_khac', 'Cùng đáp số, lệch vài con số trong đề')
  }
  if (!same && text >= 0.8 && numbers >= 0.95 && math >= 0.9) {
    return verdict(e, 'lech_dap_an', 'Cùng đề, đáp số khác')
  }
  return null
}

// ---------------------------------------------------------------------------
// Đúng/Sai
// ---------------------------------------------------------------------------

interface StatementMatch {
  common: number
  total: number
  /** Cặp ý giống nhau mà chấm khác nhau, theo vị trí trong mỗi câu. */
  conflicts: Array<{ i: number; j: number; certain: boolean }>
}

/** Ghép từng ý của hai câu, ý giống nhất ghép trước, mỗi ý dùng một lần. */
export function matchStatements(a: QuestionFeatures, b: QuestionFeatures): StatementMatch {
  const possible: Array<{ i: number; j: number; text: number; math: number }> = []
  a.answers.forEach((x, i) =>
    b.answers.forEach((y, j) => {
      if (x.key === y.key) {
        possible.push({ i, j, text: 1, math: 1 })
        return
      }
      const text = textSimilarity(x.key, y.key)
      const math = setSimilarity(x.math, y.math)
      const sameNumbers = listSimilarity(x.numbers, y.numbers) === 1
      if (text >= 0.6 && math >= 0.75 && sameNumbers && marksAgree(x.marks, y.marks)) {
        possible.push({ i, j, text, math })
      }
    })
  )
  possible.sort((p, q) => q.text - p.text)

  const usedA = new Set<number>()
  const usedB = new Set<number>()
  const result: StatementMatch = {
    common: 0,
    total: Math.max(a.answers.length, b.answers.length),
    conflicts: [],
  }
  for (const { i, j, text, math } of possible) {
    if (usedA.has(i) || usedB.has(j)) continue
    usedA.add(i)
    usedB.add(j)
    result.common++
    if (a.answers[i].correct !== b.answers[j].correct) {
      result.conflicts.push({ i, j, certain: text >= 0.85 && math >= 0.95 })
    }
  }
  return result
}

function classifyTrueFalse(e: Evidence): PairVerdict | null {
  const { a, b, text, numbers, math } = e
  const match = matchStatements(a, b)
  const averageLength = Math.min(
    a.optionLength / Math.max(1, a.answers.length),
    b.optionLength / Math.max(1, b.answers.length)
  )
  const longStatements = averageLength >= 25
  const allCommon = match.common === match.total
  if (match.common === 0) return null
  if (text < 0.3 && !(longStatements && allCommon)) return null

  const shared = `${match.common}/${match.total} ý chung`
  const wrong = match.conflicts.filter((conflict) => conflict.certain).length
  if (wrong > 0 && math >= 0.8) {
    return verdict(e, 'lech_dap_an', `${shared}, ${wrong} ý chấm khác nhau`)
  }
  if (
    allCommon &&
    match.conflicts.length === 0 &&
    (numbers >= 0.7 || (longStatements && match.total >= 3))
  ) {
    return verdict(e, e.identical ? 'trung' : 'viet_khac', shared)
  }
  if (match.common / match.total >= 0.5 && numbers >= 0.7 && text >= 0.5) {
    return verdict(e, 'mot_phan', shared)
  }
  return null
}

// ---------------------------------------------------------------------------
// Tự luận và khác dạng
// ---------------------------------------------------------------------------

function classifyEssay(e: Evidence): PairVerdict | null {
  if (!e.marks) return null
  if (e.identical) return verdict(e, 'trung', 'Đề tự luận giống hệt')
  if (e.math >= 0.9 && e.numbers >= 0.9 && e.text >= 0.5) {
    return verdict(e, 'viet_khac', 'Đề tự luận cùng dữ kiện')
  }
  return null
}

/** Cùng một bài soạn ở hai dạng, như trắc nghiệm và trả lời ngắn. */
function classifyAcrossTypes(e: Evidence): PairVerdict | null {
  const { a, b, text, numbers, math } = e
  if (!e.marks || text < 0.5) return null

  if (a.type === 'essay' || b.type === 'essay') {
    return math >= 0.9 && numbers >= 0.9 && text >= 0.6 && e.mathSize >= 8
      ? verdict(e, 'khac_dang', 'Cùng bài, một bên là tự luận')
      : null
  }
  if (a.type === 'true_false' || b.type === 'true_false') {
    return text >= 0.7 && numbers >= 0.85 && e.numberCount >= 3
      ? verdict(e, 'khac_dang', 'Cùng bài, khác dạng câu hỏi')
      : null
  }
  const value = (question: QuestionFeatures) =>
    question.correct[0]?.match(/^[a-z]?=?(-?\d+(?:\.\d+)?)/)?.[1]
  const x = value(a)
  return x !== undefined && x === value(b) && math >= 0.8 && numbers >= 0.8
    ? verdict(e, 'khac_dang', 'Cùng bài, khác dạng câu hỏi')
    : null
}

/** Xếp loại một cặp. `null` nghĩa là không phải câu trùng. */
export function classifyPair(
  a: QuestionFeatures,
  b: QuestionFeatures,
  context: PairContext = {}
): PairVerdict | null {
  // Câu chưa có đề thì không có gì để so; hai câu rỗng không phải hai câu trùng.
  if (!a.stem || !b.stem) return null
  const evidence = gather(a, b)
  if (evidence.figure === 'different') return null
  if (a.type !== b.type) return classifyAcrossTypes(evidence)
  if (a.type === 'multiple_choice') return classifyMultipleChoice(evidence, context)
  if (a.type === 'short_answer') return classifyShortAnswer(evidence)
  if (a.type === 'true_false') return classifyTrueFalse(evidence)
  return classifyEssay(evidence)
}

// ---------------------------------------------------------------------------
// Chỗ lệch
// ---------------------------------------------------------------------------

const digitsOf = (atoms: readonly MathAtom[]) =>
  (atoms.map((atom) => atom.key).join(' ').match(/\d+(?:\.\d+)?/g) ?? []).sort().join(' ')

/**
 * Phần chỉ có ở mỗi bên.
 *
 * Hai bên có đúng các phần tử như nhau mà khác thứ tự thì trả về những chỗ bị
 * đổi: "5 nam và 7 nữ" với "7 nam và 5 nữ" có cùng tập số nhưng là hai câu khác.
 */
function apart<T>(a: readonly T[], b: readonly T[], keyOf: (item: T) => string): [T[], T[]] {
  const onlyA = without(a, b, keyOf)
  const onlyB = without(b, a, keyOf)
  if (onlyA.length > 0 || onlyB.length > 0) return [onlyA, onlyB]
  const moved = (_item: T, i: number) => keyOf(a[i]) !== keyOf(b[i])
  return [a.filter(moved), b.filter(moved)]
}

/**
 * Chỗ lệch giữa hai câu đã được báo là cùng bài.
 *
 * Mảng rỗng nghĩa là con số, công thức, từ ngữ, phương án, đáp án và hình đều như
 * nhau; hai câu chỉ khác cách gõ và vài từ đệm. Chỉ những cặp đó mới được mời gộp
 * hàng loạt: một bản bị OCR đọc sai một con số vẫn có thể được xếp là
 * `viet_khac`, và thứ duy nhất báo cho người duyệt biết là danh sách này.
 */
export function differencesBetween(
  a: QuestionFeatures,
  b: QuestionFeatures,
  figure: FigureComparison
): PairDifference[] {
  const found: PairDifference[] = []
  const add = (kind: DifferenceKind, onlyA: string[], onlyB: string[]) => {
    if (onlyA.length > 0 || onlyB.length > 0) found.push({ kind, a: onlyA, b: onlyB })
  }

  const [atomsA, atomsB] = apart(
    mathAtoms(stripSource(a.content)),
    mathAtoms(stripSource(b.content)),
    (atom) => atom.key
  )
  const isNumber = (atom: MathAtom) => /^-?\d+(?:\.\d+)?$/.test(atom.key)
  add(
    digitsOf(atomsA) !== digitsOf(atomsB) || [...atomsA, ...atomsB].every(isNumber) ? 'con_so' : 'cong_thuc',
    atomsA.map((atom) => atom.source),
    atomsB.map((atom) => atom.source)
  )
  // Cùng `stem` là chỉ khác những cách nói đã biết là cùng nghĩa.
  if (a.stem !== b.stem) {
    add('tu_ngu', ...apart(contentWords(a.content, a.type), contentWords(b.content, b.type), (word) => word))
  }

  // Câu trả lời ngắn chỉ có một dòng đáp án, nên lệch ở đó là lệch đáp án.
  const rowKind = a.type === 'short_answer' && b.type === 'short_answer' ? 'dap_an' : 'phuong_an'
  add(
    rowKind,
    without(a.answers, b.answers, (answer) => answer.key).map((answer) => answer.source),
    without(b.answers, a.answers, (answer) => answer.key).map((answer) => answer.source)
  )

  if (a.type === 'true_false' && b.type === 'true_false') {
    const judged = (correct: boolean, source: string) => `${correct ? 'Đúng' : 'Sai'}: ${source}`
    const { conflicts } = matchStatements(a, b)
    add(
      'dap_an',
      conflicts.map(({ i }) => judged(a.answers[i].correct, a.answers[i].source)),
      conflicts.map(({ j }) => judged(b.answers[j].correct, b.answers[j].source))
    )
  } else if (a.type === 'multiple_choice' && b.type === 'multiple_choice' && a.correctSet !== b.correctSet) {
    const correct = (question: QuestionFeatures) =>
      question.answers.filter((answer) => answer.correct).map((answer) => answer.source)
    add('dap_an', correct(a), correct(b))
  }

  if (figure === 'one' || figure === 'look') {
    const describe = (question: QuestionFeatures) => (question.figure ? 'có hình' : 'không có hình')
    found.push({ kind: 'hinh', a: [describe(a)], b: [describe(b)] })
  }
  return found
}
