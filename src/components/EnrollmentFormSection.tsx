'use client'

import { useState } from 'react'
import TurnstileWidget, { CAPTCHA_REQUIRED } from '@/components/TurnstileWidget'
import { Phone, Mail, User, Users, GraduationCap, CheckCircle, AlertCircle, Loader2, ArrowRight, MessageSquare } from 'lucide-react'
import SectionHeading from '@/components/landing/SectionHeading'
import { surfaceClass, type SectionSurface } from '@/components/landing/sectionSurface'

const CLASSES = ['Toán 10', 'Toán 11', 'Toán 12', 'Tin học'] as const

interface EnrollmentFormSectionProps {
  title?: string
  subtitle?: string
  surface?: SectionSurface
}

interface FormState {
  full_name: string
  email: string
  phone: string
  class: string
  parent_name: string
  parent_phone: string
  user_notes: string
}

const INITIAL_FORM: FormState = {
  full_name: '',
  email: '',
  phone: '',
  class: '',
  parent_name: '',
  parent_phone: '',
  user_notes: '',
}

export default function EnrollmentFormSection({
  title = 'Đăng ký học ngay hôm nay',
  subtitle = 'Điền thông tin bên dưới, chúng tôi sẽ liên hệ với bạn trong 24 giờ',
  surface = 'plain',
}: EnrollmentFormSectionProps) {
  const [form, setForm] = useState<FormState>(INITIAL_FORM)
  const [errors, setErrors] = useState<Partial<FormState>>({})
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [message, setMessage] = useState('')
  // Chống bot (2026-12-14): token Turnstile dùng một lần, lấy mới sau mỗi lần gửi.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaReset, setCaptchaReset] = useState(0)
  // Form nằm cuối trang chủ: chỉ nạp ô Cloudflare khi người xem bắt đầu điền,
  // không bắt mọi lượt xem trang chủ tải script của Cloudflare.
  const [engaged, setEngaged] = useState(false)

  const validate = (): boolean => {
    const newErrors: Partial<FormState> = {}

    if (!form.full_name.trim() || form.full_name.trim().length < 2) {
      newErrors.full_name = 'Vui lòng nhập tên (tối thiểu 2 ký tự)'
    }
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      newErrors.email = 'Vui lòng nhập email hợp lệ'
    }
    if (!form.phone.trim() || !/^[0-9]{9,11}$/.test(form.phone.trim().replace(/\s/g, ''))) {
      newErrors.phone = 'Vui lòng nhập số điện thoại (9–11 số)'
    }
    if (!form.class) {
      newErrors.class = 'Vui lòng chọn lớp học'
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleChange = (field: keyof FormState, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }))
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: undefined }))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validate()) return
    if (CAPTCHA_REQUIRED && !captchaToken) {
      setStatus('error')
      setMessage('Đợi ô kiểm tra chống bot báo thành công rồi bấm gửi.')
      return
    }
    const token = captchaToken
    setCaptchaToken(null)

    setStatus('loading')
    setMessage('')

    try {
      const res = await fetch('/api/enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, captchaToken: token }),
      })

      const data = await res.json()

      if (data.success) {
        setStatus('success')
        setMessage(data.message)
        setForm(INITIAL_FORM)
        setErrors({})
      } else {
        setStatus('error')
        setMessage(data.message || 'Đã có lỗi xảy ra.')
      }
    } catch {
      setStatus('error')
      setMessage('Không thể kết nối. Vui lòng kiểm tra mạng và thử lại.')
    } finally {
      setCaptchaReset(value => value + 1)
    }
  }

  const inputBase =
    'w-full px-4 py-3 rounded-xl border bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm outline-none transition-all duration-200 focus:ring-2 focus:ring-teal-500/40'
  const inputNormal = `${inputBase} border-slate-300 dark:border-slate-600 focus:border-teal-500`
  const inputError = `${inputBase} border-red-400 dark:border-red-500 focus:border-red-500 focus:ring-red-500/30`

  return (
    /*
      Nền section KHÔNG còn là gradient teal.

      `docs/DESIGN_OVERHAUL_2026-08-09.md` mục 2.3: mỗi trang tối đa MỘT bề mặt
      gradient, dành cho hành động quan trọng nhất — trên trang chủ đó là nút
      "Đăng ký miễn phí" ở khối CTA. Trang cũ có hai (gradient ở đây + gradient
      ở nút), nên bề mặt gradient không còn nói lên điều gì.

      Thay bằng nhịp nền chung của trang, và dời sức nặng thị giác vào chính
      tấm form: dải teal mỏng bên trái (`.bento-rail`) đủ để nói "đây là vùng
      hành động" mà không cần cả một mảng màu.
    */
    <section
      id="enrollment-form"
      className={`scroll-mt-20 py-16 sm:py-20 relative overflow-hidden ${surfaceClass(surface)}`}
    >
      {/* Decorative bg element */}
      <div className="absolute inset-0 opacity-[0.03] dark:opacity-[0.02]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)', backgroundSize: '28px 28px' }} />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <SectionHeading kicker="Đăng ký học" title={title} subtitle={subtitle || undefined} className="mb-10" />

        {/* Form card */}
        {/* Tấm form là một TỜ PHIẾU: giấy ô li, mép thước ở cạnh trên. Dải
            teal bên trái của bản trước nhường chỗ cho mép thước — hai thứ đó
            đều vẽ bằng `::before` nên không đứng chung một phần tử được (xem
            `.ruler-edge` trong `globals.css`), và nút gửi teal ở cuối form đã
            đủ để nói "đây là vùng hành động". */}
        <div className="bento-tile-lead paper-grid ruler-edge overflow-hidden p-6 pt-10 sm:p-10 sm:pt-12">

          {/* Success state */}
          {status === 'success' && (
            <div className="flex flex-col items-center text-center py-6">
              <div className="w-16 h-16 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center mb-4">
                <CheckCircle className="w-9 h-9 text-green-600 dark:text-green-400" />
              </div>
              <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">Đăng ký thành công!</h3>
              <p className="text-slate-600 dark:text-slate-400 max-w-md mb-6">{message}</p>
              <button
                onClick={() => setStatus('idle')}
                className="px-6 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors text-sm font-medium"
              >
                Đăng ký thêm
              </button>
            </div>
          )}

          {/* Form */}
          {status !== 'success' && (
            <form onSubmit={handleSubmit} onFocus={() => setEngaged(true)} noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {/* Tên học viên */}
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Tên học viên <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <input
                      type="text"
                      value={form.full_name}
                      onChange={e => handleChange('full_name', e.target.value)}
                      placeholder="Nguyễn Văn An"
                      className={`${errors.full_name ? inputError : inputNormal} pl-10`}
                      disabled={status === 'loading'}
                    />
                  </div>
                  {errors.full_name && (
                    <p className="mt-1.5 text-xs text-red-500 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {errors.full_name}
                    </p>
                  )}
                </div>

                {/* Email */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Email <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <input
                      type="email"
                      value={form.email}
                      onChange={e => handleChange('email', e.target.value)}
                      placeholder="email@example.com"
                      className={`${errors.email ? inputError : inputNormal} pl-10`}
                      disabled={status === 'loading'}
                    />
                  </div>
                  {errors.email && (
                    <p className="mt-1.5 text-xs text-red-500 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {errors.email}
                    </p>
                  )}
                </div>

                {/* Số điện thoại */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Số điện thoại <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <input
                      type="tel"
                      value={form.phone}
                      onChange={e => handleChange('phone', e.target.value)}
                      placeholder="0901234567"
                      className={`${errors.phone ? inputError : inputNormal} pl-10`}
                      disabled={status === 'loading'}
                    />
                  </div>
                  {errors.phone && (
                    <p className="mt-1.5 text-xs text-red-500 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {errors.phone}
                    </p>
                  )}
                </div>

                {/* Lớp học */}
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Lớp học <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <GraduationCap className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none z-10" />
                    <select
                      value={form.class}
                      onChange={e => handleChange('class', e.target.value)}
                      className={`${errors.class ? inputError : inputNormal} pl-10 appearance-none cursor-pointer`}
                      disabled={status === 'loading'}
                    >
                      <option value="">-- Chọn lớp học --</option>
                      {CLASSES.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  {errors.class && (
                    <p className="mt-1.5 text-xs text-red-500 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {errors.class}
                    </p>
                  )}
                </div>

                {/* Phụ huynh - Optional */}
                <div className="sm:col-span-2 pt-3 border-t border-slate-200 dark:border-slate-700">
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-3 italic">Thông tin phụ huynh (không bắt buộc)</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Họ tên phụ huynh
                  </label>
                  <div className="relative">
                    <Users className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <input
                      type="text"
                      value={form.parent_name}
                      onChange={e => handleChange('parent_name', e.target.value)}
                      placeholder="Họ tên phụ huynh"
                      className={`${inputNormal} pl-10`}
                      disabled={status === 'loading'}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    SĐT phụ huynh
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <input
                      type="tel"
                      value={form.parent_phone}
                      onChange={e => handleChange('parent_phone', e.target.value)}
                      placeholder="Số điện thoại phụ huynh"
                      className={`${inputNormal} pl-10`}
                      disabled={status === 'loading'}
                    />
                  </div>
                </div>

                {/* Ghi chú */}
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Ghi chú / Câu hỏi
                  </label>
                  <div className="relative">
                    <MessageSquare className="absolute left-3.5 top-3 w-4 h-4 text-slate-400 pointer-events-none" />
                    <textarea
                      value={form.user_notes}
                      onChange={e => handleChange('user_notes', e.target.value)}
                      placeholder="Bạn có câu hỏi gì cho chúng tôi không?"
                      rows={3}
                      className={`${inputNormal} pl-10 resize-none`}
                      disabled={status === 'loading'}
                    />
                  </div>
                </div>
              </div>

              {/* Error message */}
              {status === 'error' && (
                <div className="mt-5 p-4 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-red-700 dark:text-red-300">{message}</p>
                </div>
              )}

              {/* Ô chống bot Cloudflare; chỉ hiện khi đã đặt site key. */}
              {CAPTCHA_REQUIRED && (
                <div className="mt-5">
                  {engaged && <TurnstileWidget action="enrollment" onToken={setCaptchaToken} resetSignal={captchaReset} />}
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={status === 'loading' || (CAPTCHA_REQUIRED && !captchaToken)}
                className="mt-6 w-full sm:w-auto px-8 py-3.5 rounded-xl bg-teal-600 hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400 text-white font-semibold text-base shadow-lg shadow-teal-600/20 transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:scale-100 flex items-center justify-center gap-2"
              >
                {status === 'loading' ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Đang gửi...
                  </>
                ) : (
                  <>
                    Gửi đơn đăng ký
                    <ArrowRight className="w-5 h-5" />
                  </>
                )}
              </button>

              {/* `dark:text-slate-400`: slate-500 trên nền thẻ tối chỉ đạt
                  3,07:1, dưới chuẩn 4,5 cho chữ nhỏ (đo 2026-08-09). */}
              <p className="mt-4 text-xs text-slate-400 dark:text-slate-400">
                Thông tin của bạn được bảo mật và chỉ dùng cho mục đích liên lạc.
              </p>
            </form>
          )}
        </div>
      </div>
    </section>
  )
}
