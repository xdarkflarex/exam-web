/** Đặc trưng của một câu hỏi: mọi thứ phần so sánh cần, tính sẵn một lần. */

import { extractTikz } from '../tikz-extract.ts'
import { mentionsFigure } from '../figure-rules.ts'
import {
  canon,
  dropTrueFalseLead,
  numbersOf,
  optionKeys,
  plainWording,
  statementKey,
  stripSource,
  templateOf,
  tight,
} from './canon.ts'
import { readFigure, type Figure } from './figure.ts'
import { marksOf } from './marks.ts'
import { mathGrams } from './math.ts'

/** Câu hỏi đưa vào quét. Nhận được cả dòng của Supabase lẫn của kho question-bank. */
export interface DuplicateQuestion {
  id: string
  question_type: string
  content: string | null
  tikz_code?: string | null
  /** Ảnh dựng sẵn. question-bank gọi cột này là `tikz_image_path`. */
  tikz_image_url?: string | null
  answers?: ReadonlyArray<DuplicateAnswer> | null
}

export interface DuplicateAnswer {
  content: string | null
  /** Supabase trả `true`/`false`, SQLite trả `1`/`0`. */
  is_correct?: boolean | number | string | null
}

export interface AnswerFeatures {
  /** Khoá đã chuẩn hoá: hai phương án cùng khoá là cùng một phương án. */
  key: string
  correct: boolean
  /** Nguyên văn, để hiện cho người đọc. */
  source: string
  math: Set<string>
  numbers: string[]
  marks: string[]
}

export interface QuestionFeatures {
  id: string
  type: string
  /** Nội dung đã tách mã TikZ lẫn trong đề, còn nguyên văn. */
  content: string
  /** Đề đã chuẩn hoá và bỏ lời dẫn. */
  text: string
  /** `text` bỏ khoảng trắng: so giống hệt và lấy cụm ký tự trên chuỗi này. */
  stem: string
  /** `stem` thay mọi con số bằng `#`. */
  template: string
  marks: string[]
  /** Các số viết bằng chữ số trong đề. */
  numbers: string[]
  /** Như trên, kèm số viết bằng chữ ("ba quả cầu"). */
  numbersSpelled: string[]
  math: Set<string>
  figure: Figure | null
  /** Đề nhắc tới hình nhưng câu không có hình nào. */
  figureMissing: boolean
  /** Theo thứ tự trong câu. */
  answers: AnswerFeatures[]
  /** Khoá mọi phương án, đã xếp thứ tự: đảo phương án không làm khác câu. */
  options: string[]
  correct: string[]
  /** `options` và `correct` nối thành một chuỗi, dùng làm khoá gom nhóm. */
  optionSet: string
  correctSet: string
  /** Tổng độ dài các phương án: bộ dài thì khó trùng tình cờ. */
  optionLength: number
}

const JOIN = '¦'

export function isCorrect(value: DuplicateAnswer['is_correct']): boolean {
  return value === true || value === 'true' || Number(value) === 1
}

const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

export function featuresOf(question: DuplicateQuestion): QuestionFeatures {
  const type = question.question_type
  const inline = extractTikz(question.content ?? '')
  const content = inline.content
  const tikz = question.tikz_code?.trim() ? question.tikz_code : inline.tikzCode
  const figure = readFigure(tikz, question.tikz_image_url)

  const body = stripSource(content)
  const full = canon(body).toLowerCase()
  const text = plainWording(type === 'true_false' ? dropTrueFalseLead(full) : full)
  const stem = tight(text)

  const rows = question.answers ?? []
  const keys =
    type === 'true_false'
      ? rows.map((row) => statementKey(row.content))
      : optionKeys(rows.map((row) => row.content))
  const answers = rows.map((row, i): AnswerFeatures => {
    const plain = canon(row.content)
    return {
      key: keys[i],
      correct: isCorrect(row.is_correct),
      source: String(row.content ?? '').trim(),
      math: mathGrams(row.content),
      numbers: numbersOf(plain),
      marks: marksOf(plain),
    }
  })

  const options = answers.map((answer) => answer.key).sort(byCodeUnit)
  const correct = answers.filter((answer) => answer.correct).map((answer) => answer.key).sort(byCodeUnit)

  return {
    id: question.id,
    type,
    content,
    text,
    stem,
    template: templateOf(text),
    marks: marksOf(text),
    numbers: numbersOf(canon(body, { spelledNumbers: false })),
    numbersSpelled: numbersOf(full),
    math: mathGrams(content),
    figure,
    figureMissing: figure === null && mentionsFigure(content),
    answers,
    options,
    correct,
    optionSet: options.join(JOIN),
    correctSet: correct.join(JOIN),
    optionLength: options.reduce((sum, key) => sum + key.length, 0),
  }
}
