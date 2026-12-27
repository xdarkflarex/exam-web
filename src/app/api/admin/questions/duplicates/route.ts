import type { SupabaseClient } from '@supabase/supabase-js'
import type { NextRequest } from 'next/server'
import { chunk, fetchAll } from '@/lib/analytics/fetch-all'
import { json, requireAdmin } from '@/lib/questions/audit-server'
import {
  mergeProblem,
  parseReviewAction,
  type DismissedPair,
  type MergedQuestion,
  type ReviewAction,
} from '@/lib/questions/duplicate-review'
import { readReviewQueue } from '@/lib/questions/duplicate-scan-server'

/**
 * /api/admin/questions/duplicates
 *
 * GET              các cặp nghi trùng đang chờ duyệt, kèm nội dung hai câu
 * GET ?view=done   những gì đã quyết: câu đã gộp, và cặp "không phải trùng"
 * POST             `merge`, `dismiss` hoặc `restore`, xem `ReviewAction`
 *
 * GỘP KHÔNG XOÁ: câu bị gộp chỉ ẩn khỏi chỗ chọn câu, đề cũ và bài cũ giữ nguyên.
 */

export const dynamic = 'force-dynamic'

const STALE = {
  error: 'Danh sách đã thay đổi từ lúc thầy mở trang. Tải lại rồi xem lại chỗ này.',
  code: 'STALE',
}

const excerpt = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 200)

export async function GET(request: NextRequest) {
  const guard = await requireAdmin()
  if (!guard.ok) return guard.response
  const { admin } = guard.ctx

  try {
    if (request.nextUrl.searchParams.get('view') === 'done') {
      return json({ code: 'OK', ...(await readDecisions(admin)) })
    }
    return json({ code: 'OK', ...(await readReviewQueue(admin)) })
  } catch (error) {
    console.error('[duplicates]', error instanceof Error ? error.message : 'unknown')
    return json({ error: 'Không đọc được danh sách câu trùng.', code: 'QUERY_FAILED' }, 500)
  }
}

async function readDecisions(admin: SupabaseClient) {
  const [merged, dismissed] = await Promise.all([
    fetchAll<MergedQuestion>((from, to) =>
      admin
        .from('questions')
        .select('id, content, merged_into, merged_at')
        .not('merged_into', 'is', null)
        .order('merged_at', { ascending: false })
        .order('id')
        .range(from, to)
    ),
    fetchAll<DismissedPair>((from, to) =>
      admin
        .from('question_duplicate_pairs')
        .select(
          'a_id, b_id, kind, dismissed_at, a:questions!question_duplicate_pairs_a_id_fkey(content), b:questions!question_duplicate_pairs_b_id_fkey(content)'
        )
        .not('dismissed_at', 'is', null)
        .order('dismissed_at', { ascending: false })
        .order('a_id')
        .order('b_id')
        .range(from, to)
        .overrideTypes<DismissedPair[], { merge: false }>()
    ),
  ])
  return {
    merged: merged.map((question) => ({ ...question, content: excerpt(question.content) })),
    dismissed: dismissed.map((pair) => ({
      ...pair,
      a: pair.a && { content: excerpt(pair.a.content) },
      b: pair.b && { content: excerpt(pair.b.content) },
    })),
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireAdmin()
  if (!guard.ok) return guard.response

  const action = parseReviewAction(await request.json().catch(() => null))
  if (!action) return json({ error: 'Dữ liệu gửi lên không hợp lệ.', code: 'BAD_REQUEST' }, 400)

  try {
    return await apply(guard.ctx.admin, action)
  } catch (error) {
    console.error('[duplicates]', action.action, error instanceof Error ? error.message : 'unknown')
    return json({ error: 'Không ghi được. Tải lại trang để xem danh sách hiện tại.', code: 'UPDATE_FAILED' }, 500)
  }
}

async function apply(admin: SupabaseClient, action: ReviewAction) {
  if (action.action === 'merge') {
    const problem = mergeProblem(action.merges, (await readReviewQueue(admin)).pairs)
    if (problem === 'gone') return json(STALE, 409)
    if (problem === 'one_by_one') {
      return json({ error: 'Cặp có chỗ lệch thì phải gộp từng cặp một.', code: 'ONE_BY_ONE' }, 409)
    }
    const { data, error } = await admin.rpc('merge_duplicate_questions', {
      p_drop: action.merges.map((merge) => merge.drop),
      p_keep: action.merges.map((merge) => merge.keep),
    })
    if (error?.message.includes('QUESTION_GONE_OR_MERGED')) return json(STALE, 409)
    if (error) throw new Error(error.message)
    return json({ code: 'OK', ...(data as { merged: number; merged_at: string }) })
  }

  if (action.action === 'dismiss') {
    const { error } = await admin.rpc('dismiss_question_duplicate_pairs', {
      p_a: action.pairs.map((pair) => pair.a),
      p_b: action.pairs.map((pair) => pair.b),
      p_dismissed: action.dismissed,
    })
    if (error) throw new Error(error.message)
    return json({ code: 'OK' })
  }

  // Bỏ gộp. Chia khúc vì `.in(...)` nằm trong URL; bấm lại cũng ra cùng kết quả.
  for (const ids of chunk(action.ids, 100)) {
    const { error } = await admin
      .from('questions')
      .update({ merged_into: null, merged_at: null })
      .in('id', ids)
    if (error) throw new Error(error.message)
  }
  return json({ code: 'OK' })
}
