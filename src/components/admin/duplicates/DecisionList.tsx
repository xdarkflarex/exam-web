'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AlertTriangle, Loader2, Undo2 } from 'lucide-react'
import type { DismissedPair, MergedQuestion } from '@/lib/questions/duplicate-review'
import { KIND_LABELS } from '@/lib/questions/duplicates/labels'

interface Decisions {
  merged: MergedQuestion[]
  dismissed: DismissedPair[]
}

interface Props {
  load: () => Promise<Decisions>
  /** Trả `true` khi hoàn tác xong. */
  onRestore: (ids: string[]) => Promise<boolean>
  onReopen: (pairs: DismissedPair[]) => Promise<boolean>
}

const time = (value: string) =>
  new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })

/** Những gì đã quyết, và chỗ hoàn tác. Nội dung hiện chữ thô: đây là danh sách để tra lại. */
export default function DecisionList({ load, onRestore, onReopen }: Props) {
  const [data, setData] = useState<Decisions | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    load().then(
      (loaded) => !cancelled && setData(loaded),
      (reason: Error) => !cancelled && setError(reason.message)
    )
    return () => {
      cancelled = true
    }
  }, [load])

  /** Các câu gộp trong cùng một lượt có cùng `merged_at`. */
  const batches = useMemo(() => {
    const byTime = new Map<string, MergedQuestion[]>()
    for (const question of data?.merged ?? []) {
      byTime.set(question.merged_at, [...(byTime.get(question.merged_at) ?? []), question])
    }
    return [...byTime]
  }, [data])

  async function undoMerge(questions: MergedQuestion[], key: string) {
    setBusy(key)
    const ids = new Set(questions.map((question) => question.id))
    if (await onRestore([...ids])) {
      setData((now) => now && { ...now, merged: now.merged.filter((question) => !ids.has(question.id)) })
    }
    setBusy(null)
  }

  async function reopen(pair: DismissedPair, key: string) {
    setBusy(key)
    if (await onReopen([pair])) {
      setData((now) => now && { ...now, dismissed: now.dismissed.filter((other) => other !== pair) })
    }
    setBusy(null)
  }

  if (error) {
    return (
      <p className="flex items-center gap-2 text-sm text-red-700 dark:text-red-300">
        <AlertTriangle className="h-4 w-4" /> {error}
      </p>
    )
  }
  if (!data) {
    return (
      <p className="flex items-center gap-2 text-sm text-[var(--foreground-secondary)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Đang tải...
      </p>
    )
  }

  return (
    <div className="space-y-6">
      <Section title={`Đã gộp ${data.merged.length} câu`} empty={data.merged.length === 0 && 'Chưa gộp câu nào.'}>
        {batches.map(([mergedAt, questions]) => (
          <details key={mergedAt} className="group">
            <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="font-medium text-[var(--foreground)]">
                {time(mergedAt)} · {questions.length} câu
              </span>
              <span className="ml-auto">
                <UndoButton
                  label={questions.length > 1 ? 'Hoàn tác cả lượt' : 'Hoàn tác'}
                  busy={busy === mergedAt}
                  disabled={busy !== null}
                  onClick={() => void undoMerge(questions, mergedAt)}
                />
              </span>
            </summary>
            <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
              {questions.map((question) => (
                <Row
                  key={question.id}
                  title={question.content}
                  detail={`${question.id} → giữ ${question.merged_into}`}
                >
                  {questions.length > 1 && (
                    <UndoButton
                      label="Hoàn tác"
                      busy={busy === question.id}
                      disabled={busy !== null}
                      onClick={() => void undoMerge([question], question.id)}
                    />
                  )}
                </Row>
              ))}
            </ul>
          </details>
        ))}
      </Section>

      <Section
        title={`Không phải trùng: ${data.dismissed.length} cặp`}
        empty={data.dismissed.length === 0 && 'Chưa có cặp nào.'}
      >
        <ul className="divide-y divide-[var(--border)]">
          {data.dismissed.map((pair) => {
            const key = `${pair.a_id}\n${pair.b_id}`
            return (
              <Row
                key={key}
                title={pair.a?.content ?? pair.a_id}
                detail={`${KIND_LABELS[pair.kind].label} · ${time(pair.dismissed_at)} · ${pair.a_id} và ${pair.b_id}`}
              >
                <UndoButton
                  label="Xét lại"
                  busy={busy === key}
                  disabled={busy !== null}
                  onClick={() => void reopen(pair, key)}
                />
              </Row>
            )
          })}
        </ul>
      </Section>
    </div>
  )
}

function Section({ title, empty, children }: { title: string; empty: string | false; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="font-baloo text-base font-semibold text-[var(--foreground)]">{title}</h2>
      {empty ? (
        <p className="text-sm text-[var(--foreground-secondary)]">{empty}</p>
      ) : (
        <div className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--background-card)]">
          {children}
        </div>
      )}
    </section>
  )
}

function Row({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <p className="line-clamp-2 text-sm text-[var(--foreground)]">{title}</p>
        <p className="mt-0.5 break-all text-xs text-[var(--foreground-secondary)]">{detail}</p>
      </div>
      {children}
    </li>
  )
}

function UndoButton({
  label, busy, disabled, onClick,
}: {
  label: string
  busy: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={(event) => {
        // Nút nằm trong `<summary>`: bấm nút không được kéo theo mở/đóng danh sách.
        event.preventDefault()
        onClick()
      }}
      disabled={disabled}
      className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-400 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200"
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Undo2 className="h-3.5 w-3.5" />}
      {label}
    </button>
  )
}
