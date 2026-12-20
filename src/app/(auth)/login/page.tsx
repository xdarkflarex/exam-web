'use client'

/**
 * Login Page
 * 
 * IMPORTANT: This page uses LOCAL loading state only.
 * Global loading overlay is NOT used here to prevent stuck loading issues
 * when redirecting to OTP verification or OAuth flows.
 */

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import LoginView from '@/components/LoginView'
import { CAPTCHA_ERROR_MESSAGE, isCaptchaError, withCaptchaToken } from '@/lib/auth/captcha'
import {
  NEXT_PARAM,
  resolvePostLoginPath,
  sanitizeNextPath,
  withNextParam,
} from '@/lib/auth/next-path'
import { clearSessionData } from '@/lib/session/utils'
import { navigateWithFullReload } from '@/lib/auth/full-reload'

/**
 * `useSearchParams()` bắt buộc phải nằm trong ranh giới `<Suspense>`.
 *
 * Query string chỉ có ở phía client, nên khi Next dựng sẵn trang này lúc build
 * nó phải bỏ qua phần phụ thuộc vào query và render `fallback` trước. Không có
 * `<Suspense>` thì build đổ với `missing-suspense-with-csr-bailout`.
 *
 * VÌ SAO TRƯỚC ĐÂY KHÔNG ĐỔ. `ThemeProvider` cũ trả `null` cho tới khi mount,
 * nên toàn bộ cây con KHÔNG được render lúc prerender và `useSearchParams()`
 * không bao giờ chạy. Bỏ chặn render (2026-08-07, để hết nháy trắng khi đổi
 * theme) làm lỗi vốn có lộ ra. Cùng loại với hai lỗi hydration đã sửa cùng ngày:
 * chặn SSR không phải là sửa, chỉ là giấu.
 */
export default function LoginPage() {
  return (
    <Suspense fallback={<LoginView onLogin={async () => {}} error="" sessionExpiredMessage="" />}>
      <LoginPageContent />
    </Suspense>
  )
}

function LoginPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = createClient()

  const [error, setError] = useState('')
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  // Trang học sinh mở trước khi bị đưa tới đây (thường là link phát đề), đã lọc.
  // `null` = không có hoặc không an toàn -> đi về chỗ mặc định như trước.
  const nextPath = sanitizeNextPath(searchParams.get(NEXT_PARAM))

  // Handle session expiry message and signup success from redirect
  // Also check if user already has a valid session
  useEffect(() => {
    const checkExistingSession = async () => {
      const expired = searchParams.get('expired')
      const reason = searchParams.get('reason')
      const signup = searchParams.get('signup')
      const next = sanitizeNextPath(searchParams.get(NEXT_PARAM))
      
      // If not coming from session expiry, check if user already has valid session
      if (!expired) {
        const { data: { user } } = await supabase.auth.getUser()
        
        if (user) {
          // User has valid Supabase session - check profile and redirect
          const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()
          
          if (profile?.role) {
            // Has profile - redirect to appropriate dashboard
            if (profile.role === 'admin') {
              navigateWithFullReload('/admin/verify-otp', { replace: true })
            } else {
              navigateWithFullReload(resolvePostLoginPath(profile.role, next), { replace: true })
            }
            return
          } else {
            // Has session but no profile - redirect to complete profile
            navigateWithFullReload(withNextParam('/complete-profile', next), { replace: true })
            return
          }
        }
      }
      
      if (expired === 'true') {
        // Clear any remaining session data
        clearSessionData()
        
        // Also sign out from Supabase to ensure clean state
        await supabase.auth.signOut()
        
        if (reason === 'idle') {
          setSessionExpiredMessage('Phiên đăng nhập đã hết hạn do không hoạt động. Vui lòng đăng nhập lại.')
        } else if (reason === 'absolute') {
          setSessionExpiredMessage('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.')
        } else {
          setSessionExpiredMessage('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.')
        }
        
        // Clean up URL — bỏ cờ hết phiên nhưng GIỮ `next`, không thì mất đề.
        router.replace(withNextParam('/login', next))
      } else if (signup === 'success') {
        setSessionExpiredMessage('Tài khoản đã được tạo thành công! Vui lòng đăng nhập.')
        
        // Clean up URL — giữ `next` như trên.
        router.replace(withNextParam('/login', next))
      }
    }
    
    checkExistingSession()
  }, [searchParams, router, supabase])

  const handleLogin = async (email: string, password: string, captchaToken: string | null) => {
    setError('')
    setIsLoading(true)

    try {
      const { data, error: authError } =
        await supabase.auth.signInWithPassword({
          email,
          password,
          options: withCaptchaToken({}, captchaToken),
        })

      if (authError) {
        // Handle specific auth errors with Vietnamese messages
        if (isCaptchaError(authError)) {
          setError(CAPTCHA_ERROR_MESSAGE)
        } else if (authError.message.includes('Invalid login credentials')) {
          setError('Email hoặc mật khẩu không đúng')
        } else if (authError.message.includes('Email not confirmed')) {
          setError('Email chưa được xác minh. Vui lòng kiểm tra hộp thư.')
        } else if (authError.message.includes('Too many requests')) {
          setError('Quá nhiều lần thử. Vui lòng đợi vài phút.')
        } else {
          setError(authError.message)
        }
        setIsLoading(false)
        return
      }

      const user = data.user
      if (!user) {
        setError('Không tìm thấy thông tin người dùng')
        setIsLoading(false)
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

      if (profileError || !profile?.role) {
        // User exists in auth but no profile - redirect to complete profile
        if (profileError?.code === 'PGRST116') {
          navigateWithFullReload(withNextParam('/complete-profile', nextPath), { replace: true })
          return
        }
        setError('Tài khoản chưa được gán quyền. Vui lòng liên hệ admin.')
        setIsLoading(false)
        return
      }

      // ============================================
      // ADMIN 2FA FLOW
      // ============================================
      if (profile.role === 'admin') {
        navigateWithFullReload('/admin/verify-otp', { replace: true })
        return
      }

      // Học sinh: về đúng trang đã mở (link phát đề) nếu có, không thì dashboard.
      //
      // Mọi lối ra sau khi có phiên ở trang này đều TẢI LẠI TRANG, không dùng
      // `router`: cache router còn giữ kết quả prefetch lúc chưa đăng nhập (link
      // `/learn`, thẻ đề ở trang chủ -> trang đăng nhập), và bấm lại các link đó
      // sẽ ra trang đăng nhập. Xem `src/lib/auth/full-reload.ts`.
      navigateWithFullReload(resolvePostLoginPath(profile.role, nextPath), { replace: true })
    } catch (err) {
      console.error('Login error:', err)
      setError('Đã xảy ra lỗi. Vui lòng thử lại.')
      setIsLoading(false)
    }
  }

  return (
    <LoginView
      onLogin={handleLogin}
      error={error}
      sessionExpiredMessage={sessionExpiredMessage}
      nextPath={nextPath}
    />
  )
}
