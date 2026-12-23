import type { ReactNode } from 'react'
import { AlertCircle, Clock, Info } from 'lucide-react'

const TONE = {
  error: {
    icon: AlertCircle,
    className:
      'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100',
  },
  warning: {
    icon: Clock,
    className:
      'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100',
  },
  info: {
    icon: Info,
    className: 'border-teal-200 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-100',
  },
}

/** Lời báo trong khung đăng nhập. Lỗi thì trình đọc màn hình đọc ngay. */
export default function AuthNotice({
  tone,
  id,
  children,
}: {
  tone: keyof typeof TONE
  id?: string
  children: ReactNode
}) {
  const { icon: Icon, className } = TONE[tone]
  return (
    <div
      id={id}
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-xl border p-3 text-sm leading-relaxed ${className}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </div>
  )
}
