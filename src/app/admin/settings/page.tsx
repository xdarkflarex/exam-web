'use client'

import { useState, useEffect } from 'react'
import { Settings, Bell, ShieldCheck, Database, Save, CheckCircle, AlertCircle, Loader2 } from 'lucide-react'
import { AdminHeader } from '@/components/admin'
import { createClient } from '@/lib/supabase/client'

interface SiteSettings {
  siteName: string
  allowRegistration: boolean
  examTimeWarning: number
  autoSubmitOnTimeout: boolean
  showCorrectAnswers: boolean
  emailNotifications: boolean
  requireAdminOTP: boolean
  /**
   * true = admin bị tự động đăng xuất khi idle 15 phút hoặc quá 6 giờ.
   *
   * Mặc định BẬT. Cấu hình cũ chưa có trường này sẽ nhận `true` từ
   * `DEFAULT_SETTINGS`, và middleware coi mọi giá trị khác `false` là bật —
   * hai đầu cùng fail-safe.
   */
  adminSessionTimeout: boolean
}

const DEFAULT_SETTINGS: SiteSettings = {
  siteName: 'ExamHub',
  allowRegistration: true,
  examTimeWarning: 5,
  autoSubmitOnTimeout: true,
  showCorrectAnswers: true,
  emailNotifications: true,
  requireAdminOTP: true,
  adminSessionTimeout: true
}

export default function AdminSettingsPage() {
  const supabase = createClient()
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SETTINGS)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'success' | 'error'>('idle')
  const [otpCheck, setOtpCheck] = useState<{ state: 'idle' | 'sending' | 'sent' | 'failed'; text: string }>({
    state: 'idle',
    text: '',
  })

  useEffect(() => {
    fetchSettings()
  }, [])

  const fetchSettings = async () => {
    try {
      const { data } = await supabase
        .from('site_settings')
        .select('key, value')
        .eq('key', 'admin.settings')
        .single()

      if (data?.value) {
        setSettings({ ...DEFAULT_SETTINGS, ...data.value })
      }
    } catch (err) {
      console.log('No existing settings, using defaults')
    }
    setLoading(false)
  }

  /**
   * Bật OTP thì gửi thử một mã ngay. Gửi không được mà vẫn bật là lần đăng nhập
   * sau không nhận được mã, tức tự khoá cửa mình.
   */
  const toggleAdminOtp = async () => {
    if (settings.requireAdminOTP) {
      setSettings({ ...settings, requireAdminOTP: false })
      setOtpCheck({ state: 'idle', text: '' })
      return
    }
    setOtpCheck({ state: 'sending', text: 'Đang gửi thử một mã tới email của bạn...' })
    try {
      const response = await fetch('/api/admin/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
      const reply: { to?: string; error?: string } = await response.json()
      if (!response.ok) throw new Error(reply.error)
      setSettings((current) => ({ ...current, requireAdminOTP: true }))
      setOtpCheck({
        state: 'sent',
        text: `Đã gửi thử một mã tới ${reply.to}. Mở hộp thư thấy mã rồi hãy bấm Lưu; không thấy thì tắt lại công tắc này.`,
      })
    } catch (error) {
      setOtpCheck({
        state: 'failed',
        text: `Chưa bật được. ${(error instanceof Error && error.message) || 'Không kết nối được máy chủ.'}`,
      })
    }
  }

  const handleSave = async () => {
    setSaving(true)
    setSaveStatus('idle')
    
    try {
      const { error } = await supabase
        .from('site_settings')
        .upsert({
          key: 'admin.settings',
          value: settings,
          updated_at: new Date().toISOString()
        }, { onConflict: 'key' })

      if (error) throw error
      
      setSaveStatus('success')
      setTimeout(() => setSaveStatus('idle'), 3000)
    } catch (err) {
      console.error('Save error:', err)
      setSaveStatus('error')
      setTimeout(() => setSaveStatus('idle'), 3000)
    }
    setSaving(false)
  }

  if (loading) {
    return (
      <div className="min-h-screen">
        <AdminHeader title="Cài đặt" subtitle="Quản lý cấu hình hệ thống" />
        <div className="flex items-center justify-center py-20">
          <div className="w-8 h-8 border-2 border-teal-600 border-t-transparent rounded-full animate-spin"></div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen">
      <AdminHeader title="Cài đặt" subtitle="Quản lý cấu hình hệ thống" />
      
      <div className="max-w-4xl p-4 sm:p-6 lg:p-8">
        {/* General Settings */}
        <div className="bg-slate-50 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 mb-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 bg-teal-50 rounded-xl flex items-center justify-center">
              <Settings className="w-5 h-5 text-teal-600" />
            </div>
            <div>
              <h2 className="font-semibold text-slate-800">Cài đặt chung</h2>
              <p className="text-sm text-slate-500">Cấu hình cơ bản của hệ thống</p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Tên hệ thống
              </label>
              <input
                type="text"
                value={settings.siteName}
                onChange={(e) => setSettings({ ...settings, siteName: e.target.value })}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
              />
            </div>

            <div className="flex items-center justify-between py-3 border-t border-slate-100">
              <div>
                <p className="font-medium text-slate-800">Cho phép đăng ký mới</p>
                <p className="text-sm text-slate-500">Học sinh có thể tự đăng ký tài khoản</p>
              </div>
              <button
                onClick={() => setSettings({ ...settings, allowRegistration: !settings.allowRegistration })}
                className={`relative w-12 h-6 rounded-full transition-colors ${
                  settings.allowRegistration ? 'bg-teal-500' : 'bg-slate-300'
                }`}
              >
                <span className={`absolute top-1 w-4 h-4 bg-slate-100 rounded-full transition-transform ${
                  settings.allowRegistration ? 'left-7' : 'left-1'
                }`} />
              </button>
            </div>
          </div>
        </div>

        {/* Exam Settings */}
        <div className="bg-slate-50 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 mb-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center">
              <Database className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <h2 className="font-semibold text-slate-800">Cài đặt bài thi</h2>
              <p className="text-sm text-slate-500">Cấu hình liên quan đến bài thi</p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Cảnh báo thời gian (phút)
              </label>
              <input
                type="number"
                value={settings.examTimeWarning}
                onChange={(e) => setSettings({ ...settings, examTimeWarning: parseInt(e.target.value) })}
                className="w-32 px-4 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
              />
              <p className="text-sm text-slate-500 mt-1">Hiển thị cảnh báo khi còn bao nhiêu phút</p>
            </div>

            <div className="flex items-center justify-between py-3 border-t border-slate-100">
              <div>
                <p className="font-medium text-slate-800">Tự động nộp bài khi hết giờ</p>
                <p className="text-sm text-slate-500">Hệ thống tự động nộp bài khi hết thời gian</p>
              </div>
              <button
                onClick={() => setSettings({ ...settings, autoSubmitOnTimeout: !settings.autoSubmitOnTimeout })}
                className={`relative w-12 h-6 rounded-full transition-colors ${
                  settings.autoSubmitOnTimeout ? 'bg-teal-500' : 'bg-slate-300'
                }`}
              >
                <span className={`absolute top-1 w-4 h-4 bg-slate-100 rounded-full transition-transform ${
                  settings.autoSubmitOnTimeout ? 'left-7' : 'left-1'
                }`} />
              </button>
            </div>

            <div className="flex items-center justify-between py-3 border-t border-slate-100">
              <div>
                <p className="font-medium text-slate-800">Hiển thị đáp án đúng</p>
                <p className="text-sm text-slate-500">Cho phép học sinh xem đáp án sau khi nộp bài</p>
              </div>
              <button
                onClick={() => setSettings({ ...settings, showCorrectAnswers: !settings.showCorrectAnswers })}
                className={`relative w-12 h-6 rounded-full transition-colors ${
                  settings.showCorrectAnswers ? 'bg-teal-500' : 'bg-slate-300'
                }`}
              >
                <span className={`absolute top-1 w-4 h-4 bg-slate-100 rounded-full transition-transform ${
                  settings.showCorrectAnswers ? 'left-7' : 'left-1'
                }`} />
              </button>
            </div>
          </div>
        </div>

        {/* Notification Settings */}
        <div className="bg-slate-50 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 mb-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 bg-amber-50 rounded-xl flex items-center justify-center">
              <Bell className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <h2 className="font-semibold text-slate-800">Thông báo</h2>
              <p className="text-sm text-slate-500">Cấu hình thông báo hệ thống</p>
            </div>
          </div>

          <div className="flex items-center justify-between py-3">
            <div>
              <p className="font-medium text-slate-800">Email thông báo</p>
              <p className="text-sm text-slate-500">Nhận email khi có góp ý mới từ học sinh</p>
            </div>
            <button
              onClick={() => setSettings({ ...settings, emailNotifications: !settings.emailNotifications })}
              className={`relative w-12 h-6 rounded-full transition-colors ${
                settings.emailNotifications ? 'bg-teal-500' : 'bg-slate-300'
              }`}
            >
              <span className={`absolute top-1 w-4 h-4 bg-slate-100 rounded-full transition-transform ${
                settings.emailNotifications ? 'left-7' : 'left-1'
              }`} />
            </button>
          </div>
        </div>

        {/* Security Settings */}
        <div className="bg-slate-50 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 mb-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 bg-red-50 dark:bg-red-900/20 rounded-xl flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-red-600 dark:text-red-400" />
            </div>
            <div>
              <h2 className="font-semibold text-slate-800 dark:text-slate-100">Bảo mật</h2>
              <p className="text-sm text-slate-500">Cấu hình xác thực và bảo mật admin</p>
            </div>
          </div>

          <div className="flex items-center justify-between py-3">
            <div>
              <p className="font-medium text-slate-800 dark:text-slate-100">Xác thực OTP qua email</p>
              <p className="text-sm text-slate-500">Yêu cầu mã OTP gửi qua email mỗi lần đăng nhập admin (khuyến nghị bật)</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.requireAdminOTP}
              aria-label="Xác thực OTP qua email"
              disabled={otpCheck.state === 'sending'}
              onClick={() => void toggleAdminOtp()}
              className={`relative w-12 h-6 rounded-full transition-colors flex-shrink-0 disabled:opacity-60 ${
                settings.requireAdminOTP ? 'bg-teal-500' : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-transform ${
                settings.requireAdminOTP ? 'left-7' : 'left-1'
              }`} />
            </button>
          </div>

          {otpCheck.text && (
            <p
              role={otpCheck.state === 'failed' ? 'alert' : 'status'}
              className={`mt-1 flex items-start gap-2 rounded-xl border p-3 text-sm ${
                otpCheck.state === 'failed'
                  ? 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100'
                  : 'border-teal-200 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-100'
              }`}
            >
              {otpCheck.state === 'sending' ? (
                <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              ) : otpCheck.state === 'failed' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              {otpCheck.text}
            </p>
          )}

          {!settings.requireAdminOTP && (
            <div className="mt-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
              <p className="text-sm text-amber-700 dark:text-amber-300">
                ⚠️ <strong>Cảnh báo:</strong> Tắt OTP làm giảm bảo mật cho tài khoản admin. Chỉ tắt khi cần thiết.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between py-3 border-t border-slate-200 dark:border-slate-700 mt-3 pt-4">
            <div>
              <p className="font-medium text-slate-800 dark:text-slate-100">Tự động đăng xuất admin</p>
              <p className="text-sm text-slate-500">
                Thoát phiên sau 15 phút không thao tác, và sau tối đa 6 giờ đăng nhập. Tắt nếu hay bị
                đá ra giữa lúc soạn đề. Không ảnh hưởng tới học sinh.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.adminSessionTimeout}
              aria-label="Tự động đăng xuất admin"
              onClick={() => setSettings({ ...settings, adminSessionTimeout: !settings.adminSessionTimeout })}
              className={`relative w-12 h-6 rounded-full transition-colors flex-shrink-0 ${
                settings.adminSessionTimeout ? 'bg-teal-500' : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-transform ${
                settings.adminSessionTimeout ? 'left-7' : 'left-1'
              }`} />
            </button>
          </div>

          {!settings.adminSessionTimeout && (
            <div className="mt-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
              <p className="text-sm text-amber-700 dark:text-amber-300">
                ⚠️ <strong>Cảnh báo:</strong> Phiên admin sẽ mở cho tới khi bấm Đăng xuất. Máy để quên
                ở chỗ đông người thì người khác mở lại trình duyệt là vào thẳng khu quản trị. Chỉ tắt
                trên máy riêng.
              </p>
            </div>
          )}

          <p className="mt-3 text-xs text-slate-500">
            Đổi công tắc nào ở đây cũng cần <strong>Lưu</strong> rồi <strong>tải lại trang</strong> thì
            mới có hiệu lực — cấu hình được đọc một lần lúc mở trang.
          </p>
        </div>

        {/* Save Button */}
        <div className="flex items-center justify-end gap-4">
          {saveStatus === 'success' && (
            <span className="flex items-center gap-2 text-green-600 dark:text-green-400 text-sm">
              <CheckCircle className="w-4 h-4" />
              Đã lưu thành công
            </span>
          )}
          {saveStatus === 'error' && (
            <span className="flex items-center gap-2 text-red-600 dark:text-red-400 text-sm">
              <AlertCircle className="w-4 h-4" />
              Lỗi khi lưu
            </span>
          )}
          <button 
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-6 py-2.5 bg-teal-600 text-white rounded-xl font-medium hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Đang lưu...
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                Lưu cài đặt
              </>
            )}
          </button>
        </div>

        {/* Note */}
        <div className="mt-6 p-4 bg-teal-50 dark:bg-teal-900/20 rounded-xl border border-teal-200 dark:border-teal-800">
          <p className="text-sm text-teal-700 dark:text-teal-300">
            <strong>Lưu ý:</strong> Các cài đặt được lưu trong bảng <code className="bg-teal-100 dark:bg-teal-800 px-1 rounded">site_settings</code> và sẽ được áp dụng cho toàn hệ thống.
          </p>
        </div>
      </div>
    </div>
  )
}
