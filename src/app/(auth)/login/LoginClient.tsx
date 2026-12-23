'use client'

/**
 * Phần chạy ở trình duyệt của `/login` (khung dựng ở `page.tsx`).
 * 
 * IMPORTANT: This page uses LOCAL loading state only.
 * Global loading overlay is NOT used here to prevent stuck loading issues
 * when redirecting to OTP verification or OAuth flows.
 */

import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import LoginView from '@/components/LoginView'
import { oauthErrorMessage, passwordErrorMessage } from '@/lib/auth/login-messages'
import { CAPTCHA_ERROR_MESSAGE, isCaptchaError, withCaptchaToken } from '@/lib/auth/captcha'
import {
  NEXT_PARAM,
  resolvePostLoginPath,
  sanitizeNextPath,
  withNextParam,
} from '@/lib/auth/next-path'
import { clearSessionData } from '@/lib/session/utils'
import { navigateWithFullReload } from '@/lib/auth/full-reload'

export default function LoginClient() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = createClient()

  // `null` = chưa bấm đăng nhập lần nào: còn hiện lỗi Google mang theo trên URL.
  const [error, setError] = useState<string | null>(null)
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState('')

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

  /** Trả `true` khi đang rời trang: nút giữ trạng thái bận cho tới lúc trang mới hiện. */
  const handleLogin = async (
    email: string,
    password: string,
    captchaToken: string | null
  ): Promise<boolean> => {
    const fail = (message: string) => {
      setError(message)
      return false
    }
    // Mọi lối ra sau khi có phiên đều TẢI LẠI TRANG, không dùng `router`: cache
    // router còn giữ kết quả prefetch lúc chưa đăng nhập (link `/learn`, thẻ đề ở
    // trang chủ -> trang đăng nhập), và bấm lại các link đó sẽ ra trang đăng nhập.
    // Xem `src/lib/auth/full-reload.ts`.
    const leave = (path: string) => {
      navigateWithFullReload(path, { replace: true })
      return true
    }

    setError('')
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
        options: withCaptchaToken({}, captchaToken),
      })
      if (authError) {
        return fail(isCaptchaError(authError) ? CAPTCHA_ERROR_MESSAGE : passwordErrorMessage(authError))
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', data.user.id)
        .single()

      if (profileError?.code === 'PGRST116') {
        // Có tài khoản nhưng chưa có hồ sơ.
        return leave(withNextParam('/complete-profile', nextPath))
      }
      if (profileError) {
        return fail('Đăng nhập được nhưng chưa đọc được hồ sơ. Kiểm tra mạng rồi thử lại.')
      }
      if (!profile.role) {
        return fail('Tài khoản chưa được gán quyền. Liên hệ thầy để được xử lý.')
      }

      // Admin qua bước nhập mã; công tắc OTP đang tắt thì middleware đưa thẳng vào
      // `/admin`. Học sinh về đúng trang đã mở (link phát đề) nếu có.
      return leave(profile.role === 'admin' ? '/admin/verify-otp' : resolvePostLoginPath(profile.role, nextPath))
    } catch (err) {
      console.error('Login error:', err)
      return fail('Không kết nối được máy chủ đăng nhập. Kiểm tra mạng rồi thử lại.')
    }
  }

  return (
    <LoginView
      onLogin={handleLogin}
      error={error ?? oauthErrorMessage(searchParams.get('error'))}
      sessionExpiredMessage={sessionExpiredMessage}
      nextPath={nextPath}
    />
  )
}
