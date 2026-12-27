/** Phần chạm database của bộ quét câu trùng. Luật nằm ở `duplicates/`, hàm SQL ở migration 20261230. */

import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAll } from '../analytics/fetch-all.ts'
import { toReviewQueue, type DuplicateQueueRow, type ReviewQueue } from './duplicate-review.ts'
import type { DuplicateQuestion } from './duplicates/features.ts'
import { DUPLICATE_RULES_VERSION } from './duplicates/rules.ts'
import { contentHash, scanDuplicates } from './duplicates/scan.ts'

export interface ScanSummary {
  scanned: number
  /** Số cặp chờ duyệt sau lượt này, và trong đó bao nhiêu cặp mới. */
  pairs: number
  new: number
}

/**
 * Đọc mọi câu chưa gộp. Đọc thiếu thì ném lỗi: lượt quét ghi đè danh sách cặp, nên
 * quét trên nửa kho sẽ xoá các cặp của nửa còn lại.
 */
async function readBank(admin: SupabaseClient): Promise<DuplicateQuestion[]> {
  const { count, error } = await admin
    .from('questions')
    .select('id', { count: 'exact', head: true })
    .is('merged_into', null)
  if (error || count === null) throw new Error(`Không đếm được câu hỏi: ${error?.message ?? 'thiếu số đếm'}`)

  const questions = await fetchAll<DuplicateQuestion>((from, to) =>
    admin
      .from('questions')
      .select('id, question_type, content, tikz_code, tikz_image_url, answers(content, is_correct)')
      .is('merged_into', null)
      .order('id')
      .range(from, to)
  )
  if (questions.length < count) throw new Error(`Chỉ đọc được ${questions.length}/${count} câu hỏi.`)
  return questions
}

/** Quét cả kho rồi ghi kết quả. Chạy lại bao nhiêu lần cũng không sinh dòng thừa. */
export async function runDuplicateScan(
  admin: SupabaseClient,
  source: 'dinh_ky' | 'tay'
): Promise<ScanSummary> {
  const startedAt = performance.now()
  const questions = await readBank(admin)
  const { scanned, pairs } = scanDuplicates(questions)
  const hashes = new Map(questions.map((question) => [question.id, contentHash(question)]))

  const { data, error } = await admin.rpc('record_question_duplicate_scan', {
    p_source: source,
    p_rules_version: DUPLICATE_RULES_VERSION,
    p_scanned: scanned,
    p_duration_ms: Math.round(performance.now() - startedAt),
    p_pairs: pairs.map((pair) => ({
      a: pair.a,
      b: pair.b,
      kind: pair.kind,
      reason: pair.reason,
      similarity: pair.text,
      differences: pair.differences,
      a_hash: hashes.get(pair.a),
      b_hash: hashes.get(pair.b),
    })),
  })
  if (error) throw new Error(`Không ghi được lượt quét: ${error.message}`)
  return data as ScanSummary
}

export async function readReviewQueue(admin: SupabaseClient): Promise<ReviewQueue> {
  const { data, error } = await admin.rpc('get_question_duplicate_queue')
  if (error) throw new Error(`Không đọc được hàng chờ: ${error.message}`)
  return toReviewQueue(data as DuplicateQueueRow)
}
