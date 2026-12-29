/** Tách một đoạn thành phần toán (công thức, con số) và phần lời văn. */

import { canon, stripSource, tight } from './canon.ts'

export interface MathAtom {
  /** Dạng đã chuẩn hoá, dùng để so. */
  key: string
  /** Viết như trong đề, dùng để hiện cho người đọc. */
  source: string
}

const FORMULA = /\$\$([\s\S]+?)\$\$|\$([^$]+)\$|\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g

/** Chữ viết giữa công thức, thường là đơn vị đo. */
const TEXT_BOX = /\\(?:text|textrm|textbf|textit|mbox|hbox)\s*\{([^{}]*)\}/g

/** Lời văn của một đoạn, kể cả chữ trong `\text{...}`. */
export function proseOf(raw: string): string {
  return raw.replace(FORMULA, (formula) =>
    ` ${[...formula.matchAll(TEXT_BOX)].map((box) => box[1]).join(' ')} `
  )
}

/** Phần chỉ để dàn trang. Bỏ trước khi tách, vì dấu phẩy trong `\,` không phải dấu phân cách. */
const LAYOUT: readonly RegExp[] = [
  TEXT_BOX,
  /\\begin\{(?:array|tabular)\}\s*(?:\[[^\]]*\])?\s*\{[^}]*\}/g,
  /\\(?:begin|end)\{[^}]*\}|\\hline/g,
  /(?<!\\)\\[,;:! ]|\\(?:left|right)(?![a-zA-Z])/g,
]

/** Mỗi ô bảng và mỗi vế của danh sách "M, N, P" là một nguyên tử riêng. */
const CELL_BREAK = /&|\\\\|,\s+(?![\d])|,(?=\s*\\?[a-zA-Z])|;\s*(?=\\?[a-zA-Z])/

/**
 * Tách một đoạn thành các nguyên tử: từng công thức, từng ô bảng, và mọi con số
 * nằm ngoài công thức.
 *
 * Con số ngoài công thức bỏ dấu trừ vì dấu gạch nối ("đề 1-2") không phải dấu âm.
 */
export function mathAtoms(raw: string | null | undefined): MathAtom[] {
  const body = String(raw ?? '')
  const atoms: MathAtom[] = []

  const addNumbers = (prose: string) => {
    // Chuẩn hoá không sinh thêm chữ số nào. Phần lớn các đoạn nằm giữa hai công
    // thức chỉ có vài chữ hoặc một dấu chấm, nên bỏ qua ngay ở đây.
    if (!/\d/.test(prose)) return
    for (const value of canon(prose, { spelledNumbers: false }).match(/-?\d+(?:\.\d+)?/g) ?? []) {
      const key = value.replace(/^-/, '')
      atoms.push({ key, source: key.replace('.', ',') })
    }
  }
  const addFormula = (formula: string) => {
    const bare = LAYOUT.reduce((text, pattern) => text.replace(pattern, ' '), formula)
    for (const cell of bare.split(CELL_BREAK)) {
      const key = tight(canon(cell, { math: true }))
      if (key) atoms.push({ key, source: `$${cell.trim()}$` })
    }
  }

  let last = 0
  for (const match of body.matchAll(FORMULA)) {
    const start = match.index ?? 0
    addNumbers(body.slice(last, start))
    addFormula(match[1] ?? match[2] ?? match[3] ?? match[4] ?? '')
    last = start + match[0].length
  }
  addNumbers(body.slice(last))
  return atoms
}

const GRAM = 4

/**
 * Tập n-gram của phần toán, không phân biệt hoa thường.
 *
 * Bỏ các chữ đứng một mình (`x`, `ABC`): câu nào cũng có, không nói lên gì. Đánh
 * dấu đầu và cuối công thức để `x+1` và `2x+1` không bị coi là gần như một.
 */
export function mathGrams(raw: string | null | undefined): Set<string> {
  const grams = new Set<string>()
  for (const atom of mathAtoms(stripSource(raw))) {
    const key = atom.key.toLowerCase()
    if (/^[a-z]{1,3}'?$/.test(key)) continue
    if (key.length <= GRAM) {
      grams.add(key)
      continue
    }
    grams.add(`^${key.slice(0, GRAM - 1)}`)
    grams.add(`${key.slice(1 - GRAM)}$`)
    for (let i = 0; i + GRAM <= key.length; i++) grams.add(key.slice(i, i + GRAM))
  }
  return grams
}
