'use client'

/**
 * "Cần bạn xử lý" — danh sách việc đang chờ, mỗi dòng dẫn tới đúng chỗ giải quyết.
 *
 * Thay cho bốn vanity metric (tổng đề, tổng câu hỏi, lượt làm bài, số học sinh):
 * không con số nào trong đó trả lời được "hôm nay tôi cần làm gì".
 * Xem docs/STUDENT_SKILL_TREE_REDESIGN.md mục 7.6.
 *
 * Dòng có `count = 0` vẫn hiện, ở trạng thái đã xong — biết mình không còn việc
 * cũng là thông tin. Dòng chưa đo được thì nói rõ là chưa đo được, không hiện 0.
 */

import Link from 'next/link'
import { AlertTriangle, CheckCircle2, ChevronRight, HelpCircle } from 'lucide-react'

export interface InboxItem {
  id: string
  label: string
  /** `null` = không đo được (thiếu bảng/quyền), khác hẳn với 0 = đã xong. */
  count: number | null
  href: string
  /** Giải thích khi count là null, hoặc chú thích thêm. */
  note?: string
  tone: 'rose' | 'amber' | 'teal'
  /** Riêng dòng này còn đang tính, trong khi các dòng khác đã có số. */
  loading?: boolean
}

const TONE: Record<InboxItem['tone'], { chip: string; text: string }> = {
  rose: {
    chip: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200',
    text: 'text-rose-800 dark:text-rose-300',
  },
  amber: {
    chip: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200',
    text: 'text-amber-900 dark:text-amber-300',
  },
  teal: {
    chip: 'bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300',
    text: 'text-teal-700 dark:text-teal-300',
  },
}

export default function InboxPanel({ items, loading }: { items: InboxItem[]; loading?: boolean }) {
  const pending = items.filter((item) => (item.count ?? 0) > 0).length

  return (
    <section
      aria-labelledby="inbox-heading"
      className="bento-tile flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] p-5 sm:px-6">
        <h2 id="inbox-heading" className="scroll-mt-24 font-baloo text-lg font-semibold leading-tight text-[var(--foreground)]">
          Cần bạn xử lý
        </h2>
        {!loading && (
          <span className="shrink-0 rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
            {pending > 0 ? `${pending} việc` : 'Đã xong'}
          </span>
        )}
      </div>

      <ul className="flex-1 divide-y divide-[var(--border)]">
        {items.map((item) => {
          const tone = TONE[item.tone]
          const waiting = loading || item.loading
          const unknown = item.count === null
          const done = item.count === 0

          return (
            <li key={item.id}>
              <Link
                href={item.href}
                className="flex items-center gap-3 p-4 transition-colors hover:bg-slate-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500 dark:hover:bg-slate-700/50 sm:px-6"
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    waiting || unknown || done
                      ? 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                      : tone.chip
                  }`}
                >
                  {waiting ? null : unknown ? (
                    <HelpCircle className="h-5 w-5" />
                  ) : done ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : (
                    <span className="font-baloo text-base font-bold">{item.count}</span>
                  )}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                    {item.label}
                  </span>
                  <span
                    className={`block truncate text-xs ${
                      waiting || unknown || done ? 'text-[var(--foreground-secondary)]' : tone.text
                    }`}
                  >
                    {waiting
                      ? 'Đang tính...'
                      : unknown
                        ? item.note || 'Chưa đo được'
                        : done
                          ? 'Không còn việc'
                          : item.note || 'Cần xử lý'}
                  </span>
                </span>

                {!waiting && !unknown && !done && (
                  <AlertTriangle className={`h-4 w-4 shrink-0 ${tone.text}`} />
                )}
                <ChevronRight className="h-5 w-5 shrink-0 text-[var(--foreground-secondary)]" aria-hidden="true" />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
