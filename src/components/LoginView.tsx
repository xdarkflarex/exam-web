import { useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ArrowLeft, Eye, EyeOff, LoaderCircle, LogIn } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'
import AuthNotice from '@/components/auth/AuthNotice'
import AuthStage from '@/components/auth/AuthStage'
import TurnstileWidget, { CAPTCHA_REQUIRED } from '@/components/TurnstileWidget'
import { oauthNextCookieString, withNextParam } from '@/lib/auth/next-path'
import { guestStartPathFromNext } from '@/lib/guest/link-state'

/**
 * Google Icon SVG Component
 * Simple inline SVG to avoid external dependencies
 */
function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  )
}

interface LoginViewProps {
  /**
   * `captchaToken`: token Turnstile, `null` khi chưa bật (xem `src/lib/auth/captcha.ts`).
   * Trả `true` khi đăng nhập xong và đang chuyển trang: nút giữ trạng thái bận.
   */
  onLogin: (email: string, password: string, captchaToken: string | null) => Promise<boolean>
  error: string
  sessionExpiredMessage?: string
  /**
   * Trang sẽ quay lại sau khi đăng nhập — ĐÃ qua `sanitizeNextPath`. Truyền
   * tiếp cho đăng nhập Google (qua cookie) và link đăng ký.
   */
  nextPath?: string | null
}

const FIELD =
  'h-12 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--background-raised)] px-4 text-base text-[var(--foreground)] placeholder:text-[var(--foreground-secondary)] transition-colors focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-teal-500/30'

export default function LoginView({ onLogin, error, sessionExpiredMessage, nextPath = null }: LoginViewProps) {
  const guestPath = guestStartPathFromNext(nextPath)
  // Người tới từ `/admin/...`: không mời đăng ký hay làm bài với tư cách khách.
  const forAdmin = nextPath !== null && /^\/admin(?:[/?#]|$)/.test(nextPath)
  const fieldId = useId()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const [googleError, setGoogleError] = useState('')
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaReset, setCaptchaReset] = useState(0)
  const busy = isLoading || isGoogleLoading
  const errorId = error ? `${fieldId}-error` : undefined

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || (CAPTCHA_REQUIRED && !captchaToken)) return

    setGoogleError('')
    setIsLoading(true)
    const leaving = await onLogin(email.trim(), password, captchaToken)
    if (leaving) return
    setIsLoading(false)
    // Token Turnstile chỉ dùng được một lần: lấy token mới cho lần bấm sau.
    setCaptchaToken(null)
    setCaptchaReset((n) => n + 1)
  }

  const handleGoogleSignIn = async () => {
    setGoogleError('')
    setIsGoogleLoading(true)
    const fail = () => {
      setGoogleError('Chưa mở được trang đăng nhập Google. Thử lại, hoặc dùng email và mật khẩu.')
      setIsGoogleLoading(false)
    }

    try {
      // `next` đi qua Google bằng cookie, không nằm trong `redirectTo` — xem
      // `OAUTH_NEXT_COOKIE`. Không có `next` thì chuỗi này XOÁ cookie cũ.
      document.cookie = oauthNextCookieString(nextPath, window.location.protocol === 'https:')

      const { error: oauthError } = await createClient().auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      })
      if (oauthError) fail()
    } catch {
      fail()
    }
  }

  const readCapsLock = (event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLock(event.getModifierState('CapsLock'))
  }

  return (
    <AuthStage
      title={forAdmin ? 'Khu quản trị' : 'Luyện thi Toán THPT'}
      lead={
        forAdmin ? 'Đăng nhập bằng tài khoản quản trị để vào soạn đề và xem kết quả lớp.' : 'Đăng nhập để bắt đầu.'
      }
    >
      <div className="space-y-5">
        {sessionExpiredMessage && <AuthNotice tone="warning">{sessionExpiredMessage}</AuthNotice>}

        {/* Học sinh bấm link phát đề mà chưa đăng nhập: báo trước là đề không mất,
            để em không tưởng link hỏng rồi bỏ đi. Admin thì luôn về `/admin`
            (`resolvePostLoginPath`), nên không hứa quay lại trang vừa mở. */}
        {nextPath && !forAdmin && (
          <AuthNotice tone="info">
            {nextPath.startsWith('/exam/')
              ? 'Đăng nhập xong sẽ vào thẳng đề thi bạn vừa mở. Chưa có tài khoản? Đăng ký ở cuối trang, đề vẫn được giữ.'
              : 'Đăng nhập xong sẽ quay lại trang bạn vừa mở.'}
          </AuthNotice>
        )}

        {error && (
          <AuthNotice tone="error" id={errorId}>
            {error}
          </AuthNotice>
        )}
        {googleError && <AuthNotice tone="error">{googleError}</AuthNotice>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor={`${fieldId}-email`} className="mb-1.5 block text-sm font-medium text-[var(--foreground)]">
              Email
            </label>
            <input
              id={`${fieldId}-email`}
              type="email"
              name="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="ten@gmail.com"
              aria-describedby={errorId}
              className={FIELD}
            />
          </div>
          <div>
            <label htmlFor={`${fieldId}-password`} className="mb-1.5 block text-sm font-medium text-[var(--foreground)]">
              Mật khẩu
            </label>
            <div className="relative">
              <input
                id={`${fieldId}-password`}
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                onKeyDown={readCapsLock}
                onKeyUp={readCapsLock}
                onBlur={() => setCapsLock(false)}
                aria-describedby={[errorId, capsLock && `${fieldId}-caps`].filter(Boolean).join(' ') || undefined}
                className={`${FIELD} pr-13`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((shown) => !shown)}
                aria-label="Hiện mật khẩu"
                aria-pressed={showPassword}
                className="absolute inset-y-1 right-1 flex w-11 items-center justify-center rounded-lg text-[var(--foreground-secondary)] transition-colors hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
              >
                {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
              </button>
            </div>
            {capsLock && (
              <p id={`${fieldId}-caps`} role="status" className="mt-1.5 text-sm text-amber-800 dark:text-amber-200">
                Caps Lock đang bật.
              </p>
            )}
          </div>

          <TurnstileWidget action="login" onToken={setCaptchaToken} resetSignal={captchaReset} />

          <button
            type="submit"
            disabled={busy || (CAPTCHA_REQUIRED && !captchaToken)}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-600 font-semibold text-white transition-colors hover:bg-teal-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background-card)] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-teal-500 dark:hover:bg-teal-400"
          >
            {isLoading ? (
              <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <LogIn className="h-5 w-5" aria-hidden="true" />
            )}
            {isLoading ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </button>
        </form>

        <div className="flex items-center gap-3 text-sm text-[var(--foreground-secondary)]" aria-hidden="true">
          <span className="h-px flex-1 bg-[var(--border)]" />
          hoặc
          <span className="h-px flex-1 bg-[var(--border)]" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={busy}
          className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--background-raised)] font-medium text-[var(--foreground)] transition-colors hover:border-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isGoogleLoading ? (
            <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : (
            <GoogleIcon className="h-5 w-5" />
          )}
          {isGoogleLoading ? 'Đang mở Google...' : 'Tiếp tục với Google'}
        </button>

        {/* Làm thử với tư cách khách (20261213): chỉ khi học sinh tới đây từ một
            thẻ đề ở trang chủ (`next=/exam/prepare/<id>`). Trang `/l/new` tự kiểm
            đề có mở cho khách không. */}
        {guestPath && (
          <div className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-center dark:border-teal-800 dark:bg-teal-950/40">
            <p className="text-sm text-[var(--foreground)]">Chỉ muốn làm thử đề này?</p>
            <Link href={guestPath} className="mt-1 inline-block text-sm font-semibold text-[var(--accent)] hover:underline">
              Làm với tư cách khách, chỉ cần nhập họ tên
            </Link>
          </div>
        )}

        {/* Đường về trang chủ nằm TRONG khung, chảy theo dòng tài liệu. Nút cũ neo
            vào góc màn hình nên trên điện thoại bị khung đăng nhập đè lên. */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
          <Link href="/" className="inline-flex min-h-10 items-center gap-1.5 rounded text-[var(--foreground-secondary)] hover:text-[var(--accent)]">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Về trang chủ
          </Link>
          {!forAdmin && (
            <p className="text-[var(--foreground-secondary)]">
              Chưa có tài khoản?{' '}
              <a href={withNextParam('/signup', nextPath)} className="font-semibold text-[var(--accent)] hover:underline">
                Đăng ký
              </a>
            </p>
          )}
        </div>
      </div>
    </AuthStage>
  )
}
