'use client'

import { useState } from 'react'
import { navigateWithFullReload } from '@/lib/auth/full-reload'
import { KeyRound, Eye, EyeOff, Loader2, CheckCircle, AlertCircle } from 'lucide-react'
import { nextPathFromSearch, withNextParam } from '@/lib/auth/next-path'

type ChangePasswordResponse = {
  success?: boolean
  error?: string
  redirectTo?: string
}

export default function ChangePasswordPage() {
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const validate = (): string | null => {
    if (newPassword.length < 8) return 'Mật khẩu phải có ít nhất 8 ký tự.'
    if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword))
      return 'Mật khẩu cần ít nhất 1 chữ hoa, 1 chữ thường và 1 số.'
    if (newPassword !== confirmPassword) return 'Mật khẩu xác nhận không khớp.'
    return null
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const v = validate()
    if (v) { setError(v); return }

    setSubmitting(true)
    setError(null)
    // Middleware gắn `?next=` khi bắt đổi mật khẩu giữa đường tới một đề; server
    // lọc lại và trả về `redirectTo` tương ứng.
    const next = nextPathFromSearch(window.location.search)
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword, confirmPassword, next }),
      })

      let payload: ChangePasswordResponse = {}
      try {
        payload = await response.json() as ChangePasswordResponse
      } catch {
        // The status code remains authoritative if an upstream failure returns no JSON.
      }

      if (response.status === 401) {
        navigateWithFullReload(withNextParam('/login', next), { replace: true })
        return
      }

      if (!response.ok || payload.success !== true || typeof payload.redirectTo !== 'string') {
        setError(payload.error || 'Không thể đổi mật khẩu. Vui lòng thử lại.')
        return
      }

      setNewPassword('')
      setConfirmPassword('')
      // Tải lại trang: link nào đã prefetch lúc còn phải đổi mật khẩu đều bị
      // middleware đẩy về đây (src/lib/auth/full-reload.ts).
      navigateWithFullReload(payload.redirectTo, { replace: true })
    } catch {
      setError('Lỗi kết nối. Vui lòng thử lại.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900 p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-100 dark:border-slate-700 p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-teal-100 dark:bg-teal-900/30 flex items-center justify-center mb-3">
            <KeyRound className="w-7 h-7 text-teal-600 dark:text-teal-400" />
          </div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-white">Đổi mật khẩu</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Em đang dùng mật khẩu tạm do thầy cô cấp. Đặt mật khẩu của riêng em để bảo mật tài khoản.
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Mật khẩu mới</label>
            <div className="relative">
              <input
                type={showPwd ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                required
                className="w-full px-4 py-2.5 pr-10 bg-slate-50 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 text-slate-800 dark:text-slate-100"
                placeholder="Ít nhất 8 ký tự"
              />
              <button
                type="button"
                onClick={() => setShowPwd(v => !v)}
                aria-label={showPwd ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
              >
                {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Xác nhận mật khẩu</label>
            <input
              type={showPwd ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
              className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 text-slate-800 dark:text-slate-100"
              placeholder="Nhập lại mật khẩu mới"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-colors"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
            Đặt mật khẩu & tiếp tục
          </button>
        </form>
      </div>
    </div>
  )
}
