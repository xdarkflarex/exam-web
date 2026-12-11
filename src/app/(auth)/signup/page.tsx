'use client'

/**
 * Student Signup Page
 * 
 * Allows students to create new accounts with email/password.
 * After successful signup, users are redirected to login page.
 * 
 * SECURITY:
 * - Role is hardcoded as 'student' (no user input)
 * - Password validation on client and server
 * - Email format validation
 * - No auto-login after signup
 */

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { User, Mail, Lock, Eye, EyeOff, School, Users, CheckCircle } from 'lucide-react'
import Link from 'next/link'
import MinhMathLogo from '@/components/MinhMathLogo'
import TurnstileWidget, { CAPTCHA_REQUIRED } from '@/components/TurnstileWidget'
import { NEXT_PARAM, sanitizeNextPath, withNextParam } from '@/lib/auth/next-path'

// Password strength checker
function getPasswordStrength(password: string): { score: number; label: string; color: string } {
  let score = 0
  
  if (password.length >= 8) score++
  if (/[a-z]/.test(password)) score++
  if (/[A-Z]/.test(password)) score++
  if (/[0-9]/.test(password)) score++
  if (/[^A-Za-z0-9]/.test(password)) score++
  
  if (score <= 2) return { score, label: 'Yếu', color: 'text-red-600 dark:text-red-400' }
  if (score <= 3) return { score, label: 'Trung bình', color: 'text-amber-600 dark:text-amber-400' }
  return { score, label: 'Mạnh', color: 'text-green-600 dark:text-green-400' }
}

// Email validation
function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  return emailRegex.test(email)
}

/**
 * `useSearchParams()` phải nằm trong `<Suspense>` — cùng lý do như trang đăng
 * nhập (`src/app/(auth)/login/page.tsx`). Fallback là chính form, chỉ thiếu
 * `next`, để HTML dựng sẵn không bị trắng.
 */
export default function SignupPage() {
  return (
    <Suspense fallback={<SignupForm nextPath={null} />}>
      <SignupWithNext />
    </Suspense>
  )
}

function SignupWithNext() {
  const searchParams = useSearchParams()
  return <SignupForm nextPath={sanitizeNextPath(searchParams.get(NEXT_PARAM))} />
}

/**
 * @param nextPath trang học sinh mở trước khi tới đây (thường là link phát đề),
 *   đã lọc. Được chuyển tiếp sang trang đăng nhập để đăng nhập xong vào thẳng đề.
 */
function SignupForm({ nextPath }: { nextPath: string | null }) {
  const router = useRouter()

  // Form state
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    fullName: '',
    school: '',
    grade: '',
  })

  // UI state
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState('')
  // Token Turnstile dùng một lần: gửi xong (đúng hay sai) là lấy token mới.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaReset, setCaptchaReset] = useState(0)

  /**
   * Handle input changes
   */
  const handleChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }))
    
    // Clear field error when user starts typing
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }))
    }
    setServerError('')
  }

  /**
   * Validate form client-side
   */
  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {}

    // Email validation
    if (!formData.email.trim()) {
      newErrors.email = 'Email là bắt buộc'
    } else if (!isValidEmail(formData.email)) {
      newErrors.email = 'Email không hợp lệ'
    }

    // Password validation
    if (!formData.password) {
      newErrors.password = 'Mật khẩu là bắt buộc'
    } else if (formData.password.length < 8) {
      newErrors.password = 'Mật khẩu phải có ít nhất 8 ký tự'
    }

    // Confirm password validation
    if (!formData.confirmPassword) {
      newErrors.confirmPassword = 'Vui lòng xác nhận mật khẩu'
    } else if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Mật khẩu xác nhận không khớp'
    }

    // Full name validation
    if (!formData.fullName.trim()) {
      newErrors.fullName = 'Họ tên là bắt buộc'
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  /**
   * Handle form submission
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!validateForm()) {
      return
    }
    if (CAPTCHA_REQUIRED && !captchaToken) return

    setIsLoading(true)
    setServerError('')
    const token = captchaToken
    setCaptchaToken(null)
    setCaptchaReset(n => n + 1)

    try {
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: formData.email.trim(),
          password: formData.password,
          fullName: formData.fullName.trim(),
          school: formData.school.trim() || null,
          // Gửi KHỐI (10/11/12), không gửi `class_id`. Server tra ra khoá lớp
          // thật — xem chú thích ở `src/app/api/auth/signup/route.ts`.
          grade: formData.grade ? Number(formData.grade) : null,
          captchaToken: token,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        setServerError(data.error || 'Đã xảy ra lỗi khi đăng ký')
        setIsLoading(false)
        return
      }

      // Success - redirect to login with success message (giữ `next`)
      router.push(withNextParam('/login?signup=success', nextPath))
    } catch (error) {
      setServerError('Không thể kết nối đến máy chủ. Vui lòng thử lại.')
      setIsLoading(false)
    }
  }

  const passwordStrength = getPasswordStrength(formData.password)

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-100 dark:bg-slate-900 transition-colors">
      <div className="w-full max-w-md">
        {/* Signup Card */}
        <div className="bg-slate-200 dark:bg-slate-800 rounded-2xl shadow-xl p-8 border border-slate-300 dark:border-slate-700 animate-fade-in-up">
          
          {/* Header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center mb-4 bounce-in">
              <MinhMathLogo size={64} />
            </div>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">
              Tạo tài khoản
            </h1>
            <p className="text-slate-600 dark:text-slate-400 mt-2">
              Đăng ký tài khoản học sinh
            </p>
          </div>

          {/* Server Error */}
          {serverError && (
            <div className="mb-4 p-3 rounded-xl bg-red-100 dark:bg-red-900/30 border border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 text-sm">
              {serverError}
            </div>
          )}

          {/* Signup Form */}
          <form onSubmit={handleSubmit} className="space-y-4 animate-list-stagger">
            {/* Email */}
            <div>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                <Mail className="w-4 h-4" />
                Email <span className="text-red-500">*</span>
              </label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => handleChange('email', e.target.value)}
                placeholder="Nhập email của bạn"
                className={`w-full px-4 py-3 rounded-xl border bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-teal-500/20 dark:focus:ring-teal-400/20 outline-none transition-all ${
                  errors.email 
                    ? 'border-red-300 dark:border-red-600 focus:border-red-500 dark:focus:border-red-400' 
                    : 'border-slate-300 dark:border-slate-600 focus:border-teal-500 dark:focus:border-teal-400'
                }`}
              />
              {errors.email && (
                <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.email}</p>
              )}
            </div>

            {/* Password */}
            <div>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                <Lock className="w-4 h-4" />
                Mật khẩu <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={formData.password}
                  onChange={(e) => handleChange('password', e.target.value)}
                  placeholder="Nhập mật khẩu"
                  className={`w-full px-4 py-3 pr-12 rounded-xl border bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-teal-500/20 dark:focus:ring-teal-400/20 outline-none transition-all ${
                    errors.password 
                      ? 'border-red-300 dark:border-red-600 focus:border-red-500 dark:focus:border-red-400' 
                      : 'border-slate-300 dark:border-slate-600 focus:border-teal-500 dark:focus:border-teal-400'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              
              {/* Password Strength Indicator */}
              {formData.password && (
                <div className="mt-2">
                  <div className="flex items-center gap-2 mb-1">
                    <div className="flex-1 h-1 bg-slate-300 dark:bg-slate-600 rounded-full overflow-hidden">
                      <div 
                        className={`h-full transition-all duration-300 ${
                          passwordStrength.score <= 2 ? 'bg-red-500' :
                          passwordStrength.score <= 3 ? 'bg-amber-500' : 'bg-green-500'
                        }`}
                        style={{ width: `${(passwordStrength.score / 5) * 100}%` }}
                      />
                    </div>
                    <span className={`text-xs font-medium ${passwordStrength.color}`}>
                      {passwordStrength.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sử dụng ít nhất 8 ký tự với chữ hoa, chữ thường và số
                  </p>
                </div>
              )}
              
              {errors.password && (
                <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.password}</p>
              )}
            </div>

            {/* Confirm Password */}
            <div>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                <Lock className="w-4 h-4" />
                Xác nhận mật khẩu <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={formData.confirmPassword}
                  onChange={(e) => handleChange('confirmPassword', e.target.value)}
                  placeholder="Nhập lại mật khẩu"
                  className={`w-full px-4 py-3 pr-12 rounded-xl border bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-teal-500/20 dark:focus:ring-teal-400/20 outline-none transition-all ${
                    errors.confirmPassword 
                      ? 'border-red-300 dark:border-red-600 focus:border-red-500 dark:focus:border-red-400' 
                      : 'border-slate-300 dark:border-slate-600 focus:border-teal-500 dark:focus:border-teal-400'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                >
                  {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {errors.confirmPassword && (
                <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.confirmPassword}</p>
              )}
            </div>

            {/* Full Name */}
            <div>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                <User className="w-4 h-4" />
                Họ và tên <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={formData.fullName}
                onChange={(e) => handleChange('fullName', e.target.value)}
                placeholder="Nhập họ tên đầy đủ"
                className={`w-full px-4 py-3 rounded-xl border bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-teal-500/20 dark:focus:ring-teal-400/20 outline-none transition-all ${
                  errors.fullName 
                    ? 'border-red-300 dark:border-red-600 focus:border-red-500 dark:focus:border-red-400' 
                    : 'border-slate-300 dark:border-slate-600 focus:border-teal-500 dark:focus:border-teal-400'
                }`}
              />
              {errors.fullName && (
                <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.fullName}</p>
              )}
            </div>

            {/* School - Optional */}
            <div>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                <School className="w-4 h-4" />
                Trường học <span className="text-slate-400 text-xs">(không bắt buộc)</span>
              </label>
              <input
                type="text"
                value={formData.school}
                onChange={(e) => handleChange('school', e.target.value)}
                placeholder="VD: THPT Nguyễn Du"
                className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:border-teal-500 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-500/20 dark:focus:ring-teal-400/20 outline-none transition-all"
              />
            </div>

            {/* Lớp — CHỌN, không gõ.

                Ô chữ tự do trước đây ghi thẳng thứ người dùng gõ vào
                `profiles.class_id`, trong khi cột đó là khoá trỏ tới
                `classes.id`. Không có FOREIGN KEY nào chặn nên "10a1", "9/1",
                "12" đều lọt, và học sinh đó không thuộc lớp nào cả — bài tập
                giao theo lớp không bao giờ tới được họ.

                Danh sách cố định 10/11/12 chứ không tải từ `classes`: trang này
                chạy bằng vai trò `anon`, mà `anon` không có quyền đọc bảng
                `classes` (`20260722`). Khối là thứ học sinh tự biết; ghép khối
                sang lớp cụ thể là việc của server. */}
            <div>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                <Users className="w-4 h-4" />
                Lớp <span className="text-slate-400 text-xs">(không bắt buộc)</span>
              </label>
              <select
                value={formData.grade}
                onChange={(e) => handleChange('grade', e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-100 focus:border-teal-500 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-500/20 dark:focus:ring-teal-400/20 outline-none transition-all"
              >
                <option value="">Chưa chọn</option>
                <option value="10">Lớp 10</option>
                <option value="11">Lớp 11</option>
                <option value="12">Lớp 12</option>
              </select>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Thầy cô sẽ xếp em vào lớp cụ thể sau.
              </p>
            </div>

            <TurnstileWidget action="signup" onToken={setCaptchaToken} resetSignal={captchaReset} />

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading || (CAPTCHA_REQUIRED && !captchaToken)}
              className="w-full py-3.5 rounded-xl bg-teal-600 hover:bg-teal-700 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:bg-slate-400 dark:disabled:bg-slate-600 disabled:cursor-not-allowed text-white font-semibold shadow-lg shadow-teal-600/20 dark:shadow-teal-500/20 transition-all active:scale-[0.98] flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  Đang tạo tài khoản...
                </>
              ) : (
                <>
                  <CheckCircle className="w-5 h-5" />
                  Tạo tài khoản
                </>
              )}
            </button>
          </form>

          {/* Login Link */}
          <div className="mt-6 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Đã có tài khoản?{' '}
              <Link
                href={withNextParam('/login', nextPath)}
                className="text-teal-600 dark:text-teal-400 hover:text-teal-700 dark:hover:text-teal-300 font-medium transition-colors"
              >
                Đăng nhập
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
