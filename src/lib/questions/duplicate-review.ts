/**
 * Màn duyệt câu trùng: từ dữ liệu trong database tới các thẻ trên trang, và phép
 * kiểm trước khi gộp. Hàm thuần, dùng chung cho route và trang.
 *
 * Kết quả quét là ảnh chụp lúc quét. Câu có thể đã được sửa sau đó, nên mọi quyết
 * định phải đi qua `toReviewQueue`: cặp nào không còn khớp dấu vân tay thì không
 * được đem ra duyệt, phải quét lại đã.
 */

import type { DuplicateKind, PairDifference } from './duplicates/rules.ts'
import { canMergeInBulk, contentHash, groupPairs, suggestKeeper } from './duplicates/scan.ts'

export interface DuplicateRun {
  source: 'dinh_ky' | 'tay'
  scanned: number
  pair_count: number
  new_count: number
  duration_ms: number
  finished_at: string
}

interface QueuedPair {
  a_id: string
  b_id: string
  kind: DuplicateKind
  reason: string
  differences: PairDifference[]
  a_hash: string
  b_hash: string
  found_at: string
}

interface QueuedQuestion {
  id: string
  question_type: string
  content: string
  source_exam: string | null
  tikz_code: string | null
  tikz_image_url: string | null
  created_at: string | null
  has_solution: boolean
  /** Số đề và bài tập đang dùng câu này. */
  uses: number
  /** Đường phân loại, `null` là chưa phân loại. */
  taxonomy: string | null
  answers: Array<{ id: string; content: string; is_correct: boolean }>
}

/** Đúng hình dạng `get_question_duplicate_queue()` trả về. */
export interface DuplicateQueueRow {
  run: DuplicateRun | null
  pending_count: number
  merged_count: number
  pairs: QueuedPair[]
  questions: QueuedQuestion[]
}

export interface ReviewPair {
  a: string
  b: string
  kind: DuplicateKind
  reason: string
  differences: PairDifference[]
  /** Lượt quét gần nhất mới thấy, giữa những cặp đã thấy từ trước. */
  isNew: boolean
}

export interface ReviewQuestion extends Omit<QueuedQuestion, 'tikz_code'> {
  has_figure: boolean
}

export interface ReviewQueue {
  run: DuplicateRun | null
  /** Tổng số cặp chờ duyệt; lớn hơn `pairs` khi database chỉ trả một phần. */
  pendingCount: number
  mergedCount: number
  /** Số cặp có câu đã sửa sau lượt quét. */
  staleCount: number
  pairs: ReviewPair[]
  questions: ReviewQuestion[]
}

export function toReviewQueue(row: DuplicateQueueRow): ReviewQueue {
  const hashes = new Map(row.questions.map((question) => [question.id, contentHash(question)]))
  const fresh = row.pairs.filter(
    (pair) => hashes.get(pair.a_id) === pair.a_hash && hashes.get(pair.b_id) === pair.b_hash
  )
  const shown = new Set(fresh.flatMap((pair) => [pair.a_id, pair.b_id]))
  // Lượt quét đầu tiên thì cặp nào cũng mới, đánh dấu hết là không đánh dấu gì.
  const newSince = row.run && row.run.new_count < row.run.pair_count ? row.run.finished_at : null
  return {
    run: row.run,
    pendingCount: row.pending_count,
    mergedCount: row.merged_count,
    staleCount: row.pairs.length - fresh.length,
    pairs: fresh.map((pair) => ({
      a: pair.a_id,
      b: pair.b_id,
      kind: pair.kind,
      reason: pair.reason,
      differences: pair.differences,
      // Cùng một transaction nên cùng một `now()`.
      isNew: pair.found_at === newSince,
    })),
    questions: row.questions
      .filter((question) => shown.has(question.id))
      .map(({ tikz_code, ...question }) => ({
        ...question,
        has_figure: Boolean(tikz_code?.trim() || question.tikz_image_url),
      })),
  }
}

// ---------------------------------------------------------------------------
// Các thẻ trên trang
// ---------------------------------------------------------------------------

/** Xếp theo việc cần làm trước. */
export const REVIEW_TABS = ['lech_dap_an', 'gop_loat', 'co_cho_lech', 'nhin_hinh', 'giu_ca_hai'] as const
export type ReviewTab = (typeof REVIEW_TABS)[number]

export interface ReviewItem {
  /** Không đổi giữa các lần tải, để giữ được những thẻ đang chọn. */
  key: string
  ids: string[]
  pairs: ReviewPair[]
  suggestedKeeper: string
  sameTaxonomy: boolean
  isNew: boolean
}

function tabOf(kind: DuplicateKind): ReviewTab {
  if (kind === 'trung' || kind === 'viet_khac') return 'co_cho_lech'
  if (kind === 'mot_phan' || kind === 'khac_dang') return 'giu_ca_hai'
  return kind
}

export function reviewItems(
  queue: Pick<ReviewQueue, 'pairs' | 'questions'>
): Record<ReviewTab, ReviewItem[]> {
  const byId = new Map(queue.questions.map((question) => [question.id, question]))
  const itemOf = (ids: string[], pairs: ReviewPair[]): ReviewItem => {
    const questions = ids.map((id) => byId.get(id)).filter((question) => question !== undefined)
    const keeper = suggestKeeper(
      questions.map((question) => ({
        id: question.id,
        hasSolution: question.has_solution,
        hasFigure: question.has_figure,
        uses: question.uses,
        createdAt: question.created_at,
      }))
    )
    return {
      key: ids.join('\n'),
      ids,
      pairs,
      suggestedKeeper: keeper ?? ids[0],
      sameTaxonomy: new Set(questions.map((question) => question.taxonomy)).size === 1,
      isNew: pairs.some((pair) => pair.isNew),
    }
  }

  const tabs: Record<ReviewTab, ReviewItem[]> = {
    lech_dap_an: [],
    gop_loat: [],
    co_cho_lech: [],
    nhin_hinh: [],
    giu_ca_hai: [],
  }
  // A trùng B, B trùng C mà A không trùng C thì có một cặp máy chưa chắc: xem từng cặp.
  const bulk = queue.pairs.filter(canMergeInBulk)
  const inBulk = new Set<ReviewPair>()
  for (const group of groupPairs(bulk)) {
    if (!group.complete) continue
    const ids = new Set(group.ids)
    const pairs = bulk.filter((pair) => ids.has(pair.a))
    for (const pair of pairs) inBulk.add(pair)
    tabs.gop_loat.push(itemOf(group.ids, pairs))
  }
  for (const pair of queue.pairs) {
    if (!inBulk.has(pair)) tabs[tabOf(pair.kind)].push(itemOf([pair.a, pair.b], [pair]))
  }
  // Cặp mới lên đầu thẻ, phần còn lại giữ nguyên thứ tự.
  for (const tab of REVIEW_TABS) tabs[tab].sort((x, y) => Number(y.isNew) - Number(x.isNew))
  return tabs
}

// ---------------------------------------------------------------------------
// Quyết định của người duyệt
// ---------------------------------------------------------------------------

/** Hai danh sách của thẻ "Đã xử lý"; nội dung đã cắt ngắn. */
export interface MergedQuestion {
  id: string
  content: string
  merged_into: string
  merged_at: string
}

export interface DismissedPair {
  a_id: string
  b_id: string
  kind: DuplicateKind
  dismissed_at: string
  a: { content: string } | null
  b: { content: string } | null
}

export interface Merge {
  drop: string
  keep: string
}

/** Các lệnh gộp của những thẻ này. `keepers` là câu người duyệt chọn giữ, theo `key`. */
export function mergesOf(items: readonly ReviewItem[], keepers: Readonly<Record<string, string>>): Merge[] {
  return items.flatMap((item) => {
    const keep = keepers[item.key] ?? item.suggestedKeeper
    return item.ids.filter((id) => id !== keep).map((drop) => ({ drop, keep }))
  })
}

/**
 * Vì sao chưa gộp được, `null` là gộp được.
 *
 * Phải kiểm lại ở server: người duyệt bấm trên danh sách tải từ trước, và gộp nhiều
 * câu một lúc chỉ dành cho những cặp không có chỗ lệch nào.
 */
export function mergeProblem(
  merges: readonly Merge[],
  pairs: readonly ReviewPair[]
): 'gone' | 'one_by_one' | null {
  const keyOf = (a: string, b: string) => (a < b ? `${a}\n${b}` : `${b}\n${a}`)
  const byKey = new Map(pairs.map((pair) => [keyOf(pair.a, pair.b), pair]))
  const found = merges.map(({ drop, keep }) => byKey.get(keyOf(drop, keep)))
  if (found.some((pair) => pair === undefined)) return 'gone'
  if (merges.length > 1 && !found.every((pair) => pair && canMergeInBulk(pair))) return 'one_by_one'
  return null
}

export type ReviewAction =
  | { action: 'merge'; merges: Merge[] }
  | { action: 'dismiss'; pairs: Array<{ a: string; b: string }>; dismissed: boolean }
  | { action: 'restore'; ids: string[] }

/** Trần cho một lần bấm; cả hàng chờ cũng chỉ có 1500 cặp. */
const MAX_ITEMS = 3000

/** Đọc body của route. `null` là sai hình dạng. */
export function parseReviewAction(body: unknown): ReviewAction | null {
  if (!body || typeof body !== 'object') return null
  const { action, merges, pairs, dismissed, ids } = body as Record<string, unknown>
  const isId = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
  const isList = (value: unknown): value is unknown[] =>
    Array.isArray(value) && value.length > 0 && value.length <= MAX_ITEMS
  const hasIds = <K extends string>(value: unknown, ...keys: K[]): value is Record<K, string> =>
    Boolean(value) && typeof value === 'object' && keys.every((key) => isId((value as Record<string, unknown>)[key]))

  if (action === 'merge' && isList(merges) && merges.every((item) => hasIds(item, 'drop', 'keep'))) {
    return { action, merges: merges.map(({ drop, keep }) => ({ drop, keep })) }
  }
  if (action === 'dismiss' && typeof dismissed === 'boolean' && isList(pairs) && pairs.every((item) => hasIds(item, 'a', 'b'))) {
    return { action, dismissed, pairs: pairs.map(({ a, b }) => ({ a, b })) }
  }
  if (action === 'restore' && isList(ids) && ids.every(isId)) return { action, ids }
  return null
}
