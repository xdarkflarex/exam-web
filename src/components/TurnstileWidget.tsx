'use client'

import { useEffect, useRef, useState } from 'react'
import { turnstileSiteKey } from '@/lib/auth/captcha'

/**
 * Ô kiểm tra chống bot Cloudflare Turnstile. Cách bật và thứ tự bật: xem đầu
 * `src/lib/auth/captcha.ts`.
 *
 * Tự viết thay cho thư viện npm: chỉ cần nạp đúng script chính chủ của
 * Cloudflare (không được tự host hay cache lại) rồi gọi `turnstile.render`.
 *
 * Token dùng một lần: form tăng `resetSignal` sau mỗi lần gửi để lấy token mới.
 */

// Phải viết nguyên văn `process.env.NEXT_PUBLIC_...` để Next.js nhúng lúc build.
const SITE_KEY = turnstileSiteKey(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)

/** Có site key thì form phải đợi token rồi mới cho bấm gửi. */
export const CAPTCHA_REQUIRED = SITE_KEY !== null

const ONLOAD_CALLBACK = '__minhMathTurnstileOnload'
const SCRIPT_URL = `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=${ONLOAD_CALLBACK}`

interface TurnstileApi {
  render: (container: HTMLElement, options: Record<string, unknown>) => string | undefined
  reset: (widgetId: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
    [ONLOAD_CALLBACK]?: () => void
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    window[ONLOAD_CALLBACK] = () => {
      if (window.turnstile) resolve(window.turnstile)
      else reject(new Error('TURNSTILE_MISSING'))
    }
    const script = document.createElement('script')
    script.src = SCRIPT_URL
    script.async = true
    script.onerror = () => {
      // Cho lần mở trang sau thử nạp lại, thay vì nhớ mãi một lần mạng chập chờn.
      scriptPromise = null
      script.remove()
      reject(new Error('TURNSTILE_SCRIPT_FAILED'))
    }
    document.head.appendChild(script)
  })
  return scriptPromise
}

interface TurnstileWidgetProps {
  /** Token mới, hoặc `null` khi token hết hạn hay ô kiểm tra lỗi. */
  onToken: (token: string | null) => void
  /** Nhãn hiện trong thống kê Cloudflare, để biết token đến từ trang nào. */
  action?: 'login' | 'signup' | 'change-password' | 'enrollment' | 'guest'
  /** Tăng số này sau mỗi lần gửi form để lấy token mới. */
  resetSignal?: number
}

export default function TurnstileWidget({ onToken, action, resetSignal = 0 }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetIdRef = useRef<string | null>(null)
  const onTokenRef = useRef(onToken)
  const [problem, setProblem] = useState<'script' | 'widget' | null>(null)

  useEffect(() => {
    onTokenRef.current = onToken
  }, [onToken])

  useEffect(() => {
    if (!SITE_KEY) return
    let cancelled = false
    loadTurnstile()
      .then(turnstile => {
        if (cancelled || !containerRef.current) return
        const id = turnstile.render(containerRef.current, {
          sitekey: SITE_KEY,
          action,
          // Theo giao diện của app (lớp `dark` trên <html>), không theo hệ điều
          // hành: học sinh có thể chọn nền tối trong app khi máy để nền sáng.
          theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
          language: 'vi',
          size: 'flexible',
          callback: (token: string) => {
            setProblem(null)
            onTokenRef.current(token)
          },
          'expired-callback': () => onTokenRef.current(null),
          'timeout-callback': () => onTokenRef.current(null),
          'error-callback': () => {
            setProblem('widget')
            onTokenRef.current(null)
          },
        })
        widgetIdRef.current = id ?? null
        if (!id) setProblem('widget')
      })
      .catch(() => {
        if (!cancelled) setProblem('script')
      })
    return () => {
      cancelled = true
      const id = widgetIdRef.current
      widgetIdRef.current = null
      if (id && window.turnstile) window.turnstile.remove(id)
    }
  }, [action])

  useEffect(() => {
    if (resetSignal === 0) return
    const id = widgetIdRef.current
    if (id && window.turnstile) window.turnstile.reset(id)
  }, [resetSignal])

  if (!SITE_KEY) return null

  return (
    <div>
      <div ref={containerRef} className="min-h-[65px]" />
      {problem && (
        <p role="alert" className="mt-1 text-xs text-amber-700 dark:text-amber-300">
          {problem === 'script'
            ? 'Không tải được ô kiểm tra chống bot của Cloudflare. Tải lại trang hoặc tắt trình chặn quảng cáo cho trang này.'
            : 'Ô kiểm tra chống bot gặp lỗi. Đợi vài giây cho nó tự thử lại, hoặc tải lại trang.'}
        </p>
      )}
    </div>
  )
}
