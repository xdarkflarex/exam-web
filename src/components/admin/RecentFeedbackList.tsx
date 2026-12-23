'use client'

import Link from 'next/link'
import { Check, ChevronRight, Clock, Eye } from 'lucide-react'
import { EmptyNote, Panel } from './stats/StatsBits'
import ListSkeleton from './ListSkeleton'

interface Feedback {
  id: string
  studentName: string
  examTitle: string
  position: string | null
  content: string
  createdAt: string
  status: 'pending' | 'reviewed' | 'resolved'
}

const STATUS = {
  pending: {
    label: 'Chờ xử lý',
    icon: Clock,
    className: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200',
  },
  reviewed: {
    label: 'Đã xem',
    icon: Eye,
    className: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
  },
  resolved: {
    label: 'Đã sửa',
    icon: Check,
    className: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-200',
  },
}

export default function RecentFeedbackList({ feedbacks, loading }: { feedbacks: Feedback[]; loading?: boolean }) {
  return (
    <Panel
      title="Góp ý mới"
      action={
        <Link href="/admin/feedback" className="inline-flex items-center gap-1 rounded text-sm font-semibold text-[var(--accent)] hover:underline">
          Xem tất cả
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      }
    >
      {loading ? (
        <ListSkeleton label="Đang tải góp ý mới" />
      ) : feedbacks.length === 0 ? (
        <EmptyNote title="Chưa có góp ý nào">Khi học sinh báo lỗi một câu hỏi, góp ý sẽ hiện ở đây.</EmptyNote>
      ) : (
        <ul className="-mx-3 space-y-1">
          {feedbacks.map((feedback) => {
            const { label, icon: Icon, className } = STATUS[feedback.status]
            return (
              /* Mỗi góp ý là `Link`, không phải `div`. Trước đây danh sách này có
                 cùng layout với danh sách đề thi nhưng không bấm được. */
              <li key={feedback.id}>
                <Link href="/admin/feedback" className="block rounded-xl p-3 transition-colors hover:bg-slate-200/70 dark:hover:bg-slate-700/50">
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-[var(--foreground)]">{feedback.studentName}</span>
                      <span className="block truncate text-xs text-[var(--foreground-secondary)]">
                        {feedback.examTitle}
                        {feedback.position && `, ${feedback.position.toLowerCase()}`}
                      </span>
                    </span>
                    <span className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold ${className}`}>
                      <Icon className="h-3 w-3" aria-hidden="true" />
                      {label}
                    </span>
                  </span>
                  <span className="mt-1.5 line-clamp-2 text-sm text-[var(--foreground)]">{feedback.content}</span>
                  <span className="mt-1 block text-xs text-[var(--foreground-secondary)]">{feedback.createdAt}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}
