/**
 * Tìm cặp đáng so, thay vì so từng đôi cả kho.
 *
 * Một đường không đủ. Cùng một bài viết lại bằng lời khác thì lời đề chỉ giống
 * 12 %, nhưng bộ phương án hoặc đáp án và bộ số vẫn y nguyên. Năm đường dưới đây
 * bù cho nhau; luật xếp loại ở `rules.ts` mới là chỗ quyết định.
 */

import type { QuestionFeatures } from './features.ts'
import { similarPairs, similarPairsWithNew } from './similarity.ts'

/** Độ giống thấp nhất của lời đề để được đem ra so. */
const TEXT_THRESHOLD = 0.55

/** Khoá gom được nhiều câu hơn mức này là khoá chung chung, không nói lên gì. */
const MAX_GROUP = { options: 12, answerAndNumbers: 12, answer: 8 }

export interface CandidateOptions {
  /**
   * Chỉ lấy cặp có ít nhất một câu từ vị trí này trở đi. Dùng khi kiểm câu sắp
   * nhập: xếp kho trước, câu mới sau, rồi đặt bằng số câu của kho.
   */
  from?: number
}

/** Các cặp `[i, j]` với `i < j`, không lặp. */
export function candidatePairs(
  questions: readonly QuestionFeatures[],
  { from = 0 }: CandidateOptions = {}
): Array<[number, number]> {
  const total = questions.length
  const found = new Set<number>()
  const add = (i: number, j: number) => {
    if (i === j || Math.max(i, j) < from) return
    found.add(i < j ? i * total + j : j * total + i)
  }

  // 1 và 2: giống lời đề; giống cả lời đề lẫn phương án.
  const similar = (texts: string[]) =>
    from > 0 ? similarPairsWithNew(texts, TEXT_THRESHOLD, from) : similarPairs(texts, TEXT_THRESHOLD)
  for (const [i, j] of similar(questions.map((q) => q.stem))) add(i, j)
  for (const [i, j] of similar(questions.map((q) => `${q.stem}¦${q.optionSet}`))) add(i, j)

  const group = (max: number, keysOf: (question: QuestionFeatures) => string[]) => {
    const members = new Map<string, number[]>()
    questions.forEach((question, i) => {
      for (const key of keysOf(question)) {
        const list = members.get(key)
        if (list) list.push(i)
        else members.set(key, [i])
      }
    })
    for (const list of members.values()) {
      if (list.length < 2 || list.length > max) continue
      for (let a = 0; a < list.length; a++) {
        for (let b = a + 1; b < list.length; b++) add(list[a], list[b])
      }
    }
  }

  // 3: cùng bộ phương án; với câu Đúng/Sai là chung một ý đủ dài.
  group(MAX_GROUP.options, (q) => {
    if (q.type === 'true_false') return q.answers.map((a) => a.key).filter((key) => key.length >= 25)
    return q.optionLength >= 12 && q.answers.length > 1 ? [q.optionSet] : []
  })
  // 4: cùng đáp án và cùng bộ số trong đề.
  group(MAX_GROUP.answerAndNumbers, (q) =>
    q.type !== 'true_false' && q.correctSet && q.numbers.length >= 1
      ? [`${q.correctSet}|${[...new Set(q.numbers)].sort().join(',')}`]
      : []
  )
  // 5: cùng một đáp án đủ đặc thù để khó trùng tình cờ.
  group(MAX_GROUP.answer, (q) =>
    q.type !== 'true_false' && q.correctSet.length >= 6 ? [q.correctSet] : []
  )

  return [...found].map((key): [number, number] => [Math.floor(key / total), key % total])
}
