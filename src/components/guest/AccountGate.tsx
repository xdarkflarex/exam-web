'use client'

/**
 * Khối mời tạo tài khoản ngay ở trang kết quả của khách (`20261227`).
 *
 * Khách đã thấy điểm và câu nào đúng, sai; đáp án và lời giải cần tài khoản. Ba lối, xếp
 * theo số bước: Google, đăng ký bằng email ngay tại đây, đăng nhập tài khoản có sẵn. Lối
 * nào cũng quay về đúng kết quả này (`src/lib/guest/claim.ts`).
 *
 * Khoá thật nằm ở RPC (`exam_attempt_bundle_internal`): khối này chỉ là lời mời.
 */

import { useEffect, useId, useState, type FormEvent } from 'react'
import { Loader2, LockKeyhole, Mail } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import GoogleIcon from '@/components/auth/GoogleIcon'
import { registerLauncher } from '@/components/fx580/store'
import TurnstileWidget, { CAPTCHA_REQUIRED } from '@/components/TurnstileWidget'
import { navigateWithFullReload } from '@/lib/auth/full-reload'
import { oauthNextCookieString, withNextParam } from '@/lib/auth/next-path'
import { GUEST_RETURN_PATH, saveGuestReturn } from '@/lib/guest/claim'
import { guestLinkPath } from '@/lib/guest/link-state'

interface AccountGateProps {
  token: string
  /** Tên khách đã nhập lúc vào bài, điền sẵn vào form đăng ký. */
  guestName: string | null
  /** Đúng phiên đã làm bài: đăng ký xong thì bài vào tài khoản. */
  canClaim: boolean
}

type Busy = 'google' | 'login' | 'signup' | null

const FIELD =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100'
const ERROR = 'rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300'
const LABEL = 'block text-sm font-medium text-slate-700 dark:text-slate-200'

export default function AccountGate({ token, guestName, canClaim }: AccountGateProps) {
  const fieldId = useId()
  const [emailOpen, setEmailOpen] = useState(false)
  const [name, setName] = useState(guestName ?? '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaReset, setCaptchaReset] = useState(0)
  const [busy, setBusy] = useState<Busy>(null)
  /** Lỗi hiện ngay cạnh nút vừa bấm: trên điện thoại, nút Google và cuối form cách nhau cả màn hình. */
  const [error, setError] = useState<{ at: 'google' | 'signup'; text: string } | null>(null)

  // Nút "Máy tính" nổi ở góc đè lên nút Google trên điện thoại; đã nộp bài thì không cần nó nữa.
  useEffect(() => registerLauncher(), [])

  /**
   * Phải xong TRƯỚC khi đổi phiên: chỉ phiên khách mới lấy được mã nhận bài. Lấy hỏng thì
   * vẫn đi tiếp: tài khoản mới vẫn xem được đáp án, chỉ là bài không vào lịch sử.
   */
  const rememberResult = async () => {
    let code: string | null = null
    if (canClaim) {
      const { data, error: codeError } = await createClient().rpc('create_guest_claim_code', { p_token: token })
      if (codeError) console.error('[guest] create_guest_claim_code:', codeError.message)
      else if (typeof data === 'string') code = data
    }
    saveGuestReturn({ token, code })
  }

  const handleGoogle = async () => {
    setBusy('google')
    setError(null)
    const fail = () => {
      setError({ at: 'google', text: 'Chưa mở được Google. Thử lại, hoặc đăng ký bằng email.' })
      setBusy(null)
    }
    try {
      await rememberResult()
      document.cookie = oauthNextCookieString(GUEST_RETURN_PATH, window.location.protocol === 'https:')
      const { error: oauthError } = await createClient().auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      })
      if (oauthError) fail()
    } catch {
      fail()
    }
  }

  const handleLogin = async () => {
    setBusy('login')
    try {
      await rememberResult()
    } catch {
      // Mất mạng lúc lấy mã: trang đăng nhập sẽ tự báo lỗi mạng.
    }
    navigateWithFullReload(withNextParam('/login', GUEST_RETURN_PATH))
  }

  const handleSignup = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || (CAPTCHA_REQUIRED && !captchaToken)) return
    setBusy('signup')
    setError(null)
    try {
      await rememberResult()
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password, fullName: name.trim(), captchaToken }),
      })
      const data = await response.json()
      if (response.ok) {
        // Route đã đặt phiên mới vào cookie; tải lại để trang nhận phiên đó.
        navigateWithFullReload(guestLinkPath(token), { replace: true })
        return
      }
      setError({ at: 'signup', text: typeof data?.error === 'string' ? data.error : 'Chưa tạo được tài khoản. Thử lại.' })
    } catch {
      setError({ at: 'signup', text: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.' })
    }
    setBusy(null)
    // Token Turnstile chỉ dùng được một lần.
    setCaptchaToken(null)
    setCaptchaReset((n) => n + 1)
  }

  return (
    <section id="mo-dap-an" aria-labelledby={`${fieldId}-title`} className="bento-tile mb-8 scroll-mt-24 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300">
          <LockKeyhole className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id={`${fieldId}-title`} className="font-baloo text-lg font-bold text-slate-800 dark:text-white sm:text-xl">
            Tạo tài khoản miễn phí để xem đáp án và lời giải
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {canClaim
              ? 'Xong là quay lại đúng bài này. Bài và điểm được lưu vào tài khoản để ôn lại sau.'
              : 'Xong là quay lại đúng trang này.'}
          </p>
        </div>
      </div>

      {error?.at === 'google' && (
        <p role="alert" className={`mt-4 ${ERROR}`}>{error.text}</p>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => void handleGoogle()}
          disabled={busy !== null}
          className="flex min-h-12 items-center justify-center gap-3 rounded-lg bg-teal-600 px-5 py-3 font-medium text-white transition-colors hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy === 'google' ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : (
            <span className="rounded-full bg-white p-1">
              <GoogleIcon className="h-4 w-4" />
            </span>
          )}
          {busy === 'google' ? 'Đang mở Google...' : 'Tiếp tục với Google'}
        </button>
        <button
          type="button"
          onClick={() => setEmailOpen((open) => !open)}
          disabled={busy !== null}
          aria-expanded={emailOpen}
          aria-controls={`${fieldId}-form`}
          className="flex min-h-12 items-center justify-center gap-2 rounded-lg border border-slate-300 px-5 py-3 font-medium text-slate-700 transition-colors hover:border-teal-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-600 dark:text-slate-200"
        >
          <Mail className="h-5 w-5" aria-hidden="true" />
          Đăng ký bằng email
        </button>
      </div>

      {emailOpen && (
        <form id={`${fieldId}-form`} onSubmit={handleSignup} className="mt-5 space-y-4">
          <div>
            <label htmlFor={`${fieldId}-name`} className={LABEL}>Họ và tên</label>
            <input
              id={`${fieldId}-name`}
              type="text"
              autoComplete="name"
              required
              minLength={2}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={FIELD}
            />
          </div>
          <div>
            <label htmlFor={`${fieldId}-email`} className={LABEL}>Email</label>
            <input
              id={`${fieldId}-email`}
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={FIELD}
            />
          </div>
          <div>
            <label htmlFor={`${fieldId}-password`} className={LABEL}>Mật khẩu</label>
            <input
              id={`${fieldId}-password`}
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              aria-describedby={`${fieldId}-password-hint`}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={FIELD}
            />
            <p id={`${fieldId}-password-hint`} className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Ít nhất 8 ký tự, có chữ hoa, chữ thường và số.
            </p>
          </div>
          <TurnstileWidget action="signup" onToken={setCaptchaToken} resetSignal={captchaReset} />
          {error?.at === 'signup' && <p role="alert" className={ERROR}>{error.text}</p>}
          <button
            type="submit"
            disabled={busy !== null || (CAPTCHA_REQUIRED && !captchaToken)}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-teal-600 px-5 py-3 font-medium text-white transition-colors hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy === 'signup' && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
            {busy === 'signup' ? 'Đang tạo tài khoản...' : 'Tạo tài khoản và xem đáp án'}
          </button>
        </form>
      )}

      <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
        Đã có tài khoản?{' '}
        <button
          type="button"
          onClick={() => void handleLogin()}
          disabled={busy !== null}
          className="font-semibold text-teal-700 hover:underline disabled:opacity-60 dark:text-teal-300"
        >
          {busy === 'login' ? 'Đang mở trang đăng nhập...' : 'Đăng nhập'}
        </button>
      </p>
    </section>
  )
}
