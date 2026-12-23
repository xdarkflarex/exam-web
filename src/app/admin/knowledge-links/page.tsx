'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ChevronRight, RefreshCw, Search } from 'lucide-react'
import { AdminHeader } from '@/components/admin'
import LessonSelect from '@/components/admin/LessonSelect'
import MathContent, { MathProvider } from '@/components/MathContent'
import {
  getSgkTree,
  getUnplacedQuestions,
  mapQuestionToKnowledge,
  syncSgkQuestionLinks,
  type UnplacedQuestion,
} from '@/lib/theories/actions'
import { sgkLessonLabels, type SgkTreeRow } from '@/lib/theories/sgk-tree'

/**
 * Cây SGK và số câu ngân hàng gắn vào từng bài.
 *
 * Câu được xếp tự động theo quy tắc (migration 20261224); trang này để giáo viên thấy
 * bài nào thiếu câu, câu nào máy đoán chưa chắc, và câu nào chưa có bài.
 */
export default function KnowledgeLinksPage() {
  const [loading, setLoading] = useState(true)
  const [tree, setTree] = useState<SgkTreeRow[]>([])
  const [unplaced, setUnplaced] = useState<{ total: number; questions: UnplacedQuestion[] }>({ total: 0, questions: [] })
  const [choice, setChoice] = useState<Record<string, string>>({})
  const [search, setSearch] = useState('')
  const [reviewOnly, setReviewOnly] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const [treeRows, unplacedRows] = await Promise.all([getSgkTree(), getUnplacedQuestions()])
      setTree(treeRows)
      setUnplaced(unplacedRows)
      setError(null)
    } catch (err) {
      console.error('Lỗi tải cây SGK:', err)
      setError('Không tải được cây SGK. Kiểm tra migration 20261224_sgk_knowledge_tree đã chạy chưa.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0)
    return () => window.clearTimeout(timer)
  }, [refresh])

  const labels = useMemo(() => sgkLessonLabels(tree), [tree])
  const totals = useMemo(() => ({
    placed: tree.reduce((sum, row) => sum + (row.question_count || 0), 0),
    review: tree.reduce((sum, row) => sum + (row.low_confidence_count || 0), 0),
  }), [tree])

  const chapters = useMemo(() => {
    const needle = search.trim().toLowerCase()
    const groups = new Map<string, { grade: string; name: string; rows: SgkTreeRow[] }>()
    for (const row of tree) {
      if (reviewOnly && !row.low_confidence_count) continue
      const label = labels.get(row.theory_id) || row.title
      if (needle && !`${label} ${row.category_name}`.toLowerCase().includes(needle)) continue
      const group = groups.get(row.category_id) || { grade: row.topic_name, name: row.category_name, rows: [] }
      group.rows.push(row)
      groups.set(row.category_id, group)
    }
    return [...groups.entries()]
  }, [labels, reviewOnly, search, tree])

  const handleSync = async () => {
    setMessage(null)
    setError(null)
    setBusy('Đang xếp lại...')
    try {
      const result = await syncSgkQuestionLinks((processed) => setBusy(`Đã xét ${processed} câu...`))
      setMessage(`Đã xét ${result.processed} câu, thay đổi ${result.changed} câu.`)
      await refresh()
    } catch (err) {
      console.error('Lỗi xếp lại câu hỏi:', err)
      setError(err instanceof Error ? err.message : 'Không xếp lại được câu hỏi.')
    } finally {
      setBusy(null)
    }
  }

  const handlePlace = async (questionId: string) => {
    const theoryId = choice[questionId]
    if (!theoryId) return
    setBusy('Đang lưu...')
    setError(null)
    try {
      await mapQuestionToKnowledge({ questionId, theoryId, linkType: 'primary' })
      setMessage(`Đã gắn câu vào "${labels.get(theoryId)}".`)
      await refresh()
    } catch (err) {
      console.error('Lỗi gắn câu hỏi:', err)
      setError(err instanceof Error ? err.message : 'Không gắn được câu hỏi.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <MathProvider>
      <AdminHeader title="Cây SGK và câu hỏi" />
      <div className="min-h-screen bg-slate-50 p-4 dark:bg-slate-950 sm:p-6">
        <div className="mx-auto max-w-5xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {loading ? 'Đang tải...' : (
                <>
                  <strong className="text-slate-800 dark:text-slate-100">{totals.placed}</strong> câu đã có bài
                  {' · '}<strong className="text-amber-700 dark:text-amber-300">{totals.review}</strong> cần xem lại
                  {' · '}<strong className="text-amber-700 dark:text-amber-300">{unplaced.total}</strong> chưa có bài
                </>
              )}
            </p>
            <button
              onClick={() => void handleSync()}
              disabled={busy !== null || loading}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
              title="Chạy lại quy tắc cho cả ngân hàng. Câu bạn đã tự gắn được giữ nguyên."
            >
              <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
              {busy || 'Gắn lại câu hỏi'}
            </button>
          </div>

          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-900/50 dark:bg-green-900/20 dark:text-green-300">
              {message}
            </p>
          )}

          {unplaced.questions.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/50">
              <h2 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-100">
                Câu chưa có bài
                {unplaced.total > unplaced.questions.length && ` (hiện ${unplaced.questions.length}/${unplaced.total})`}
              </h2>
              <ul className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {unplaced.questions.map((question) => (
                  <li key={question.id} className="space-y-2 p-4">
                    <div className="max-h-40 overflow-auto text-sm text-slate-800 dark:text-slate-100">
                      <MathContent content={question.content} />
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                      <label className="min-w-0 flex-1 text-xs text-slate-500">
                        Bài
                        <LessonSelect
                          tree={tree}
                          value={choice[question.id] || ''}
                          onChange={(theoryId) => setChoice((current) => ({ ...current, [question.id]: theoryId }))}
                        />
                      </label>
                      <button
                        onClick={() => void handlePlace(question.id)}
                        disabled={busy !== null || !choice[question.id]}
                        className="rounded-lg border border-teal-600 px-3 py-2 text-sm font-medium text-teal-700 hover:bg-teal-50 disabled:opacity-50 dark:text-teal-300 dark:hover:bg-teal-900/20"
                      >
                        Gắn vào bài
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="relative flex-1">
              <span className="sr-only">Tìm bài</span>
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Tìm bài hoặc chương..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-4 text-sm text-slate-800 outline-none focus:border-teal-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
              />
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={reviewOnly}
                onChange={(event) => setReviewOnly(event.target.checked)}
                className="accent-teal-600"
              />
              Chỉ bài có câu cần xem lại
            </label>
          </div>

          {!loading && !error && chapters.length === 0 && (
            <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">Không có bài phù hợp.</p>
          )}

          {chapters.map(([id, chapter]) => (
            <section key={id} className="rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/50">
              <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-100">
                <span className="mr-2 text-teal-700 dark:text-teal-300">{chapter.grade}</span>
                {chapter.name}
              </h2>
              <ul className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {chapter.rows.map((row) => (
                  <li key={row.theory_id}>
                    <Link
                      href={`/admin/knowledge-links/${row.theory_id}`}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-slate-50 dark:hover:bg-slate-700/40"
                    >
                      <span className="min-w-0 flex-1 text-slate-800 dark:text-slate-100">{labels.get(row.theory_id)}</span>
                      {!row.is_published && <span className="text-xs text-slate-500 dark:text-slate-400">chưa có bài giảng</span>}
                      {Boolean(row.low_confidence_count) && (
                        <span className="text-xs text-amber-700 dark:text-amber-300">{row.low_confidence_count} cần xem lại</span>
                      )}
                      <span className={`w-16 text-right tabular-nums ${row.question_count ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400'}`}>
                        {row.question_count || 0} câu
                      </span>
                      <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </MathProvider>
  )
}
