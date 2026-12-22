/**
 * Test prompt và parser chấm tự luận.
 *
 * Hai thứ cần canh: thứ tự trường trong schema (đổi lại là AI đoán tổng trước
 * khi chấm), và cách xử lý khi tổng lệch — giữ lại điểm tiêu chí cho giáo viên
 * xem nhưng không bao giờ để kết quả đó tự chốt.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decideFinalization } from '../essay-ai/auto-finalize.ts'
import {
  TOTAL_MISMATCH_REASON,
  buildEssayGradingPrompt,
  parseEssayGradingSuggestion,
} from './prompt.ts'

const REF = 'a'.repeat(64)
const RUBRIC = [
  { criterion_id: 'c1', title: 'Ý a', description: 'Tìm nguyên hàm.', max_score: 1.5 },
  { criterion_id: 'c2', title: 'Ý b', description: 'Tìm hằng số.', max_score: 0.5 },
]
const EXPECTED = { gradingRef: REF, rubricVersion: 1, rubric: RUBRIC, maxScore: 2 }

function response(overrides: Record<string, unknown> = {}, points: [number, number] = [1.25, 0.5]) {
  return JSON.stringify({
    schema_version: 'essay-grade-result.v1',
    grading_ref: REF,
    rubric_version: 1,
    outcome: 'suggested',
    criteria: points.map((awarded, index) => ({
      criterion_id: RUBRIC[index].criterion_id,
      evidence: 'trích bài làm',
      feedback: 'nhận xét',
      awarded_points: awarded,
    })),
    suggested_score: 1.75,
    confidence: 1,
    overall_feedback_vi: 'Tốt.',
    review_reasons: [],
    ...overrides,
  })
}

const parse = (raw: string) => parseEssayGradingSuggestion(raw, EXPECTED)

test('schema trong prompt: chấm từng tiêu chí trước, tổng điểm sau', () => {
  const prompt = buildEssayGradingPrompt({
    gradingRef: REF,
    rubricVersion: 1,
    question: 'Đề',
    referenceAnswer: 'Đáp án',
    studentAnswer: 'Bài làm',
    rubric: RUBRIC,
    maxScore: 2,
  })
  // Chỉ soi khối schema, không soi phần quy tắc hay dữ liệu chấm.
  const schema = prompt.slice(prompt.indexOf('theo schema:'), prompt.indexOf('DỮ LIỆU CHẤM'))
  const positions = ['criteria', 'evidence', 'feedback', 'awarded_points', 'suggested_score', 'confidence'].map(
    (key) => schema.indexOf(`"${key}"`)
  )
  assert.ok(positions.every((position) => position >= 0))
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b))
  assert.match(prompt, /suggested_score phải bằng đúng tổng các awarded_points/)
})

test('tổng khớp: giữ nguyên outcome và điểm', () => {
  const result = parse(response())
  assert.equal(result.outcome, 'suggested')
  assert.equal(result.suggested_score, 1.75)
  assert.deepEqual(result.review_reasons, [])
})

test('thứ tự trường cũ vẫn đọc được', () => {
  const { suggested_score, confidence, ...rest } = JSON.parse(response())
  assert.equal(parse(JSON.stringify({ suggested_score, confidence, ...rest })).suggested_score, 1.75)
})

for (const claimed of [2, 1.5, 0]) {
  test(`AI ghi tổng ${claimed} nhưng tiêu chí cộng ra 1,75: lấy tiêu chí, ép người xem`, () => {
    const result = parse(response({ suggested_score: claimed, review_reasons: ['lý do của AI'] }))
    assert.equal(result.suggested_score, 1.75)
    assert.equal(result.outcome, 'needs_human_review')
    assert.ok(result.review_reasons[0].startsWith(TOTAL_MISMATCH_REASON))
    assert.equal(result.review_reasons[1], 'lý do của AI')
  })
}

test('tổng lệch thì KHÔNG tự chốt, dù mọi cổng khác đều mở và confidence = 1', () => {
  const decide = (raw: string) =>
    decideFinalization({
      flags: { enabled: true, autoFinalize: true, confidenceMin: 0, monthlyCostCapUsd: 10 },
      ocr: { kind: 'typed' },
      grade: {
        suggestion: parse(raw),
        provider: 'deepseek',
        model: 'deepseek-chat',
        inputHash: 'b'.repeat(64),
        responseHash: 'c'.repeat(64),
        promptTokens: 1,
        completionTokens: 1,
        estimatedCostUsd: 0,
        latencyMs: 1,
      },
      injectionSignals: [],
      truncatedChars: 0,
      monthToDateCostUsd: 0,
      overrideGuard: { blocked: false },
    })

  // Đối chứng: cùng đầu vào, tổng khớp thì chốt được.
  assert.equal(decide(response()).action, 'auto_finalize')

  const decision = decide(response({ suggested_score: 2 }))
  assert.equal(decision.action, 'pending_review')
  assert.equal(decision.score, null)
  assert.deepEqual(decision.triggers, ['model_requested_review'])
})

test('mọi hàng rào còn lại vẫn từ chối cả kết quả', () => {
  assert.throws(() => parse(response({ suggested_score: 2.5 })), /Điểm gợi ý vượt giới hạn/)
  assert.throws(() => parse(response({ suggested_score: -1 })), /Điểm gợi ý vượt giới hạn/)
  assert.throws(() => parse(response({}, [1.75, 0])), /Ý a vượt giới hạn/)
  assert.throws(() => parse(response({}, [1.5, -0.25])), /Ý b vượt giới hạn/)
  assert.throws(() => parse(response({ suggested_score: '1.75' })), /Điểm gợi ý không hợp lệ/)
  assert.throws(() => parse(response({ grading_ref: 'khác' })), /không thuộc đúng bài/)
  assert.throws(() => parse(response({ rubric_version: 2 })), /Rubric đã thay đổi/)
  const missing = JSON.parse(response())
  missing.criteria.pop()
  assert.throws(() => parse(JSON.stringify(missing)), /chưa chấm đủ/)
  // Rubric cấu hình lệch thang: tổng tiêu chí không được lách qua maxScore.
  assert.throws(
    () => parseEssayGradingSuggestion(response(), { ...EXPECTED, maxScore: 1.5 }),
    /vượt giới hạn/
  )
  assert.throws(
    () => parseEssayGradingSuggestion(response({ suggested_score: 1 }), { ...EXPECTED, maxScore: 1.5 }),
    /Tổng điểm tiêu chí vượt giới hạn/
  )
})
