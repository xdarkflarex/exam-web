'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, CheckCircle2, Loader2, LogIn, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { ACCOUNT_DELETE_CONFIRM } from '@/lib/account/deletion'

/**
 * Nút xoá tài khoản trên web — phần chạy ở trình duyệt của `/xoa-tai-khoan`.
 *
 * Gửi `Authorization: Bearer <access_token>` của phiên đang mở, cùng một đường
 * với app điện thoại. Không gửi cookie làm xác thực: route không đọc cookie, nên
 * một trang lạ dụ người dùng bấm cũng không xoá được gì.
 *
 * Phải gõ đúng chữ XOÁ mới bấm được. So sánh sau khi chuẩn hoá Unicode và bỏ
 * dấu: bàn phím tiếng Việt trên điện thoại sinh ra chữ "Á" theo hai cách mã hoá
 * khác nhau, và gõ "XOA" không dấu cũng là ý muốn rõ ràng.
 */

const CONFIRM_WORD = 'XOA'

function normalizeConfirm(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/gi, 'd')
    .trim()
    .toUpperCase()
}

type Phase =
  | { kind: 'checking' }
  | { kind: 'signed-out' }
  | { kind: 'ready'; email: string | null }
  | { kind: 'deleting'; email: string | null }
  | { kind: 'done' }

export default function DeleteAccountPanel() {
  const supabase = useMemo(() => createClient(), [])
  const [phase, setPhase] = useState<Phase>({ kind: 'checking' })
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      const session = data.session
      setPhase(session ? { kind: 'ready', email: session.user.email ?? null } : { kind: 'signed-out' })
    })
    return () => {
      active = false
    }
  }, [supabase])

  const confirmed = normalizeConfirm(typed) === CONFIRM_WORD

  const handleDelete = async () => {
    if (phase.kind !== 'ready' || !confirmed) return
    setError(null)
    setPhase({ kind: 'deleting', email: phase.email })

    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) {
      setPhase({ kind: 'signed-out' })
      return
    }

    try {
      const response = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ confirm: ACCOUNT_DELETE_CONFIRM }),
      })
      const payload = (await response.json().catch(() => ({}))) as { success?: boolean; error?: string }

      if (!response.ok || payload.success !== true) {
        setError(payload.error || 'Chưa xoá được tài khoản. Vui lòng thử lại.')
        setPhase({ kind: 'ready', email: phase.email })
        return
      }

      // Tài khoản đã mất trên server; xoá phiên trên máy này. Lỗi mạng khi báo
      // server thì xoá cục bộ — không được giữ một phiên của tài khoản đã xoá.
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
      setPhase({ kind: 'done' })
    } catch {
      setError('Lỗi kết nối. Tài khoản chưa bị xoá — kiểm tra mạng rồi thử lại.')
      setPhase({ kind: 'ready', email: phase.email })
    }
  }

  if (phase.kind === 'checking') {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400" role="status">
        <Loader2 className="h-4 w-4 animate-spin" /> Đang kiểm tra phiên đăng nhập...
      </div>
    )
  }

  if (phase.kind === 'done') {
    return (
      <div
        className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100"
        role="status"
      >
        <p className="flex items-center gap-2 font-semibold">
          <CheckCircle2 className="h-5 w-5" /> Đã xoá tài khoản.
        </p>
        <p className="mt-2 text-sm">
          Tài khoản và dữ liệu học tập của bạn đã được xoá khỏi hệ thống. Nếu đang đăng nhập
          trên app điện thoại, app sẽ tự đăng xuất ở lần mở sau.
        </p>
        <Link href="/" className="mt-3 inline-block text-sm font-semibold underline">
          Về trang chủ
        </Link>
      </div>
    )
  }

  if (phase.kind === 'signed-out') {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-800">
        <p className="text-slate-700 dark:text-slate-200">
          Đăng nhập bằng đúng tài khoản cần xoá, rồi quay lại trang này.
        </p>
        <Link
          href="/login?next=/xoa-tai-khoan"
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700"
        >
          <LogIn className="h-4 w-4" /> Đăng nhập
        </Link>
      </div>
    )
  }

  const deleting = phase.kind === 'deleting'

  return (
    <div className="rounded-2xl border border-red-200 bg-white p-5 dark:border-red-900 dark:bg-slate-800">
      <p className="text-slate-700 dark:text-slate-200">
        Đang đăng nhập: <strong>{phase.email ?? 'tài khoản không có email'}</strong>
      </p>

      <label htmlFor="confirm-delete" className="mt-4 block text-sm font-medium text-slate-700 dark:text-slate-200">
        Gõ <strong>XOÁ</strong> để xác nhận
      </label>
      <input
        id="confirm-delete"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        autoComplete="off"
        disabled={deleting}
        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-slate-900 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
        placeholder="XOÁ"
      />

      {error ? (
        <p className="mt-3 flex items-start gap-2 text-sm text-red-700 dark:text-red-300" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </p>
      ) : null}

      <button
        type="button"
        onClick={() => void handleDelete()}
        disabled={!confirmed || deleting}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 dark:disabled:bg-slate-700 dark:disabled:text-slate-300"
      >
        {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
        {deleting ? 'Đang xoá...' : 'Xoá vĩnh viễn tài khoản của tôi'}
      </button>
    </div>
  )
}
