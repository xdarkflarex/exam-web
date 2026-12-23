'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { Bell } from 'lucide-react'
import ThemeToggle from '@/components/ThemeToggle'
import { useAdminIdentity } from './useAdminIdentity'
import { useAdminInbox } from './useAdminInbox'

interface AdminHeaderProps {
  title?: string
  subtitle?: string
  /** Nút riêng của trang, đứng trước chuông và nút sáng/tối. */
  actions?: ReactNode
}

/** Chữ cái đầu của TÊN (từ cuối), đúng cách người Việt gọi nhau. */
function initial(name: string): string {
  return name.trim().split(/\s+/).at(-1)?.charAt(0).toUpperCase() ?? ''
}

export default function AdminHeader({ title, subtitle, actions }: AdminHeaderProps) {
  const identity = useAdminIdentity()
  const inbox = useAdminInbox()
  const waiting = (inbox.essays ?? 0) + (inbox.homeworkEssays ?? 0) + (inbox.feedbacks ?? 0) + (inbox.enrollments ?? 0)

  return (
    // `-mt-14` trên điện thoại: `admin/layout.tsx` chừa sẵn 56px cho nút menu nổi.
    // Đầu trang nằm đúng vào dải đó, thay vì để trống một dải rồi mới tới tiêu đề.
    <header className="sticky top-0 z-30 -mt-14 flex h-14 items-center justify-between border-b border-[var(--border)] bg-[var(--background)] px-4 sm:h-16 sm:px-6 lg:mt-0 lg:px-8">
      <div className="min-w-0 flex-1 pl-11 lg:pl-0">
        {title && (
          <h1 className="truncate font-baloo text-lg font-semibold leading-tight text-[var(--foreground)] lg:text-xl">{title}</h1>
        )}
        {subtitle && (
          <p className="truncate text-xs text-[var(--foreground-secondary)] sm:text-sm">{subtitle}</p>
        )}
      </div>

      <div className="flex flex-shrink-0 items-center gap-1 sm:gap-2">
        {actions}
        {/* Số trên chuông là số ĐẾM THẬT (`useAdminInbox`). Chưa đếm được hoặc
            không còn việc thì không có nhãn: một chấm luôn sáng là báo sai. */}
        <Link
          href="/admin#inbox-heading"
          aria-label={waiting > 0 ? `Việc cần xử lý: ${waiting}` : 'Việc cần xử lý'}
          title="Việc cần xử lý"
          className="relative rounded-xl p-2 text-[var(--foreground-secondary)] transition-colors hover:bg-slate-200 hover:text-[var(--accent)] dark:hover:bg-slate-800"
        >
          <Bell className="h-5 w-5" aria-hidden="true" />
          {waiting > 0 && (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-700 px-1 text-[11px] font-bold leading-none text-white"
            >
              {waiting > 99 ? '99+' : waiting}
            </span>
          )}
        </Link>

        <ThemeToggle />

        {/* Chưa biết tên thì giữ chỗ bằng ô tròn trống, không bịa chữ "Admin". */}
        <div className="flex items-center gap-2.5 border-l border-[var(--border)] pl-2 sm:pl-4">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] font-baloo text-sm font-semibold text-[var(--accent-soft-text)] sm:h-9 sm:w-9"
            aria-hidden="true"
          >
            {identity ? initial(identity.name) : ''}
          </span>
          <div className="hidden min-w-24 md:block">
            {identity && (
              <>
                <p className="max-w-44 truncate text-sm font-medium text-[var(--foreground)]">{identity.name}</p>
                <p className="text-xs text-[var(--foreground-secondary)]">{identity.roleLabel}</p>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
