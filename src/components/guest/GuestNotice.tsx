'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'

/** Khung thông báo một màn hình cho các trang khách (`/l/*`). */
export function GuestNotice({
  title,
  children,
  tone = 'info',
  action,
}: {
  title: string
  children?: ReactNode
  tone?: 'info' | 'warn'
  action?: ReactNode
}) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="bento-tile w-full max-w-md p-6 text-center sm:p-8">
        <h1
          className={`font-baloo text-xl font-bold ${
            tone === 'warn' ? 'text-amber-700 dark:text-amber-300' : 'text-slate-800 dark:text-white'
          }`}
        >
          {title}
        </h1>
        {children && <div className="mt-3 text-sm text-slate-600 dark:text-slate-300">{children}</div>}
        <div className="mt-6 flex flex-col items-center gap-3">
          {action}
          <Link href="/" className="text-sm text-teal-700 hover:underline dark:text-teal-300">
            Về trang chủ
          </Link>
        </div>
      </div>
    </div>
  )
}

export function GuestLoading({ label = 'Đang tải...' }: { label?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <Loader2 className="h-8 w-8 animate-spin text-teal-600" aria-hidden="true" />
        <p className="text-slate-500 dark:text-slate-400">{label}</p>
      </div>
    </div>
  )
}

/** "90 phút · 25 câu" từ thông tin đề; bỏ phần nào thiếu. */
export function examMetaLine(duration: number | null | undefined, questionCount: number | null | undefined): string | null {
  const parts = [
    typeof duration === 'number' && duration > 0 ? `${duration} phút` : null,
    typeof questionCount === 'number' && questionCount > 0 ? `${questionCount} câu` : null,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : null
}
