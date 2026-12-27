import assert from 'node:assert/strict'
import test from 'node:test'
import type { DuplicateKind, PairDifference } from './duplicates/rules.ts'
import { contentHash } from './duplicates/scan.ts'
import {
  mergeProblem,
  mergesOf,
  parseReviewAction,
  reviewItems,
  toReviewQueue,
  type DuplicateQueueRow,
  type ReviewPair,
} from './duplicate-review.ts'

type Question = DuplicateQueueRow['questions'][number]

const question = (id: string, fields: Partial<Question> = {}): Question => ({
  id,
  question_type: 'short_answer',
  content: `Tính giá trị của biểu thức số ${id}.`,
  source_exam: null,
  tikz_code: null,
  tikz_image_url: null,
  created_at: null,
  has_solution: false,
  uses: 0,
  taxonomy: 'Hàm số › Cực trị',
  answers: [{ id: `${id}-1`, content: '5', is_correct: true }],
  ...fields,
})

const LAST_SCAN = '2026-12-27T03:00:00+00:00'
const oneWord: PairDifference[] = [{ kind: 'tu_ngu', a: ['lớn'], b: ['nhỏ'] }]

function row(
  questions: Question[],
  pairs: Array<[a: string, b: string, kind?: DuplicateKind, differences?: PairDifference[]]>
): DuplicateQueueRow {
  const byId = new Map(questions.map((item) => [item.id, item]))
  const hash = (id: string) => contentHash(byId.get(id) as Question)
  return {
    run: { source: 'tay', scanned: 10, pair_count: pairs.length, new_count: 0, duration_ms: 1, finished_at: LAST_SCAN },
    pending_count: pairs.length,
    merged_count: 0,
    questions,
    pairs: pairs.map(([a, b, kind = 'trung', differences = []]) => ({
      a_id: a,
      b_id: b,
      kind,
      reason: '',
      differences,
      a_hash: hash(a),
      b_hash: hash(b),
      found_at: '2026-12-01T03:00:00+00:00',
    })),
  }
}

const itemsOf = (data: DuplicateQueueRow) => reviewItems(toReviewQueue(data))
const idsIn = (items: Array<{ ids: string[] }>) => items.map((item) => item.ids.join('+'))

test('câu sửa sau lượt quét thì cặp của nó rời danh sách, chờ quét lại', () => {
  const data = row([question('a'), question('b'), question('c'), question('d')], [['a', 'b'], ['c', 'd']])
  data.questions[0] = { ...data.questions[0], answers: [{ id: 'a-1', content: '7', is_correct: true }] }
  const queue = toReviewQueue(data)
  assert.deepEqual(queue.pairs.map((pair) => pair.a), ['c'])
  assert.equal(queue.staleCount, 1)
  assert.deepEqual(queue.questions.map((item) => item.id), ['c', 'd'])
})

test('không gửi mã TikZ xuống trang, chỉ báo câu có hình hay không', () => {
  const data = row(
    [question('a', { tikz_code: '\\draw (0,0);' }), question('b', { tikz_image_url: 'x.svg' }), question('c', { tikz_code: ' ' })],
    [['a', 'b'], ['a', 'c']]
  )
  const { questions } = toReviewQueue(data)
  assert.deepEqual(questions.map((item) => item.has_figure), [true, true, false])
  assert.ok(questions.every((item) => !('tikz_code' in item)))
})

test('chỉ cặp thấy lần đầu ở lượt gần nhất mới là cặp mới', () => {
  const data = row([question('a'), question('b'), question('c')], [['a', 'b'], ['b', 'c']])
  data.pairs[1].found_at = LAST_SCAN
  const flags = (row: DuplicateQueueRow) => toReviewQueue(row).pairs.map((pair) => pair.isNew)
  assert.deepEqual(flags(data), [false, true])
  assert.deepEqual(flags({ ...data, run: null }), [false, false])
  // Lượt quét đầu tiên: mọi cặp đều thấy lần đầu.
  data.pairs[0].found_at = LAST_SCAN
  assert.deepEqual(flags({ ...data, run: data.run && { ...data.run, new_count: 2 } }), [false, false])
})

test('cặp mới lên đầu thẻ, phần còn lại giữ thứ tự', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'u', 'v', 'x', 'y']
  const data = row(ids.map((id) => question(id)), [
    ['a', 'b', 'nhin_hinh'], ['c', 'd', 'nhin_hinh'], ['e', 'f', 'nhin_hinh'], ['u', 'v'], ['x', 'y'],
  ])
  data.pairs[2].found_at = LAST_SCAN
  data.pairs[4].found_at = LAST_SCAN
  assert.deepEqual(idsIn(itemsOf(data).nhin_hinh), ['e+f', 'a+b', 'c+d'])
  assert.deepEqual(idsIn(itemsOf(data).gop_loat), ['x+y', 'u+v'])
})

test('mỗi cặp nằm ở đúng một thẻ', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n']
  const items = itemsOf(
    row(ids.map((id) => question(id)), [
      ['a', 'b', 'lech_dap_an'],
      ['c', 'd', 'trung'],
      ['e', 'f', 'viet_khac'],
      ['g', 'h', 'viet_khac', oneWord],
      ['i', 'j', 'nhin_hinh'],
      ['k', 'l', 'mot_phan'],
      ['m', 'n', 'khac_dang'],
    ])
  )
  assert.deepEqual(idsIn(items.lech_dap_an), ['a+b'])
  assert.deepEqual(idsIn(items.gop_loat), ['c+d', 'e+f'])
  assert.deepEqual(idsIn(items.co_cho_lech), ['g+h'])
  assert.deepEqual(idsIn(items.nhin_hinh), ['i+j'])
  assert.deepEqual(idsIn(items.giu_ca_hai), ['k+l', 'm+n'])
})

test('nhóm gộp loạt phải trùng đủ đôi một; bắc cầu thì xem từng cặp', () => {
  const questions = ['a', 'b', 'c', 'x', 'y', 'z'].map((id) => question(id))
  const items = itemsOf(row(questions, [['a', 'b'], ['a', 'c'], ['b', 'c'], ['x', 'y'], ['y', 'z']]))
  assert.deepEqual(idsIn(items.gop_loat), ['a+b+c'])
  assert.equal(items.gop_loat[0].pairs.length, 3)
  assert.deepEqual(idsIn(items.co_cho_lech), ['x+y', 'y+z'])
})

test('gợi ý giữ câu có lời giải, và báo khi hai câu phân loại khác nhau', () => {
  const [item, other] = itemsOf(
    row(
      [question('a'), question('b', { has_solution: true, taxonomy: null }), question('c'), question('d')],
      [['a', 'b'], ['c', 'd']]
    )
  ).gop_loat
  assert.equal(item.suggestedKeeper, 'b')
  assert.equal(item.sameTaxonomy, false)
  assert.equal(other.sameTaxonomy, true)
})

test('gộp theo câu thầy chọn giữ, không chọn thì theo gợi ý', () => {
  const items = itemsOf(row(['a', 'b', 'c', 'x', 'y'].map((id) => question(id)), [['a', 'b'], ['a', 'c'], ['b', 'c'], ['x', 'y']])).gop_loat
  assert.deepEqual(mergesOf(items, { [items[0].key]: 'b' }), [
    { drop: 'a', keep: 'b' },
    { drop: 'c', keep: 'b' },
    { drop: 'y', keep: 'x' },
  ])
})

test('chỉ gộp cặp còn trong danh sách; gộp nhiều thì mọi cặp phải không có chỗ lệch', () => {
  const pair = (a: string, b: string, kind: DuplicateKind = 'trung', differences: PairDifference[] = []): ReviewPair => ({
    a, b, kind, reason: '', differences, isNew: false,
  })
  const pairs = [pair('a', 'b'), pair('c', 'd'), pair('e', 'f', 'viet_khac', oneWord), pair('g', 'h', 'lech_dap_an')]
  assert.equal(mergeProblem([{ drop: 'b', keep: 'a' }, { drop: 'c', keep: 'd' }], pairs), null)
  assert.equal(mergeProblem([{ drop: 'f', keep: 'e' }], pairs), null)
  assert.equal(mergeProblem([{ drop: 'a', keep: 'c' }], pairs), 'gone')
  assert.equal(mergeProblem([{ drop: 'a', keep: 'b' }, { drop: 'e', keep: 'f' }], pairs), 'one_by_one')
  assert.equal(mergeProblem([{ drop: 'a', keep: 'b' }, { drop: 'g', keep: 'h' }], pairs), 'one_by_one')
})

test('đọc body: nhận đúng ba hành động, bỏ trường thừa, từ chối mọi thứ khác', () => {
  assert.deepEqual(parseReviewAction({ action: 'merge', merges: [{ drop: 'a', keep: 'b', x: 1 }], x: 1 }), {
    action: 'merge',
    merges: [{ drop: 'a', keep: 'b' }],
  })
  assert.deepEqual(parseReviewAction({ action: 'dismiss', pairs: [{ a: 'a', b: 'b' }], dismissed: false }), {
    action: 'dismiss',
    pairs: [{ a: 'a', b: 'b' }],
    dismissed: false,
  })
  assert.deepEqual(parseReviewAction({ action: 'restore', ids: ['a'] }), { action: 'restore', ids: ['a'] })
  for (const body of [
    null, 'x', [], {}, { action: 'xoa', ids: ['a'] },
    { action: 'merge', merges: [] }, { action: 'merge', merges: [{ drop: 'a' }] }, { action: 'merge', merges: [null] },
    { action: 'merge', merges: [{ drop: 'a', keep: ' ' }] }, { action: 'merge', merges: { drop: 'a', keep: 'b' } },
    { action: 'dismiss', pairs: [{ a: 'a', b: 'b' }] }, { action: 'restore', ids: [1] }, { action: 'restore', ids: [] },
    { action: 'restore', ids: Array.from({ length: 3001 }, (_, i) => `q${i}`) },
  ]) {
    assert.equal(parseReviewAction(body), null, JSON.stringify(body)?.slice(0, 80))
  }
})
