'use client'

import { AdminSidebar } from '@/components/admin'
import CommandPalette from '@/components/admin/CommandPalette'
import SessionTimeoutProvider from '@/components/SessionTimeoutProvider'
import { usePathname } from 'next/navigation'

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const pathname = usePathname()

  // Chưa qua bước nhập mã thì chưa mở được trang nào khác. Không dựng thanh bên:
  // bản cũ chỉ làm mờ nó, phím Tab vẫn đi vào từng mục bên trong.
  if (pathname === '/admin/verify-otp') {
    return <SessionTimeoutProvider role="admin">{children}</SessionTimeoutProvider>
  }

  return (
    <SessionTimeoutProvider role="admin">
      <div className="min-h-screen bg-slate-100 dark:bg-slate-900">
        <AdminSidebar />
        <CommandPalette />
        <div className="lg:ml-64">
          <main className="min-h-screen pt-14 lg:pt-0">{children}</main>
        </div>
      </div>
    </SessionTimeoutProvider>
  )
}
