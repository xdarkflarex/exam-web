/**
 * Sửa một câu hỏi theo một kiểu định trước, để xem bộ dò trùng phản ứng ra sao.
 *
 * Dùng ở hai nơi: kiểm thử trong `npm test` (chạy trên các câu tự soạn) và
 * `npm run questions:duplicates:check` (chạy trên kho thật). App không dùng.
 */

import type { DuplicateAnswer, DuplicateQuestion } from '../../src/lib/questions/duplicates/features.ts'
import { stripSource } from '../../src/lib/questions/duplicates/canon.ts'

export type Random = () => number

/** `null` khi câu này không sửa theo kiểu đó được. */
export type Mutation = (question: DuplicateQuestion, random: Random) => DuplicateQuestion | null

/** Bộ sinh số có hạt giống (mulberry32): chạy lại ra đúng các câu cũ. */
export function seededRandom(seed: number): Random {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = <T>(list: readonly T[], random: Random): T => list[Math.floor(random() * list.length)]

export function shuffle<T>(list: readonly T[], random: Random): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// Các vị trí sửa tính theo chuỗi NFC, vì `stripSource` cũng trả về NFC.
const contentOf = (question: DuplicateQuestion) => (question.content ?? '').normalize('NFC')
const answersOf = (question: DuplicateQuestion): DuplicateAnswer[] => [...(question.answers ?? [])]
const isRight = (answer: DuplicateAnswer) => Boolean(Number(answer.is_correct))

// --- Không đổi nghĩa ---------------------------------------------------------

/** Viết lại LaTeX và dấu thanh theo thói quen của người gõ khác. */
const respell = (text: string) =>
  text
    .replace(/\\dfrac/g, '\\@F').replace(/\\frac/g, '\\dfrac').replace(/\\@F/g, '\\frac')
    .replace(/\\overrightarrow/g, '\\@V').replace(/\\vec(?![a-z])/g, '\\overrightarrow').replace(/\\@V/g, '\\vec')
    .replace(/toạ/g, '@T').replace(/tọa/g, 'toạ').replace(/@T/g, 'tọa')
    .replace(/vectơ/g, 'véctơ')
    .replace(/(\d)\{,\}(\d)/g, '$1,$2')
    .replace(/\\(?:left|right)(?![a-z])/g, '')
    .replace(/\\,/g, ' ')

const respellAll = (question: DuplicateQuestion): DuplicateQuestion => ({
  ...question,
  content: respell(contentOf(question)),
  answers: answersOf(question).map((answer) => ({ ...answer, content: respell(answer.content ?? '') })),
})

/** Gõ sai ba chữ cái trong lời văn, không đụng công thức. */
function mistype(text: string, random: Random): string | null {
  const spots: number[] = []
  let inMath = false
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '$') inMath = !inMath
    else if (!inMath && /\p{Ll}/u.test(text[i])) spots.push(i)
  }
  if (spots.length < 20) return null
  let out = text
  for (let round = 0; round < 3; round++) {
    const at = pick(spots, random)
    out = out.slice(0, at) + pick([...'aăâbcdđeêghiklmnoôơpqrstuưvxy'], random) + out.slice(at + 1)
  }
  return out
}

// --- Đổi nghĩa ---------------------------------------------------------------

/** Các con số đứng riêng trong đề, bỏ phần nguồn đề ở đầu câu. */
function numberSpots(text: string): Array<{ at: number; value: string }> {
  const body = stripSource(text)
  const offset = text.length - body.length
  return [...body.matchAll(/(?<![\w^_{\\.,])(\d{1,4})(?![\w}])/g)].map((match) => ({
    at: offset + (match.index ?? 0),
    value: match[1],
  }))
}

function changeNumber(text: string, random: Random): string | null {
  const spots = numberSpots(text)
  if (spots.length === 0) return null
  const { at, value } = pick(spots, random)
  return text.slice(0, at) + (Number(value) + pick([1, 2, 3], random)) + text.slice(at + value.length)
}

/** Đổi chỗ hai con số: "5 nam và 7 nữ" thành "7 nam và 5 nữ". Tập số vẫn y nguyên. */
function swapNumbers(text: string, random: Random): string | null {
  const spots = numberSpots(text)
  const pairs = spots.flatMap((x, i) => spots.slice(i + 1).filter((y) => y.value !== x.value).map((y) => [x, y]))
  if (pairs.length === 0) return null
  const [x, y] = pick(pairs, random)
  return (
    text.slice(0, x.at) + y.value +
    text.slice(x.at + x.value.length, y.at) + x.value +
    text.slice(y.at + y.value.length)
  )
}

function changeSign(text: string, random: Random): string | null {
  const insideMath = (at: number) => (text.slice(0, at).match(/\$/g) ?? []).length % 2 === 1
  const spots = [...text.matchAll(/(?<=[\w})]\s*)([+-])(?=\s*[\w\\({])/g)].filter((m) => insideMath(m.index ?? 0))
  if (spots.length === 0) return null
  const spot = pick(spots, random)
  const at = spot.index ?? 0
  return text.slice(0, at) + (spot[1] === '+' ? '-' : '+') + text.slice(at + 1)
}

const OPPOSITES = [
  ['lớn nhất', 'nhỏ nhất'], ['cực đại', 'cực tiểu'], ['đồng biến', 'nghịch biến'],
  ['tiệm cận đứng', 'tiệm cận ngang'], ['thứ nhất', 'thứ ba'], ['diện tích', 'thể tích'],
  ['trung vị', 'trung bình'], ['phương sai', 'độ lệch chuẩn'], ['song song', 'vuông góc'],
  // Các cặp dưới đây cố ý KHÔNG có trong `marks.ts`: luật phải thấy được cả từ nó không biết.
  ['chẵn', 'lẻ'], ['dương', 'âm'], ['tăng', 'giảm'], ['nam', 'nữ'], ['lớn hơn', 'nhỏ hơn'],
  ['đỏ', 'xanh'], ['nhọn', 'tù'], ['nhanh', 'chậm'], ['cùng', 'khác'], ['xác suất', 'số cách'],
] as const

function changeWord(text: string, random: Random): string | null {
  const body = stripSource(text)
  const offset = text.length - body.length
  // "thứ ba" không được khớp vào giữa "thứ bao nhiêu".
  const find = (word: string) => body.search(new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, 'u'))
  const usable = OPPOSITES.flatMap(([a, b]) => [[a, b], [b, a]])
    .map(([from, to]) => ({ at: find(from), from, to }))
    .filter(({ at }) => at >= 0)
  if (usable.length === 0) return null
  const { at, from, to } = pick(usable, random)
  return text.slice(0, offset + at) + to + text.slice(offset + at + from.length)
}

/** Đánh sai đáp án, đề giữ nguyên. */
function changeKey(question: DuplicateQuestion, random: Random): DuplicateQuestion | null {
  const answers = answersOf(question)
  if (question.question_type === 'multiple_choice') {
    const right = answers.findIndex(isRight)
    if (right < 0 || answers.length < 2) return null
    const wrong = pick(answers.map((_, i) => i).filter((i) => i !== right), random)
    return { ...question, answers: answers.map((answer, i) => ({ ...answer, is_correct: i === wrong })) }
  }
  if (question.question_type === 'true_false') {
    if (answers.length === 0) return null
    const flipped = Math.floor(random() * answers.length)
    return {
      ...question,
      answers: answers.map((answer, i) => (i === flipped ? { ...answer, is_correct: !isRight(answer) } : answer)),
    }
  }
  if (question.question_type !== 'short_answer') return null
  const value = parseFloat((answers[0]?.content ?? '').replace(/[${}\s]/g, '').replace(',', '.'))
  if (!Number.isFinite(value)) return null
  return { ...question, answers: [{ ...answers[0], content: String(value + pick([1, 2, 3], random)) }] }
}

const inStem =
  (change: (text: string, random: Random) => string | null): Mutation =>
  (question, random) => {
    const content = change(contentOf(question), random)
    return content === null || content === question.content ? null : { ...question, content }
  }

const andKey =
  (mutation: Mutation): Mutation =>
  (question, random) => {
    const changed = mutation(question, random)
    return changed && changeKey(changed, random)
  }

const shuffleAnswers: Mutation = (question, random) =>
  answersOf(question).length > 1 ? { ...question, answers: shuffle(answersOf(question), random) } : null

/** Cùng một câu, chỉ viết khác đi. Bộ dò phải bắt được. */
export const SAME_QUESTION = {
  doi_nguon: (question) => ({
    ...question,
    content: `(Sở Lạng Sơn - Lần 2 - 2027) ${stripSource(question.content)}`,
  }),
  dao_phuong_an: shuffleAnswers,
  cach_viet: (question) => {
    const changed = respellAll(question)
    return JSON.stringify(changed) === JSON.stringify(question) ? null : changed
  },
  loi_go: inStem(mistype),
  tat_ca: (question, random) => {
    const spelled = respellAll(question)
    const typed = mistype(stripSource(spelled.content), random)
    if (typed === null) return null
    return { ...spelled, content: `(THPT Lê Lợi 2027) ${typed}`, answers: shuffle(answersOf(spelled), random) }
  },
} satisfies Record<string, Mutation>

/** Đề bị đọc sai một chỗ mà đáp án vẫn như cũ. Không được là `trung`; nếu báo thì phải có chỗ lệch. */
export const MISREAD_STEM = {
  doi_so_giu_dap_an: inStem(changeNumber),
  dao_so_giu_dap_an: inStem(swapNumbers),
  doi_dau_giu_dap_an: inStem(changeSign),
  doi_tu_giu_dap_an: inStem(changeWord),
} satisfies Record<string, Mutation>

/** Câu khác thật: đề khác và đáp án cũng khác. Không được là `trung` hay `viet_khac`. */
export const OTHER_QUESTION = {
  doi_so_doi_dap_an: andKey(inStem(changeNumber)),
  doi_tu_doi_dap_an: andKey(inStem(changeWord)),
} satisfies Record<string, Mutation>

/** Cùng đề mà đáp án đánh khác. Phải là `lech_dap_an`. */
export const WRONG_KEY = { doi_dap_an: changeKey } satisfies Record<string, Mutation>
