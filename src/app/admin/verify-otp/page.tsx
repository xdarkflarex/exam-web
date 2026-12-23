'use client'

/**
 * Bước hai khi admin đăng nhập: nhập mã gửi tới email.
 *
 * Trang không tự kiểm quyền: middleware đã chặn người chưa đăng nhập, người không
 * phải admin, và đưa thẳng vào `/admin` khi công tắc OTP đang tắt. Hai API kiểm
 * lại lần nữa. Mọi giới hạn (thời hạn, số lần thử, khoảng cách hai lần gửi) do
 * server quyết; đồng hồ ở đây chỉ để hiển thị.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { LoaderCircle, LogOut, RefreshCw } from 'lucide-react'
import AuthNotice from '@/components/auth/AuthNotice'
import AuthStage from '@/components/auth/AuthStage'
import OtpCells, { type OtpPhase } from '@/components/fragma/OtpCells'
import { navigateWithFullReload } from '@/lib/auth/full-reload'
import { createClient } from '@/lib/supabase/client'

interface OtpReply {
  error?: string
  code?: string
  to?: string
  expiresIn?: number
  resendIn?: number
}

/** `null` = không gọi được server. */
async function post(path: string, body: object): Promise<{ status: number; data: OtpReply } | null> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return { status: response.status, data: (await response.json().catch(() => ({}))) as OtpReply }
  } catch {
    return null
  }
}

const OFFLINE = 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.'

function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export default function VerifyOtpPage() {
  const inputRef = useRef<HTMLInputElement>(null)
  const startedRef = useRef(false)
  const [otp, setOtp] = useState('')
  const [phase, setPhase] = useState<OtpPhase>('idle')
  const [sending, setSending] = useState(true)
  const [to, setTo] = useState('')
  const [error, setError] = useState('')
  /** Mốc theo đồng hồ máy này, tính từ số giây server trả về. */
  const [deadline, setDeadline] = useState<{ expires: number; resend: number } | null>(null)
  const [now, setNow] = useState(0)

  const send = useCallback(async (resend: boolean) => {
    setSending(true)
    setError('')
    const reply = await post('/api/admin/send-otp', { resend })
    setSending(false)
    if (!reply) {
      setError(OFFLINE)
      return
    }
    if (reply.status === 401) {
      navigateWithFullReload('/login?next=/admin', { replace: true })
      return
    }
    const time = Date.now()
    setNow(time)
    if (reply.data.to) setTo(reply.data.to)
    if (reply.data.resendIn !== undefined) {
      setDeadline({
        expires: time + (reply.data.expiresIn ?? 0) * 1000,
        resend: time + reply.data.resendIn * 1000,
      })
    }
    if (reply.data.error) setError(reply.data.error)
    else setPhase('idle')
    inputRef.current?.focus()
  }, [])

  // Một lần khi mở trang. Mã cũ còn dùng được thì server không gửi thêm email.
  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    void Promise.resolve().then(() => send(false))
  }, [send])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const verify = async (value: string) => {
    if (phase === 'busy' || phase === 'success') return
    setPhase('busy')
    setError('')
    const reply = await post('/api/admin/verify-otp', { otp: value })
    if (reply?.status === 200) {
      setPhase('success')
      // Tải lại cả trang để middleware thấy cookie mới; chờ một nhịp cho ô mã chạy xong.
      setTimeout(() => navigateWithFullReload('/admin', { replace: true }), 600)
      return
    }
    if (reply?.status === 401) {
      navigateWithFullReload('/login?next=/admin', { replace: true })
      return
    }
    setPhase('error')
    setError(reply ? (reply.data.error ?? 'Chưa xác thực được. Thử lại.') : OFFLINE)
    // Mất mạng thì giữ mã đã gõ để bấm lại; mã sai thì xoá cho gõ mới.
    if (reply) setOtp('')
    inputRef.current?.focus()
  }

  const signOut = async () => {
    try {
      await createClient().auth.signOut()
    } finally {
      navigateWithFullReload('/login?next=/admin', { replace: true })
    }
  }

  const expiresIn = deadline ? deadline.expires - now : 0
  const resendIn = deadline ? deadline.resend - now : 0

  return (
    <AuthStage
      title="Nhập mã xác nhận"
      lead={to ? `Mã 6 số đã gửi tới ${to}. Không thấy thì xem cả mục thư rác.` : 'Mã 6 số được gửi tới email quản trị của bạn.'}
    >
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault()
          if (otp.length === 6) void verify(otp)
          else setError('Mã gồm đúng 6 chữ số.')
        }}
      >
        <div>
          <label htmlFor="admin-otp" className="mb-3 block text-sm font-medium text-[var(--foreground)]">
            Mã 6 chữ số
          </label>
          <OtpCells
            id="admin-otp"
            inputRef={inputRef}
            value={otp}
            phase={phase}
            describedBy={error ? 'admin-otp-error' : 'admin-otp-hint'}
            onChange={(value) => {
              setOtp(value)
              if (phase === 'error') setPhase('idle')
            }}
            onComplete={(value) => void verify(value)}
          />
          <p id="admin-otp-hint" className="mt-3 min-h-5 text-sm tabular-nums text-[var(--foreground-secondary)]">
            {phase === 'success'
              ? 'Đúng mã. Đang vào khu quản trị...'
              : sending
                ? 'Đang gửi mã...'
                : expiresIn > 0
                  ? `Mã còn hiệu lực ${clock(expiresIn)}`
                  : 'Mã đã hết hạn hoặc chưa gửi được.'}
          </p>
        </div>

        {error && (
          <AuthNotice tone="error" id="admin-otp-error">
            {error}
          </AuthNotice>
        )}

        <button
          type="submit"
          disabled={phase === 'busy' || phase === 'success' || otp.length !== 6}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-600 font-semibold text-white transition-colors hover:bg-teal-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background-card)] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-teal-500 dark:hover:bg-teal-400"
        >
          {phase === 'busy' && <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />}
          {phase === 'busy' ? 'Đang kiểm tra...' : 'Xác nhận'}
        </button>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
          <button
            type="button"
            onClick={() => {
              setOtp('')
              void send(true)
            }}
            disabled={sending || resendIn > 0 || phase === 'busy' || phase === 'success'}
            className="inline-flex min-h-10 items-center gap-2 rounded font-semibold tabular-nums text-[var(--accent)] hover:underline disabled:cursor-not-allowed disabled:font-medium disabled:text-[var(--foreground-secondary)] disabled:no-underline"
          >
            <RefreshCw className={`h-4 w-4 ${sending ? 'animate-spin' : ''}`} aria-hidden="true" />
            {resendIn > 0 ? `Gửi lại mã sau ${clock(resendIn)}` : 'Gửi lại mã'}
          </button>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex min-h-10 items-center gap-2 rounded text-[var(--foreground-secondary)] hover:text-[var(--accent)]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Dùng tài khoản khác
          </button>
        </div>
      </form>
    </AuthStage>
  )
}
