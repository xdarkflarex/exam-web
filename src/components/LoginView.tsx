import React, { useState } from 'react'
import { LogIn, ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'
import MinhMathLogo from '@/components/MinhMathLogo'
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
  /** `captchaToken`: token Turnstile, `null` khi chưa bật (xem `src/lib/auth/captcha.ts`). */
  onLogin: (email: string, password: string, captchaToken: string | null) => Promise<void>
  error: string
  sessionExpiredMessage?: string
  /**
   * Trang sẽ quay lại sau khi đăng nhập — ĐÃ qua `sanitizeNextPath`. Truyền
   * tiếp cho đăng nhập Google (qua cookie) và link đăng ký.
   */
  nextPath?: string | null
}

export default function LoginView({
  onLogin,
  error,
  sessionExpiredMessage,
  nextPath = null,
}: LoginViewProps) {
  const guestPath = guestStartPathFromNext(nextPath)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const [googleError, setGoogleError] = useState('')
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaReset, setCaptchaReset] = useState(0)

  const supabase = createClient()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !password || (CAPTCHA_REQUIRED && !captchaToken)) return

    setIsLoading(true)
    try {
      await onLogin(email, password, captchaToken)
    } finally {
      setIsLoading(false)
      // Token Turnstile chỉ dùng được một lần: lấy token mới cho lần bấm sau.
      setCaptchaToken(null)
      setCaptchaReset(n => n + 1)
    }
  }

  /**
   * Handle Google Sign-In via Supabase OAuth
   */
  const handleGoogleSignIn = async () => {
    setGoogleError('')
    setIsGoogleLoading(true)
    
    try {
      // `next` đi qua Google bằng cookie, không nằm trong `redirectTo` — xem
      // `OAUTH_NEXT_COOKIE`. Không có `next` thì chuỗi này XOÁ cookie cũ.
      document.cookie = oauthNextCookieString(nextPath, window.location.protocol === 'https:')

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      })
      
      if (error) {
        setGoogleError(error.message)
        setIsGoogleLoading(false)
      }
    } catch (err) {
      setGoogleError('Đã xảy ra lỗi khi đăng nhập với Google')
      setIsGoogleLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-100 dark:bg-slate-900 transition-colors">
      <div className="w-full max-w-md">
        {/* Login Card - Anti-eye-strain design */}
        <div className="bg-slate-200 dark:bg-slate-800 rounded-2xl shadow-xl p-8 border border-slate-300 dark:border-slate-700 animate-fade-in-up">
          
          {/* Header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center mb-4 bounce-in">
              <MinhMathLogo size={64} />
            </div>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">
              Luyện Thi Toán THPT
            </h1>
            <p className="text-slate-600 dark:text-slate-400 mt-2">
              Đăng nhập để bắt đầu
            </p>
          </div>

          {/* Session Expired Message */}
          {sessionExpiredMessage && (
            <div className="mb-4 p-3 rounded-xl bg-amber-100 dark:bg-amber-900/30 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 text-sm">
              {sessionExpiredMessage}
            </div>
          )}

          {/* Học sinh bấm link phát đề mà chưa đăng nhập: báo trước là đề
              không mất, để em không tưởng link hỏng rồi bỏ đi. */}
          {nextPath && (
            <div className="mb-4 p-3 rounded-xl bg-teal-50 dark:bg-teal-900/30 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200 text-sm">
              {nextPath.startsWith('/exam/')
                ? 'Đăng nhập xong sẽ vào thẳng đề thi bạn vừa mở. Chưa có tài khoản? Đăng ký ở cuối trang, đề vẫn được giữ.'
                : 'Đăng nhập xong sẽ quay lại trang bạn vừa mở.'}
            </div>
          )}

          {/* Google Sign-In Button */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isGoogleLoading || isLoading}
            className="w-full py-3 px-4 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-slate-50 dark:hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-medium btn-action flex items-center justify-center gap-3 mb-6"
          >
            {isGoogleLoading ? (
              <>
                <div className="w-5 h-5 border-2 border-slate-400 border-t-transparent rounded-full animate-spin"></div>
                Đang kết nối...
              </>
            ) : (
              <>
                <GoogleIcon className="w-5 h-5" />
                Tiếp tục với Google
              </>
            )}
          </button>

          {/* Google Error */}
          {googleError && (
            <div className="mb-4 p-3 rounded-xl bg-red-100 dark:bg-red-900/30 border border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 text-sm flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-red-500 flex-shrink-0"></div>
              {googleError}
            </div>
          )}

          {/* Divider */}
          <div className="relative mb-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-300 dark:border-slate-600"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-3 bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                hoặc đăng nhập bằng email
              </span>
            </div>
          </div>

          {/* Email/Password Form */}
          <form onSubmit={handleSubmit} className="space-y-4 animate-list-stagger">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email
              </label>
              <input 
                type="email" 
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="Nhập email của bạn"
                className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:border-teal-500 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-500/20 dark:focus:ring-teal-400/20 outline-none transition-all"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Mật khẩu
              </label>
              <input 
                type="password" 
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:border-teal-500 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-500/20 dark:focus:ring-teal-400/20 outline-none transition-all"
              />
            </div>

            <TurnstileWidget action="login" onToken={setCaptchaToken} resetSignal={captchaReset} />

            {/* Error Message */}
            {error && (
              <div className="p-3 rounded-xl bg-red-100 dark:bg-red-900/30 border border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 text-sm flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-red-500 flex-shrink-0"></div>
                {error}
              </div>
            )}

            {/* Submit Button */}
            <button 
              type="submit"
              disabled={isLoading || isGoogleLoading || !email || !password || (CAPTCHA_REQUIRED && !captchaToken)}
              className="w-full py-3.5 rounded-xl bg-teal-600 hover:bg-teal-700 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:bg-slate-400 dark:disabled:bg-slate-600 disabled:cursor-not-allowed text-white font-semibold shadow-lg shadow-teal-600/20 dark:shadow-teal-500/20 btn-action mt-2 flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  Đang đăng nhập...
                </>
              ) : (
                <>
                  <LogIn className="w-5 h-5" />
                  Đăng nhập
                </>
              )}
            </button>
          </form>
          
          {/* Signup Link */}
          <div className="mt-6 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Chưa có tài khoản?{' '}
              <a
                href={withNextParam('/signup', nextPath)}
                className="text-teal-600 dark:text-teal-400 hover:text-teal-700 dark:hover:text-teal-300 font-medium transition-colors"
              >
                Đăng ký
              </a>
            </p>
          </div>

          {/* Làm thử với tư cách khách (20261213): chỉ khi học sinh tới đây từ
              một thẻ đề ở trang chủ (`next=/exam/prepare/<id>`). Trang `/l/new`
              tự kiểm đề có mở cho khách không. */}
          {guestPath && (
            <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50 p-4 text-center dark:border-teal-800 dark:bg-teal-900/20">
              <p className="text-sm text-slate-700 dark:text-slate-200">Chỉ muốn làm thử đề này?</p>
              <Link
                href={guestPath}
                className="mt-1 inline-block text-sm font-medium text-teal-700 hover:text-teal-800 hover:underline dark:text-teal-300 dark:hover:text-teal-200"
              >
                Làm với tư cách khách, chỉ cần nhập họ tên
              </Link>
            </div>
          )}

          {/* Đường về trang chủ.

              Nút này trước đây là `fixed top-4 left-4`, tức nằm NGOÀI thẻ đăng
              nhập và neo vào viewport. Trên điện thoại nó chồng lên phần trên
              của thẻ và không bấm được — thẻ vẽ sau nên nằm trên, và vùng chạm
              của nút bị thẻ nuốt. Đưa vào trong thẻ thì nó chảy theo cùng dòng
              tài liệu với mọi thứ còn lại, không cần z-index và không phụ thuộc
              chiều cao màn hình. */}
          <div className="mt-4 text-center">
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-100 px-4 py-2.5 text-sm font-medium text-slate-600 transition-all hover:bg-slate-50 active:scale-95 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-600"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Về trang chủ
            </Link>
          </div>

          {/* Footer */}
          <div className="mt-4 text-center">
            <p className="text-xs text-slate-500 dark:text-slate-500">
              © 2025 Minh Math. Luyện Thi Toán - Tin Cấp 2/Cấp 3
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
