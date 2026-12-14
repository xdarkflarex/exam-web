'use client'

/**
 * LINK LÀM BÀI CHO KHÁCH — bảng của giáo viên trên trang xuất bản đề (20261213).
 *
 * Khác "Link phát đề" (`ExamShareLink`): link phát đề dùng chung cho mọi học
 * sinh có tài khoản; link khách là MỘT link cho MỘT người, không cần tài khoản.
 * Dùng để kiểm tra đầu vào học sinh mới. Làm được cả đề Riêng: chỉ giáo viên tạo
 * link, nên giáo viên tự quyết gửi cho ai.
 *
 * Nộp xong, link thành trang xem kết quả: ai có link cũng xem được — gửi link cho
 * ai là cho người đó xem bài.
 *
 * Bảng hiện cả bài khách tự vào đề này (đề Công khai), nhãn "Tự vào".
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Ban, Check, Copy, ExternalLink, Link2, Loader2, Plus, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  ADMIN_LINK_STATUS_LABEL,
  adminLinkStatus,
  guestLinkPath,
  type AdminLinkStatus,
} from '@/lib/guest/link-state'

interface GuestExamLinksProps {
  examId: string
  isPublished: boolean
}

interface LinkRow {
  id: string
  token: string
  kind: 'teacher' | 'self'
  student_label: string | null
  guest_name: string | null
  expires_at: string | null
  revoked_at: string | null
  created_at: string
  attempt_id: string | null
  exam_attempts: {
    status: string
    score: number | null
    submit_time: string | null
  } | null
}

/** Đủ cho một đề; nhiều hơn thì cần trang riêng (chưa làm trong MVP). */
const MAX_ROWS = 100

const STATUS_TONE: Record<AdminLinkStatus, string> = {
  revoked: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  expired: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  unused: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-200',
  in_progress: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200',
  submitted: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200',
  closed: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
}

function formatDate(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
}

function linkUrl(token: string): string {
  return `${window.location.origin}${guestLinkPath(token)}`
}

export default function GuestExamLinks({ examId, isPublished }: GuestExamLinksProps) {
  const supabase = useMemo(() => createClient(), [])
  const [rows, setRows] = useState<LinkRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [label, setLabel] = useState('')
  const [validDays, setValidDays] = useState(7)
  const [creating, setCreating] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('guest_exam_links')
      .select(
        'id, token, kind, student_label, guest_name, expires_at, revoked_at, created_at, attempt_id, ' +
          'exam_attempts(status, score, submit_time)'
      )
      .eq('exam_id', examId)
      .order('created_at', { ascending: false })
      .range(0, MAX_ROWS - 1)

    if (error) {
      console.error('[GuestExamLinks] tải danh sách hỏng:', error.message)
      setLoadError('Không tải được danh sách link. Database có thể chưa chạy migration 20261213.')
      setRows([])
    } else {
      setLoadError(null)
      setRows((data ?? []) as unknown as LinkRow[])
    }
    setLoading(false)
  }, [examId, supabase])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void load()
    }, 0)
    return () => window.clearTimeout(timeoutId)
  }, [load])

  const copy = async (row: LinkRow) => {
    try {
      await navigator.clipboard.writeText(linkUrl(row.token))
      setCopiedId(row.id)
      window.setTimeout(() => setCopiedId((current) => (current === row.id ? null : current)), 2000)
    } catch {
      setActionError('Trình duyệt không cho sao chép tự động. Mở link rồi sao chép từ thanh địa chỉ.')
    }
  }

  const handleCreate = async () => {
    setCreating(true)
    setActionError(null)
    const { data, error } = await supabase.rpc('create_guest_exam_link', {
      p_exam_id: examId,
      p_student_label: label.trim() || null,
      p_valid_days: validDays,
    })
    setCreating(false)

    if (error) {
      console.error('[GuestExamLinks] tạo link hỏng:', error.message)
      setActionError(
        error.message.includes('EXAM_NOT_PUBLISHED')
          ? 'Đề chưa xuất bản: xuất bản đề trước rồi tạo link.'
          : error.message.includes('UNSUPPORTED_EXAM_MODE')
            ? 'Chỉ tạo link khách cho đề thi thử.'
            : 'Không tạo được link. Thử lại sau.'
      )
      return
    }

    const token =
      data && typeof data === 'object' && !Array.isArray(data)
        ? (data as Record<string, unknown>).token
        : null
    setLabel('')
    await load()
    if (typeof token === 'string') {
      try {
        await navigator.clipboard.writeText(linkUrl(token))
      } catch {
        // Không sao chép được thì vẫn có nút sao chép ở dòng mới.
      }
    }
  }

  const handleRevoke = async (row: LinkRow) => {
    if (!window.confirm('Thu hồi link này? Người đang giữ link sẽ không làm tiếp, không nộp và không xem kết quả được nữa.')) {
      return
    }
    setBusyId(row.id)
    setActionError(null)
    const { error } = await supabase.rpc('revoke_guest_exam_link', { p_link_id: row.id })
    setBusyId(null)
    if (error) {
      console.error('[GuestExamLinks] thu hồi hỏng:', error.message)
      setActionError('Không thu hồi được link. Thử lại sau.')
      return
    }
    await load()
  }

  return (
    <div>
      <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-800 dark:text-slate-100">
        <Link2 className="h-5 w-5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
        Link làm bài cho khách
      </h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        Mỗi link cho một học sinh, không cần tài khoản: em mở link, nhập họ tên rồi làm. Dùng để kiểm
        tra đầu vào. Làm được cả đề Riêng. Nộp xong, ai có link cũng xem được kết quả.
      </p>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 text-sm text-slate-700 dark:text-slate-200">
          Tên học sinh (không bắt buộc)
          <input
            type="text"
            value={label}
            maxLength={120}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Điền sẵn vào ô họ tên của em"
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900"
          />
        </label>
        <label className="text-sm text-slate-700 dark:text-slate-200">
          Hạn dùng (ngày)
          <input
            type="number"
            min={1}
            max={60}
            value={validDays}
            onChange={(event) => setValidDays(Math.min(60, Math.max(1, Number(event.target.value) || 7)))}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 sm:w-28 dark:border-slate-700 dark:bg-slate-900"
          />
        </label>
        <button
          type="button"
          onClick={() => void handleCreate()}
          disabled={creating || !isPublished}
          className="flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 font-medium text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {creating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
          Tạo link
        </button>
      </div>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {isPublished
          ? 'Hạn dùng tính tới lúc em bấm bắt đầu; bắt đầu rồi thì làm theo thời gian của đề. Link mới tự được sao chép.'
          : 'Đề chưa xuất bản: xuất bản trước rồi mới tạo link.'}
      </p>

      {actionError && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">
          {actionError}
        </p>
      )}

      <div className="mt-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
          Link đã tạo {rows.length > 0 && <span className="font-normal text-slate-500">({rows.length})</span>}
        </h3>
        <button
          type="button"
          onClick={() => void load()}
          className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Tải lại
        </button>
      </div>

      {loading ? (
        <p className="mt-2 text-sm text-slate-500">Đang tải...</p>
      ) : loadError ? (
        <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">{loadError}</p>
      ) : rows.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Chưa có link nào.</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
          {rows.map((row) => {
            const status = adminLinkStatus({
              revoked_at: row.revoked_at,
              expires_at: row.expires_at,
              attempt_id: row.attempt_id,
              attempt_status: row.exam_attempts?.status ?? null,
            })
            const name = row.guest_name ?? row.student_label ?? 'Chưa nhập tên'
            const score = row.exam_attempts?.score
            return (
              <li key={row.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-100">{name}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[status]}`}>
                      {ADMIN_LINK_STATUS_LABEL[status]}
                    </span>
                    {row.kind === 'self' && (
                      <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800 dark:bg-violet-900/30 dark:text-violet-200">
                        Tự vào
                      </span>
                    )}
                    {status === 'submitted' && typeof score === 'number' && (
                      <span className="text-sm tabular-nums text-slate-600 dark:text-slate-300">{score.toFixed(1)} điểm</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Tạo {formatDate(row.created_at)}
                    {status === 'unused' && row.expires_at && <> · hết hạn {formatDate(row.expires_at)}</>}
                    {status === 'submitted' && row.exam_attempts?.submit_time && (
                      <> · nộp {formatDate(row.exam_attempts.submit_time)}</>
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-sm">
                  {status !== 'revoked' && (
                    <button
                      type="button"
                      onClick={() => void copy(row)}
                      className="flex items-center gap-1 text-teal-700 hover:underline dark:text-teal-300"
                    >
                      {copiedId === row.id ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                      {copiedId === row.id ? 'Đã sao chép' : 'Sao chép'}
                    </button>
                  )}
                  {status === 'submitted' && (
                    <a
                      href={guestLinkPath(row.token)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-slate-600 hover:underline dark:text-slate-300"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      Kết quả
                    </a>
                  )}
                  {status !== 'revoked' && (
                    <button
                      type="button"
                      onClick={() => void handleRevoke(row)}
                      disabled={busyId === row.id}
                      className="flex items-center gap-1 text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
                    >
                      <Ban className="h-4 w-4" aria-hidden="true" />
                      Thu hồi
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
