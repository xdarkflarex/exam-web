'use client'

import Link from 'next/link'
import { ChevronRight, FileText } from 'lucide-react'
import { EmptyNote, Panel } from './stats/StatsBits'
import ListSkeleton from './ListSkeleton'

interface RecentExam {
  id: string
  title: string
  questionCount: number
  createdAt: string
}

export default function RecentExamsList({ exams, loading }: { exams: RecentExam[]; loading?: boolean }) {
  return (
    <Panel
      title="Đề thi gần đây"
      action={
        <Link
          href={!loading && exams.length === 0 ? '/admin/exams/create' : '/admin/exams'}
          className="inline-flex items-center gap-1 rounded text-sm font-semibold text-[var(--accent)] hover:underline"
        >
          {/* Trạng thái rỗng là lời mời hành động, không phải thông báo suông. */}
          {!loading && exams.length === 0 ? 'Tạo đề đầu tiên' : 'Xem tất cả'}
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      }
    >
      {loading ? (
        <ListSkeleton label="Đang tải đề thi gần đây" />
      ) : exams.length === 0 ? (
        <EmptyNote title="Chưa có đề thi nào" />
      ) : (
        <ul className="-mx-3 space-y-1">
          {exams.map((exam) => (
            <li key={exam.id}>
              <Link
                href={`/admin/exams/${exam.id}`}
                className="group flex items-center gap-3 rounded-xl p-3 transition-colors hover:bg-slate-200/70 dark:hover:bg-slate-700/50"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300">
                  <FileText className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-[var(--foreground)] group-hover:text-[var(--accent)]">
                    {exam.title}
                  </span>
                  <span className="mt-0.5 block text-xs text-[var(--foreground-secondary)]">
                    {exam.questionCount} câu hỏi, tạo {exam.createdAt}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--foreground-secondary)] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
