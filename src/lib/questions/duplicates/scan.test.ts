import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  MISREAD_STEM,
  OTHER_QUESTION,
  SAME_QUESTION,
  WRONG_KEY,
  seededRandom,
  shuffle,
  type Mutation,
} from '../../../../fixtures/question-duplicates/mutations.ts'
import { QUESTIONS, question } from '../../../../fixtures/question-duplicates/questions.ts'
import { featuresOf, type DuplicateQuestion } from './features.ts'
import {
  canMergeInBulk,
  checkIncoming,
  contentHash,
  groupPairs,
  sameTemplateGroups,
  scanDuplicates,
  suggestKeeper,
  type DuplicatePair,
} from './scan.ts'

// ---------------------------------------------------------------------------
// Bất biến, thử bằng cách sửa từng câu mẫu theo nhiều hạt giống
// ---------------------------------------------------------------------------

/** Sửa mọi câu mẫu bằng 12 hạt giống; trả về cặp (câu gốc, câu sửa), `undefined` là không báo. */
function trial(mutation: Mutation): Array<{ changed: DuplicateQuestion; pair: DuplicatePair | undefined }> {
  const results = []
  for (let seed = 1; seed <= 12; seed++) {
    const random = seededRandom(seed)
    for (const original of QUESTIONS) {
      const changed = mutation(original, random)
      if (!changed) continue
      const [pair] = scanDuplicates([original, { ...changed, id: `${original.id}-sua` }]).pairs
      results.push({ changed, pair })
    }
  }
  assert.ok(results.length >= 60, `phép sửa này chỉ dùng được cho ${results.length} câu mẫu`)
  return results
}

test('chỉ khác nguồn đề, thứ tự phương án hay cách gõ: luôn là trung và gộp loạt được', () => {
  for (const name of ['doi_nguon', 'dao_phuong_an', 'cach_viet'] as const) {
    for (const { changed, pair } of trial(SAME_QUESTION[name])) {
      assert.equal(pair?.kind, 'trung', `${name}: ${changed.content}`)
      assert.ok(canMergeInBulk(pair), `${name}: ${JSON.stringify(pair.differences)}`)
    }
  }
})

test('gõ sai vài chữ: phần lớn vẫn bắt được', () => {
  for (const name of ['loi_go', 'tat_ca'] as const) {
    const results = trial(SAME_QUESTION[name])
    const caught = results.filter(({ pair }) => pair?.kind === 'trung' || pair?.kind === 'viet_khac')
    assert.ok(caught.length >= 0.85 * results.length, `${name}: ${caught.length}/${results.length}`)
  }
})

test('đề sai một chỗ mà đáp án giữ nguyên: không bao giờ là trung, không bao giờ gộp loạt', () => {
  for (const [name, mutation] of Object.entries(MISREAD_STEM)) {
    for (const { changed, pair } of trial(mutation)) {
      assert.notEqual(pair?.kind, 'trung', `${name}: ${changed.content}`)
      assert.ok(!pair || !canMergeInBulk(pair), `${name}: ${changed.content}`)
    }
  }
})

test('đề khác và đáp án cũng khác: không bao giờ là cùng một bài', () => {
  for (const [name, mutation] of Object.entries(OTHER_QUESTION)) {
    for (const { changed, pair } of trial(mutation)) {
      assert.ok(pair?.kind !== 'trung' && pair?.kind !== 'viet_khac', `${name}: ${changed.content}`)
    }
  }
})

test('cùng đề mà đáp án đánh khác: luôn là lech_dap_an, không gộp loạt được', () => {
  for (const { changed, pair } of trial(WRONG_KEY.doi_dap_an)) {
    assert.equal(pair?.kind, 'lech_dap_an', String(changed.content))
    assert.ok(!canMergeInBulk(pair))
  }
})

// ---------------------------------------------------------------------------
// Quét kho và kiểm câu sắp nhập
// ---------------------------------------------------------------------------

const copyOf = (id: string, copyId: string): DuplicateQuestion => ({
  ...question(id),
  id: copyId,
  content: `(Sở Lạng Sơn 2027) ${question(id).content}`,
})

test('các câu mẫu khác nhau hết, nên quét không báo cặp nào', () => {
  const scan = scanDuplicates(QUESTIONS)
  assert.deepEqual(scan.pairs, [])
  assert.equal(scan.scanned, QUESTIONS.length)
})

test('kết quả không phụ thuộc thứ tự câu, và câu đọc lặp không trùng với chính nó', () => {
  const bank = [...QUESTIONS, copyOf('tn-tich-phan', 'b1'), copyOf('tl-loi-nhuan', 'a1')]
  const { pairs } = scanDuplicates(bank)
  assert.deepEqual(pairs.map(({ a, b }) => [a, b]), [['a1', 'tl-loi-nhuan'], ['b1', 'tn-tich-phan']])
  assert.deepEqual(scanDuplicates(shuffle(bank, seededRandom(3))).pairs, pairs)
  assert.deepEqual(scanDuplicates([...bank, ...bank]).pairs, pairs)
})

test('không vỡ với kho rỗng, một câu, câu rỗng và câu thiếu trường', () => {
  assert.deepEqual(scanDuplicates([]), { scanned: 0, compared: 0, pairs: [] })
  assert.deepEqual(scanDuplicates([question('tn-xac-suat')]).pairs, [])
  const empty = ['e1', 'e2', 'e3'].map((id) => ({ id, question_type: 'multiple_choice', content: '' }))
  assert.deepEqual(scanDuplicates(empty).pairs, [])
  const bare = { id: 'n1', question_type: 'short_answer', content: null, answers: null }
  assert.deepEqual(scanDuplicates([bare, { ...bare, id: 'n2' }]).pairs, [])
})

test('kiểm câu sắp nhập: thấy bản đã có trong kho và bản trùng trong cùng lô', () => {
  const bank = QUESTIONS.map(featuresOf)
  const fresh = { ...question('tu-khao-sat'), id: 'moi', content: 'Tính đạo hàm của hàm số $y=x\\ln x$ tại điểm $x=1$.' }
  const checks = checkIncoming([copyOf('tn-tich-phan', 'nhap-1'), copyOf('tn-tich-phan', 'nhap-2'), fresh], bank)

  const found = Object.fromEntries(checks.map(({ id, pairs }) => [id, pairs.flatMap(({ a, b }) => [a, b]).filter((x) => x !== id).sort()]))
  assert.deepEqual(found, {
    'nhap-1': ['nhap-2', 'tn-tich-phan'],
    'nhap-2': ['nhap-1', 'tn-tich-phan'],
    moi: [],
  })
})

test('kiểm câu đang sửa thì không báo trùng với chính nó trong kho', () => {
  const [check] = checkIncoming([question('tn-tich-phan')], QUESTIONS.map(featuresOf))
  assert.deepEqual(check, { id: 'tn-tich-phan', pairs: [] })
})

// ---------------------------------------------------------------------------
// Nhóm, câu nên giữ, cùng dạng
// ---------------------------------------------------------------------------

test('gom nhóm bắc cầu, và nói rõ nhóm nào không trọn', () => {
  assert.deepEqual(groupPairs([]), [])
  assert.deepEqual(
    groupPairs([{ a: 'c', b: 'd' }, { a: 'b', b: 'c' }, { a: 'x', b: 'y' }, { a: 'p', b: 'q' }, { a: 'q', b: 'r' }, { a: 'p', b: 'r' }]),
    [
      { ids: ['b', 'c', 'd'], complete: false },
      { ids: ['p', 'q', 'r'], complete: true },
      { ids: ['x', 'y'], complete: true },
    ]
  )
})

test('gợi ý câu nên giữ: lời giải, rồi hình, rồi số lần dùng, rồi câu nhập trước', () => {
  const base = { hasSolution: false, hasFigure: false, uses: 0, createdAt: '2026-05-01T00:00:00Z' }
  assert.equal(suggestKeeper([]), null)
  assert.equal(suggestKeeper([{ ...base, id: 'a', uses: 9 }, { ...base, id: 'b', hasSolution: true }]), 'b')
  assert.equal(suggestKeeper([{ ...base, id: 'a', uses: 9 }, { ...base, id: 'b', hasFigure: true }]), 'b')
  assert.equal(suggestKeeper([{ ...base, id: 'a' }, { ...base, id: 'b', uses: 1 }]), 'b')
  assert.equal(suggestKeeper([{ ...base, id: 'a' }, { ...base, id: 'b', createdAt: '2026-04-01T00:00:00Z' }]), 'b')
  assert.equal(suggestKeeper([{ ...base, id: 'b' }, { ...base, id: 'a' }]), 'a')
  assert.equal(suggestKeeper([{ ...base, id: 'a', createdAt: null }, { ...base, id: 'b' }]), 'b')
})

test('cùng dạng khác số được gom riêng, không lẫn với câu trùng', () => {
  const original = question('tn-cap-so-cong')
  const variant = { ...original, id: 'cung-dang', content: 'Cho cấp số cộng $(u_n)$ có $u_1=9$ và công sai $d=2$. Giá trị của $u_{15}$ bằng' }
  assert.deepEqual(sameTemplateGroups([...QUESTIONS, variant]), [['cung-dang', 'tn-cap-so-cong']])

  // Bản chép y nguyên cũng cùng bộ xương, nhưng đã báo là trùng rồi thì thôi.
  const bank = [original, copyOf('tn-cap-so-cong', 'ban-sao')]
  assert.deepEqual(sameTemplateGroups(bank, scanDuplicates(bank).pairs), [])

  // Đề không có con số nào thì không phải một dạng bài.
  const noNumber = (id: string) => ({ id, question_type: 'multiple_choice', content: 'Mệnh đề nào dưới đây đúng?' })
  assert.deepEqual(sameTemplateGroups([noNumber('m1'), noNumber('m2')]), [])
})

// ---------------------------------------------------------------------------
// Dấu vân tay
// ---------------------------------------------------------------------------

test('dấu vân tay đổi khi và chỉ khi nội dung đổi', () => {
  const original = question('tn-tich-phan')
  const hash = contentHash(original)
  assert.match(hash, /^[0-9a-f]{16}$/)

  const answers = original.answers ?? []
  assert.equal(contentHash({ ...original, id: 'ma-khac' }), hash)
  assert.equal(contentHash({ ...original, content: `  ${original.content}\n` }), hash)
  assert.equal(contentHash({ ...original, content: (original.content ?? '').normalize('NFD') }), hash)
  assert.equal(contentHash({ ...original, answers: [...answers].reverse() }), hash)
  assert.equal(contentHash({ ...original, answers: answers.map((a) => ({ ...a, is_correct: a.is_correct ? 1 : 0 })) }), hash)

  const changes: Array<Partial<DuplicateQuestion>> = [
    { content: (original.content ?? '').replace('6', '7') },
    { question_type: 'short_answer' },
    { tikz_code: '\\draw (0,0)--(1,1);' },
    { answers: answers.slice(1) },
    { answers: answers.map((a, i) => ({ ...a, is_correct: i === 1 })) },
  ]
  for (const change of changes) assert.notEqual(contentHash({ ...original, ...change }), hash, JSON.stringify(change))
})

test('dấu vân tay đứng yên: đổi hàm băm là quên hết quyết định đã duyệt', () => {
  assert.equal(
    contentHash({
      id: 'x',
      question_type: 'short_answer',
      content: 'Tính  $1+1$.',
      answers: [{ content: '2', is_correct: true }],
    }),
    '89e2959cb263e8cb'
  )
})
