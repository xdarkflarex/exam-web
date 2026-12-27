/**
 * Cửa vào của bộ dò câu trùng: quét cả kho, hoặc kiểm vài câu sắp nhập.
 *
 * KHÔNG có LLM ở đây, và đó là quyết định có chủ đích. Hỏi mô hình "hai câu này
 * có trùng không" cho kết quả khác nhau giữa các lần chạy; công cụ dọn ngân hàng
 * đề phải tất định thì người soạn mới dám tin. Số đo và lý do chọn cách này ở
 * `docs/DUPLICATE_SCAN_PLAN.md`.
 */

import { candidatePairs } from './candidates.ts'
import { featuresOf, isCorrect, type DuplicateQuestion, type QuestionFeatures } from './features.ts'
import type { FigureComparison } from './figure.ts'
import {
  classifyPair,
  differencesBetween,
  type DuplicateKind,
  type PairContext,
  type PairDifference,
} from './rules.ts'

export interface DuplicatePair {
  /** Hai mã câu, `a` luôn đứng trước `b` theo thứ tự chuỗi. */
  a: string
  b: string
  kind: DuplicateKind
  reason: string
  /** Độ giống từ 0 tới 1. */
  text: number
  numbers: number
  math: number
  figure: FigureComparison
  /** Rỗng nghĩa là hai câu chỉ khác cách gõ và từ đệm. */
  differences: PairDifference[]
}

export interface DuplicateScan {
  scanned: number
  /** Số cặp thật sự đem ra so, để thấy phép lọc ứng viên còn chạy đúng. */
  compared: number
  pairs: DuplicatePair[]
}

/** Thứ tự việc cần làm: đáp án lệch có thể là đáp án sai đang phát cho học sinh. */
export const KIND_ORDER: readonly DuplicateKind[] = [
  'lech_dap_an',
  'trung',
  'viet_khac',
  'nhin_hinh',
  'mot_phan',
  'khac_dang',
]

const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const round = (value: number) => Math.round(value * 1000) / 1000

function comparePairs(p: DuplicatePair, q: DuplicatePair): number {
  return (
    KIND_ORDER.indexOf(p.kind) - KIND_ORDER.indexOf(q.kind) ||
    q.text - p.text ||
    byCodeUnit(p.a, q.a) ||
    byCodeUnit(p.b, q.b)
  )
}

function contextOf(questions: readonly QuestionFeatures[]): PairContext {
  const optionSetCount = new Map<string, number>()
  for (const { optionSet } of questions) {
    if (optionSet) optionSetCount.set(optionSet, (optionSetCount.get(optionSet) ?? 0) + 1)
  }
  return { optionSetCount }
}

function comparePair(
  first: QuestionFeatures,
  second: QuestionFeatures,
  context: PairContext
): DuplicatePair | null {
  const [a, b] = first.id < second.id ? [first, second] : [second, first]
  const verdict = classifyPair(a, b, context)
  if (!verdict) return null
  return {
    a: a.id,
    b: b.id,
    kind: verdict.kind,
    reason: verdict.reason,
    text: round(verdict.text),
    numbers: round(verdict.numbers),
    math: round(verdict.math),
    figure: verdict.figure,
    differences: differencesBetween(a, b, verdict.figure),
  }
}

/** Đọc phân trang có thể trả một câu hai lần; câu không thể trùng với chính nó. */
function uniqueById<T extends { id: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>()
  return items.filter((item) => !seen.has(item.id) && seen.add(item.id))
}

/** Quét cả kho. Kết quả không phụ thuộc thứ tự câu đưa vào. */
export function scanDuplicates(questions: readonly DuplicateQuestion[]): DuplicateScan {
  const features = uniqueById(questions).map(featuresOf)
  const context = contextOf(features)
  const candidates = candidatePairs(features)
  const pairs = candidates
    .map(([i, j]) => comparePair(features[i], features[j], context))
    .filter((pair) => pair !== null)
    .sort(comparePairs)
  return { scanned: features.length, compared: candidates.length, pairs }
}

export interface IncomingCheck {
  id: string
  /** Các cặp có câu này, cặp đáng chú ý nhất đứng trước. */
  pairs: DuplicatePair[]
}

/**
 * Kiểm các câu sắp nhập với kho, và với nhau.
 *
 * `bank` nhận đặc trưng tính sẵn để người gọi giữ lại giữa các lần kiểm: tính lại
 * cho cả kho là phần tốn thời gian nhất. Câu trong kho trùng mã với câu sắp nhập
 * được bỏ qua, vì đó là chính câu đang được sửa.
 */
export function checkIncoming(
  incoming: readonly DuplicateQuestion[],
  bank: readonly QuestionFeatures[]
): IncomingCheck[] {
  const fresh = uniqueById(incoming)
  const freshIds = new Set(fresh.map((question) => question.id))
  const existing = bank.filter((question) => !freshIds.has(question.id))
  const all = [...existing, ...fresh.map(featuresOf)]
  const context = contextOf(all)

  const checks = new Map<string, IncomingCheck>(fresh.map(({ id }) => [id, { id, pairs: [] }]))
  for (const [i, j] of candidatePairs(all, { from: existing.length })) {
    const pair = comparePair(all[i], all[j], context)
    if (!pair) continue
    checks.get(pair.a)?.pairs.push(pair)
    checks.get(pair.b)?.pairs.push(pair)
  }
  for (const check of checks.values()) check.pairs.sort(comparePairs)
  return [...checks.values()]
}

/**
 * Cặp mời gộp hàng loạt được: cùng một bài, chỉ khác cách gõ và từ đệm.
 *
 * Đây là chốt duy nhất giữa "chọn tất cả rồi gộp" và một câu bị OCR đọc sai. Mọi
 * chỗ cho gộp nhiều cặp một lúc phải hỏi hàm này, không tự lọc theo `kind`.
 */
export function canMergeInBulk(pair: Pick<DuplicatePair, 'kind' | 'differences'>): boolean {
  return (pair.kind === 'trung' || pair.kind === 'viet_khac') && pair.differences.length === 0
}

// ---------------------------------------------------------------------------
// Nhóm trùng
// ---------------------------------------------------------------------------

export interface DuplicateGroup {
  /** Đã xếp thứ tự. */
  ids: string[]
  /** Mọi cặp trong nhóm đều trùng trực tiếp với nhau, không phải bắc cầu. */
  complete: boolean
}

/** Gom các cặp thành nhóm: A trùng B, B trùng C thì A, B, C chung một nhóm. */
export function groupPairs(pairs: ReadonlyArray<Pick<DuplicatePair, 'a' | 'b'>>): DuplicateGroup[] {
  const parent = new Map<string, string>()
  const rootOf = (id: string): string => {
    let root = id
    while (parent.get(root) !== undefined && parent.get(root) !== root) root = parent.get(root) as string
    parent.set(id, root)
    return root
  }
  for (const { a, b } of pairs) {
    const rootA = rootOf(a)
    const rootB = rootOf(b)
    if (rootA !== rootB) parent.set(rootA < rootB ? rootB : rootA, rootA < rootB ? rootA : rootB)
  }

  const members = new Map<string, Set<string>>()
  const links = new Map<string, Set<string>>()
  for (const { a, b } of pairs) {
    const root = rootOf(a)
    const group = members.get(root) ?? new Set<string>()
    members.set(root, group.add(a).add(b))
    const direct = links.get(root) ?? new Set<string>()
    links.set(root, direct.add(a < b ? `${a}\n${b}` : `${b}\n${a}`))
  }
  return [...members]
    .map(([root, ids]) => ({
      ids: [...ids].sort(byCodeUnit),
      complete: links.get(root)?.size === (ids.size * (ids.size - 1)) / 2,
    }))
    .sort((a, b) => byCodeUnit(a.ids[0], b.ids[0]))
}

/** Những gì cần biết để gợi ý câu nào ở lại. */
export interface KeeperCandidate {
  id: string
  hasSolution: boolean
  hasFigure: boolean
  /** Số đề và bài tập đang dùng câu này. */
  uses: number
  createdAt?: string | null
}

/**
 * Gợi ý câu nên giữ: có lời giải, có hình, đang được dùng nhiều hơn, rồi tới câu
 * nhập trước. Chỉ là gợi ý; người duyệt đổi được.
 */
export function suggestKeeper(candidates: readonly KeeperCandidate[]): string | null {
  const sorted = [...candidates].sort(
    (a, b) =>
      Number(b.hasSolution) - Number(a.hasSolution) ||
      Number(b.hasFigure) - Number(a.hasFigure) ||
      b.uses - a.uses ||
      byCodeUnit(a.createdAt || '9999', b.createdAt || '9999') ||
      byCodeUnit(a.id, b.id)
  )
  return sorted[0]?.id ?? null
}

// ---------------------------------------------------------------------------
// Cùng dạng, khác số
// ---------------------------------------------------------------------------

/**
 * Các câu cùng lời văn, chỉ khác con số.
 *
 * KHÔNG phải câu trùng: phải giữ hết. Chỉ là đừng để hai câu như vậy chung một
 * đề, vì chúng đo cùng một kỹ năng. Bộ xương không có con số nào ("mệnh đề nào
 * đúng?") thì không phải một dạng bài nên không tính.
 */
export function sameTemplateGroups(
  questions: readonly DuplicateQuestion[],
  duplicates: ReadonlyArray<Pick<DuplicatePair, 'a' | 'b'>> = []
): string[][] {
  const groups = new Map<string, QuestionFeatures[]>()
  for (const question of uniqueById(questions).map(featuresOf)) {
    if (!question.template.includes('#')) continue
    const key = `${question.type}|${question.template}`
    const group = groups.get(key)
    if (group) group.push(question)
    else groups.set(key, [question])
  }
  const reported = new Set(duplicates.map(({ a, b }) => (a < b ? `${a}\n${b}` : `${b}\n${a}`)))
  return [...groups.values()]
    .map((group) => group.map((question) => question.id).sort(byCodeUnit))
    .filter((ids) =>
      // Nhóm mà mọi cặp đều đã báo là trùng thì không phải phát hiện mới.
      ids.some((a, i) => ids.slice(i + 1).some((b) => !reported.has(`${a}\n${b}`)))
    )
    .sort((a, b) => b.length - a.length || byCodeUnit(a[0], b[0]))
}

// ---------------------------------------------------------------------------
// Dấu vân tay nội dung
// ---------------------------------------------------------------------------

/** Hai làn 32 bit (cyrb53), đủ để biết một câu đã đổi hay chưa. Không dùng để bảo mật. */
function hash64(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return [h2, h1].map((part) => (part >>> 0).toString(16).padStart(8, '0')).join('')
}

/**
 * Dấu vân tay của mọi thứ ảnh hưởng tới kết luận trùng hay không.
 *
 * Quyết định "không phải trùng" được nhớ theo cặp mã VÀ theo dấu này, nên chỉ hỏi
 * lại khi một trong hai câu đã được sửa. Vì vậy hàm này PHẢI đứng yên: nó cố ý
 * không dùng `canon`, để đổi luật chuẩn hoá không xoá sạch các quyết định cũ.
 * Đổi hàm này là bắt thầy duyệt lại từ đầu.
 */
export function contentHash(question: DuplicateQuestion): string {
  const flat = (text: string | null | undefined) =>
    String(text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
  const answers = (question.answers ?? [])
    .map((answer) => `${isCorrect(answer.is_correct) ? '1' : '0'}${flat(answer.content)}`)
    .sort(byCodeUnit)
  return hash64(
    JSON.stringify([
      question.question_type,
      flat(question.content),
      flat(question.tikz_code),
      answers,
    ])
  )
}
