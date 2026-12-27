'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, ScanSearch, Undo2, X } from 'lucide-react'
import { AdminHeader } from '@/components/admin'
import QuestionEditModal, { type EditableQuestion } from '@/components/admin/QuestionEditModal'
import DecisionList from '@/components/admin/duplicates/DecisionList'
import DuplicateCard from '@/components/admin/duplicates/DuplicateCard'
import { MathProvider } from '@/components/MathContent'
import {
  REVIEW_TABS,
  mergesOf,
  reviewItems,
  type DismissedPair,
  type MergedQuestion,
  type ReviewAction,
  type ReviewItem,
  type ReviewPair,
  type ReviewQueue,
  type ReviewTab,
} from '@/lib/questions/duplicate-review'
import { createClient } from '@/lib/supabase/client'

/** Mỗi thẻ là hàng chục khối MathJax; vẽ hết một lúc thì trình duyệt đứng. */
const PAGE_SIZE = 20

const API = '/api/admin/questions/duplicates'

const TABS: Record<ReviewTab, { label: string; hint: string }> = {
  lech_dap_an: {
    label: 'Lệch đáp án',
    hint: 'Cùng đề nhưng đáp án ghi khác nhau, có thể một bên sai. Sửa bên sai trước rồi hãy gộp, vì đề cũ vẫn dùng cả hai câu.',
  },
  gop_loat: {
    label: 'Gộp loạt được',
    hint: 'Cùng một câu, chỉ khác cách gõ hoặc từ đệm. Đọc lướt, chọn tất cả rồi gộp.',
  },
  co_cho_lech: {
    label: 'Có chỗ lệch',
    hint: 'Rất giống nhau nhưng khác ở chỗ ghi trong khung vàng. Có thể là một câu bị gõ sai, cũng có thể là hai câu khác nhau, nên phải gộp từng cặp.',
  },
  nhin_hinh: {
    label: 'Phải nhìn hình',
    hint: 'Chữ giống nhau, máy không so được hai hình.',
  },
  giu_ca_hai: {
    label: 'Trùng một phần',
    hint: 'Hai câu Đúng/Sai chung một số ý, hoặc cùng một bài ở hai dạng câu hỏi. Thường giữ cả hai.',
  },
}

interface Message {
  tone: 'ok' | 'error'
  text: string
  undo?: ReviewAction
}

async function call<T>(path: string, method: 'GET' | 'POST' = 'GET', body?: ReviewAction): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body && { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error ?? 'Máy chủ không trả lời. Thử lại sau.')
  return data as T
}

const failure = (error: unknown): Message => ({
  tone: 'error',
  text: error instanceof Error ? error.message : 'Có lỗi, thử lại sau.',
})
const count = (value: number) => value.toLocaleString('vi-VN')

export default function AdminDuplicateQuestionsPage() {
  const supabase = useMemo(() => createClient(), [])
  const [queue, setQueue] = useState<ReviewQueue | null>(null)
  const [message, setMessage] = useState<Message | null>(null)
  const [scanning, setScanning] = useState(false)
  const [tab, setTab] = useState<ReviewTab | 'da_xu_ly' | null>(null)
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [keepers, setKeepers] = useState<Record<string, string>>({})
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const [editing, setEditing] = useState<EditableQuestion | null>(null)

  /** Trả `false` khi tải hỏng: danh sách trên màn hình vẫn là bản cũ, đừng báo "xong" đè lên lỗi. */
  const load = useCallback(
    () =>
      call<ReviewQueue>(API).then(
        (loaded) => {
          setQueue(loaded)
          setMessage(null)
          return true
        },
        (error) => {
          setMessage(failure(error))
          return false
        }
      ),
    []
  )

  useEffect(() => {
    void load()
  }, [load])

  const tabs = useMemo(() => queue && reviewItems(queue), [queue])
  const questions = useMemo(
    () => new Map(queue?.questions.map((question) => [question.id, question]) ?? []),
    [queue]
  )
  // Chưa chọn thẻ nào thì mở việc cần làm trước nhất; đã mở rồi thì không tự nhảy đi.
  const firstTab = REVIEW_TABS.find((name) => tabs && tabs[name].length > 0) ?? 'gop_loat'
  const current = tab ?? firstTab
  const items = current === 'da_xu_ly' ? [] : (tabs?.[current] ?? [])
  const chosen = items.filter((item) => selected.has(item.key))

  function openTab(name: ReviewTab | 'da_xu_ly') {
    setTab(name)
    setVisible(PAGE_SIZE)
    setSelected(new Set())
  }

  async function scan() {
    setScanning(true)
    setMessage(null)
    try {
      const done = await call<{ scanned: number; pairs: number; new: number }>(`${API}/scan`, 'POST')
      if (await load()) {
        setMessage({
          tone: 'ok',
          text: `Đã quét ${count(done.scanned)} câu: ${count(done.pairs)} cặp chờ duyệt, ${count(done.new)} cặp mới.`,
        })
      }
    } catch (error) {
      setMessage(failure(error))
    }
    setScanning(false)
  }

  /** Gửi một quyết định, rồi bỏ các cặp đã xong khỏi danh sách mà không tải lại cả trang. */
  const decide = useCallback(
    async (decided: ReviewItem[], action: ReviewAction, isDone: (pair: ReviewPair) => boolean, result: Message) => {
      const keys = decided.map((item) => item.key)
      setBusy((now) => new Set([...now, ...keys]))
      setMessage(null)
      try {
        await call(API, 'POST', action)
        setTab((now) => now ?? firstTab)
        setQueue((now) => now && { ...now, pairs: now.pairs.filter((pair) => !isDone(pair)) })
        setSelected((now) => new Set([...now].filter((key) => !keys.includes(key))))
        setMessage(result)
      } catch (error) {
        setMessage(failure(error))
      }
      setBusy((now) => new Set([...now].filter((key) => !keys.includes(key))))
    },
    [firstTab]
  )

  const merge = useCallback(
    (decided: ReviewItem[]) => {
      const merges = mergesOf(decided, keepers)
      const dropped = new Set(merges.map((item) => item.drop))
      return decide(
        decided,
        { action: 'merge', merges },
        (pair) => dropped.has(pair.a) || dropped.has(pair.b),
        {
          tone: 'ok',
          text: `Đã gộp, ẩn ${count(merges.length)} câu.`,
          undo: { action: 'restore', ids: [...dropped] },
        }
      )
    },
    [decide, keepers]
  )

  const dismiss = useCallback(
    (decided: ReviewItem[]) => {
      const pairs = decided.flatMap((item) => item.pairs)
      const done = new Set(pairs)
      const ids = pairs.map(({ a, b }) => ({ a, b }))
      return decide(decided, { action: 'dismiss', pairs: ids, dismissed: true }, (pair) => done.has(pair), {
        tone: 'ok',
        text: `Đã giữ cả hai câu ở ${count(pairs.length)} cặp. Chỉ hỏi lại khi có câu được sửa.`,
        undo: { action: 'dismiss', pairs: ids, dismissed: false },
      })
    },
    [decide]
  )

  /** Hoàn tác rồi tải lại, vì các cặp cũ phải trở về danh sách. */
  const undo = useCallback(
    async (action: ReviewAction) => {
      setMessage(null)
      try {
        await call(API, 'POST', action)
        if (await load()) setMessage({ tone: 'ok', text: 'Đã hoàn tác.' })
        return true
      } catch (error) {
        setMessage(failure(error))
        return false
      }
    },
    [load]
  )

  const edit = useCallback(
    async (id: string) => {
      const { data, error } = await supabase
        .from('questions')
        .select(
          'id, content, question_type, explanation, solution, tikz_code, tikz_image_url, solution_tikz_image_url, solution_tikz_image_url_2, answers(id, content, is_correct, order_index)'
        )
        .eq('id', id)
        .order('order_index', { referencedTable: 'answers' })
        .single()
      if (error) setMessage({ tone: 'error', text: 'Không mở được câu này để sửa.' })
      else setEditing(data as unknown as EditableQuestion)
    },
    [supabase]
  )

  const select = useCallback((key: string) => {
    setSelected((now) => {
      const next = new Set(now)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }, [])
  const keep = useCallback((key: string, id: string) => setKeepers((now) => ({ ...now, [key]: id })), [])
  const mergeOne = useCallback((item: ReviewItem) => void merge([item]), [merge])
  const dismissOne = useCallback((item: ReviewItem) => void dismiss([item]), [dismiss])
  const editOne = useCallback((id: string) => void edit(id), [edit])

  const closeMessage = useCallback(() => setMessage(null), [])
  const loadDecisions = useCallback(
    () => call<{ merged: MergedQuestion[]; dismissed: DismissedPair[] }>(`${API}?view=done`),
    []
  )
  const restoreMerged = useCallback((ids: string[]) => undo({ action: 'restore', ids }), [undo])
  const reopenPairs = useCallback(
    (pairs: DismissedPair[]) =>
      undo({ action: 'dismiss', pairs: pairs.map((pair) => ({ a: pair.a_id, b: pair.b_id })), dismissed: false }),
    [undo]
  )

  const run = queue?.run
  // Trên điện thoại nút ở đầu trang chỉ còn biểu tượng, nhường chỗ cho tiêu đề.
  const scanButton = (labelClass = '') => (
    <button
      onClick={() => void scan()}
      disabled={scanning}
      aria-label={scanning ? 'Đang quét' : 'Quét ngay'}
      className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanSearch className="h-4 w-4" />}
      <span className={labelClass}>{scanning ? 'Đang quét...' : 'Quét ngay'}</span>
    </button>
  )

  return (
    <MathProvider>
      <AdminHeader
        title="Câu trùng"
        subtitle={
          run
            ? `Quét lần cuối ${new Date(run.finished_at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })} · ${count(run.scanned)} câu, ${count(run.new_count)} cặp mới`
            : 'Tìm các câu bị nhập nhiều lần trong ngân hàng'
        }
        actions={run && scanButton('hidden sm:inline')}
      />

      <div className="space-y-5 p-4 sm:p-6 lg:p-8">
        {queue && queue.staleCount > 0 && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-100">
            {count(queue.staleCount)} cặp có câu vừa được sửa nên tạm ẩn. Bấm Quét ngay để máy so lại.
          </p>
        )}

        {!queue && (
          <p className="flex items-center gap-2 text-sm text-[var(--foreground-secondary)]">
            {message ? (
              'Chưa tải được danh sách.'
            ) : (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Đang tải danh sách...
              </>
            )}
          </p>
        )}

        {queue && !run && (
          <div className="space-y-4 rounded-2xl border border-dashed border-[var(--border-strong)] p-10 text-center">
            <p className="text-sm text-[var(--foreground-secondary)]">
              Chưa quét lần nào. Quét chỉ đọc ngân hàng và ghi danh sách nghi trùng, không sửa câu nào.
            </p>
            {scanButton()}
          </div>
        )}

        {queue && run && tabs && (
          <>
            <div className="flex flex-wrap gap-2">
              {REVIEW_TABS.map((name) => (
                <TabButton key={name} active={current === name} onClick={() => openTab(name)}>
                  {TABS[name].label} ({count(tabs[name].length)})
                </TabButton>
              ))}
              <TabButton active={current === 'da_xu_ly'} onClick={() => openTab('da_xu_ly')}>
                Đã xử lý
              </TabButton>
            </div>

            {current === 'da_xu_ly' ? (
              <DecisionList load={loadDecisions} onRestore={restoreMerged} onReopen={reopenPairs} />
            ) : (
              <>
                <p className="max-w-4xl text-sm text-[var(--foreground-secondary)]">{TABS[current].hint}</p>

                {items.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-[var(--border-strong)] p-10 text-center text-sm text-[var(--foreground-secondary)]">
                    Không còn gì để duyệt ở đây.
                  </p>
                ) : (
                  <BulkBar
                    total={items.length}
                    chosen={chosen}
                    hiddenCount={current === 'gop_loat' ? mergesOf(chosen, keepers).length : null}
                    keepBoth={current === 'giu_ca_hai'}
                    busy={busy.size > 0}
                    onToggleAll={() =>
                      setSelected(chosen.length === items.length ? new Set() : new Set(items.map((item) => item.key)))
                    }
                    onMerge={() => void merge(chosen)}
                    onDismiss={() => void dismiss(chosen)}
                  />
                )}

                {items.slice(0, visible).map((item) => (
                  <DuplicateCard
                    key={item.key}
                    item={item}
                    questions={item.ids.flatMap((id) => questions.get(id) ?? [])}
                    keeper={keepers[item.key] ?? item.suggestedKeeper}
                    selected={selected.has(item.key)}
                    busy={busy.has(item.key)}
                    keepBoth={current === 'giu_ca_hai'}
                    onSelect={select}
                    onKeep={keep}
                    onMerge={mergeOne}
                    onDismiss={dismissOne}
                    onEdit={editOne}
                  />
                ))}
                {items.length > visible && (
                  <button
                    onClick={() => setVisible((now) => now + PAGE_SIZE)}
                    className="w-full rounded-xl border border-dashed border-[var(--border-strong)] py-3 text-sm text-[var(--foreground-secondary)] transition hover:text-[var(--foreground)]"
                  >
                    Hiện thêm (đang hiện {visible}/{count(items.length)})
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>

      {message && (
        <MessageBar
          message={message}
          onUndo={(action) => void undo(action)}
          onReload={() => void load()}
          onClose={closeMessage}
        />
      )}
      <QuestionEditModal question={editing} onClose={() => setEditing(null)} onSaved={() => void load()} />
    </MathProvider>
  )
}

/** Nằm cố định ở đáy màn hình: thẻ vừa bấm có thể ở rất xa đầu trang. */
function MessageBar({
  message, onUndo, onReload, onClose,
}: {
  message: Message
  onUndo: (action: ReviewAction) => void
  onReload: () => void
  onClose: () => void
}) {
  const { tone, text, undo } = message
  // Báo xong mà không còn gì để bấm thì tự ẩn.
  useEffect(() => {
    if (tone === 'error' || undo) return
    const timer = setTimeout(onClose, 8000)
    return () => clearTimeout(timer)
  }, [tone, undo, onClose])

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-2xl items-center gap-3 rounded-xl border p-4 text-sm shadow-lg ${
        tone === 'error'
          ? 'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-100'
          : 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'
      }`}
    >
      {tone === 'error' ? (
        <AlertTriangle className="h-4 w-4 flex-shrink-0" />
      ) : (
        <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
      )}
      <span className="min-w-0 flex-1">{text}</span>
      {undo && (
        <button onClick={() => onUndo(undo)} className="inline-flex flex-shrink-0 items-center gap-1.5 font-semibold underline">
          <Undo2 className="h-4 w-4" />
          Hoàn tác
        </button>
      )}
      {tone === 'error' && (
        <button onClick={onReload} className="flex-shrink-0 font-semibold underline">
          Tải lại
        </button>
      )}
      <button onClick={onClose} aria-label="Đóng thông báo" className="flex-shrink-0 rounded-lg p-1 hover:opacity-70">
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
        active
          ? 'bg-teal-600 text-white'
          : 'bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600'
      }`}
    >
      {children}
    </button>
  )
}

/** Dính dưới đầu trang: đọc lướt tới đâu cũng bấm được. */
function BulkBar({
  total, chosen, hiddenCount, keepBoth, busy, onToggleAll, onMerge, onDismiss,
}: {
  total: number
  chosen: ReviewItem[]
  /** Số câu sẽ ẩn, `null` là thẻ này không cho gộp nhiều cặp một lúc. */
  hiddenCount: number | null
  keepBoth: boolean
  busy: boolean
  onToggleAll: () => void
  onMerge: () => void
  onDismiss: () => void
}) {
  const checkbox = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (checkbox.current) checkbox.current.indeterminate = chosen.length > 0 && chosen.length < total
  }, [chosen.length, total])
  const disabled = busy || chosen.length === 0

  return (
    <div className="sticky top-14 z-20 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-[var(--border)] bg-[var(--background-card)] px-4 py-3 text-sm shadow-sm sm:top-16">
      <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-[var(--foreground)]">
        <input
          ref={checkbox}
          type="checkbox"
          checked={chosen.length === total}
          onChange={onToggleAll}
          className="h-5 w-5 accent-teal-600"
        />
        Chọn tất cả
      </label>
      <span className="text-[var(--foreground-secondary)]">
        đang chọn {count(chosen.length)}/{count(total)}
      </span>
      <div className="flex flex-wrap gap-2 sm:ml-auto">
        <button
          onClick={onDismiss}
          disabled={disabled}
          className="rounded-xl border border-slate-300 px-4 py-2 font-medium text-slate-700 transition hover:border-slate-400 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:text-slate-200"
        >
          {keepBoth ? 'Giữ cả hai' : 'Không phải trùng'}
        </button>
        {hiddenCount !== null && (
          <button
            onClick={onMerge}
            disabled={disabled}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 font-medium text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {hiddenCount > 0 ? `Gộp, ẩn ${count(hiddenCount)} câu` : 'Gộp'}
          </button>
        )}
      </div>
    </div>
  )
}
