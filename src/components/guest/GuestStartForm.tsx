'use client'

/**
 * Form bắt đầu làm bài với tư cách KHÁCH: họ tên + ô chống bot.
 *
 * Bấm "Bắt đầu" thì:
 *   1. Chưa có phiên → `signInAnonymously` kèm token Turnstile (Supabase Auth
 *      bắt CAPTCHA cho cả đăng nhập ẩn danh khi đã bật, xem RUNBOOK mục 3bis).
 *      Đã có phiên khách (mở lại link, F5) → dùng lại, không tạo khách mới.
 *      Đang đăng nhập tài khoản thật → dừng: link luôn là khách.
 *   2. Gọi `onStart(name)` — RPC nhận link hoặc tự vào đề, do trang cha quyết.
 *
 * Dùng chung cho `/l/[token]` (link của giáo viên) và `/l/new` (tự vào đề Công khai).
 */

import { useState, type FormEvent, type ReactNode } from 'react'
import { Loader2, PlayCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import TurnstileWidget, { CAPTCHA_REQUIRED } from '@/components/TurnstileWidget'
import { CAPTCHA_ERROR_MESSAGE, isCaptchaError, withCaptchaToken } from '@/lib/auth/captcha'
import { GUEST_NAME_MAX, guestNameProblem, normalizeGuestName } from '@/lib/guest/link-state'

interface GuestStartFormProps {
  examTitle: string
  /** Dòng phụ dưới tên đề, ví dụ "90 phút · 25 câu". */
  examMeta?: string | null
  /** Tên giáo viên ghi sẵn khi tạo link. */
  initialName?: string | null
  /** Ghi chú dưới tiêu đề (hạn link, chuyện xem kết quả...). */
  note?: ReactNode
  /** Trả câu lỗi để hiện, hoặc `null` khi đã xong (trang cha tự chuyển trạng thái). */
  onStart: (name: string) => Promise<string | null>
}

export default function GuestStartForm({
  examTitle,
  examMeta,
  initialName,
  note,
  onStart,
}: GuestStartFormProps) {
  const [name, setName] = useState(initialName ?? '')
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaReset, setCaptchaReset] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const problem = guestNameProblem(name)
    if (problem) {
      setError(problem)
      return
    }

    setBusy(true)
    setError(null)
    try {
      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (user && user.is_anonymous !== true) {
        setError('Bạn đang đăng nhập bằng tài khoản. Link làm bài chỉ dành cho khách: hãy đăng xuất trước.')
        return
      }

      if (!user) {
        const { error: signInError } = await supabase.auth.signInAnonymously({
          options: withCaptchaToken({}, captchaToken),
        })
        if (signInError) {
          console.error('[guest] signInAnonymously:', signInError.message)
          setError(
            isCaptchaError(signInError)
              ? CAPTCHA_ERROR_MESSAGE
              : /anonymous/i.test(signInError.message)
                ? 'Chức năng làm bài cho khách chưa được bật. Báo giáo viên giúp nhé.'
                : 'Không tạo được phiên làm bài. Kiểm tra mạng rồi thử lại.'
          )
          return
        }
      }

      const message = await onStart(normalizeGuestName(name))
      if (message) setError(message)
    } finally {
      // Token Turnstile chỉ dùng được một lần.
      setCaptchaToken(null)
      setCaptchaReset((n) => n + 1)
      setBusy(false)
    }
  }

  const disabled = busy || (CAPTCHA_REQUIRED && !captchaToken)

  return (
    <form onSubmit={handleSubmit} className="bento-tile mx-auto w-full max-w-md p-6 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
        Làm bài với tư cách khách
      </p>
      <h1 className="mt-1 font-baloo text-xl font-bold leading-snug text-slate-800 dark:text-white sm:text-2xl">
        {examTitle}
      </h1>
      {examMeta && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{examMeta}</p>}
      {note && <div className="mt-3 text-sm text-slate-600 dark:text-slate-300">{note}</div>}

      <label htmlFor="guest-name" className="mt-6 block text-sm font-medium text-slate-700 dark:text-slate-200">
        Họ và tên
      </label>
      <input
        id="guest-name"
        type="text"
        autoComplete="name"
        maxLength={GUEST_NAME_MAX}
        value={name}
        onChange={(event) => setName(event.target.value)}
        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-4 py-3 text-slate-800 focus:border-teal-500 focus:ring-2 focus:ring-teal-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        placeholder="Nguyễn Văn A"
      />

      <div className="mt-4">
        <TurnstileWidget action="guest" onToken={setCaptchaToken} resetSignal={captchaReset} />
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={disabled}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-teal-600 px-6 py-3 font-medium text-white transition-colors hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <PlayCircle className="h-5 w-5" aria-hidden="true" />}
        {busy ? 'Đang mở bài...' : 'Bắt đầu làm bài'}
      </button>

      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
        Đồng hồ bắt đầu chạy ngay khi bấm. Khách không cần tài khoản; kết quả xem lại bằng chính link này.
      </p>
    </form>
  )
}
