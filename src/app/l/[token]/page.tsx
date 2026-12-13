'use client'

/**
 * LINK LÀM BÀI CHO KHÁCH — `/l/<token>` (20261213_guest_exam_links).
 *
 * Một link đi hết vòng đời của một bài làm:
 *   unused       → form họ tên; bấm bắt đầu là nhận link (`claim_guest_link`).
 *   in_progress  → đúng máy đã nhận: làm bài (ExamRunner). Máy khác: báo đang làm.
 *   submitted    → chế độ xem kết quả, ai có link cũng xem được.
 *   expired / revoked / view_expired / closed / not_found → thông báo.
 *
 * Rạch ròi khách và tài khoản: đang đăng nhập tài khoản thật thì không nhận link
 * được (RPC cũng chặn: GUEST_SESSION_REQUIRED) — trang mời đăng xuất. Xem kết
 * quả thì ai cũng xem được, kể cả đang đăng nhập.
 *
 * Middleware để `/l/*` công khai; mọi quyền nằm ở RPC.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { LogOut } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import ExamRunner from '@/components/ExamRunner'
import AttemptResultView, { type ResultViewer } from '@/components/result/AttemptResultView'
import GuestStartForm from '@/components/guest/GuestStartForm'
import { GuestLoading, GuestNotice, examMetaLine } from '@/components/guest/GuestNotice'
import { getExamQuestionsForStudent, getGuestLinkResultBundle } from '@/lib/exam/questions'
import {
  describeClosedGuestLink,
  describeGuestLinkError,
  isGuestLinkToken,
  parseGuestLinkState,
  type GuestLinkState,
} from '@/lib/guest/link-state'
import type { ExamData } from '@/types'

type SessionKind = 'none' | 'guest' | 'account'

type View =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'link'; link: GuestLinkState; session: SessionKind }
  | {
      kind: 'exam'
      attemptId: string
      studentId: string
      startTime: string
      examData: ExamData
    }

function formatDateTime(value: string | null): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
}

export default function GuestLinkPage() {
  const params = useParams()
  const token = typeof params.token === 'string' ? params.token : ''
  const supabase = useMemo(() => createClient(), [])
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [signingOut, setSigningOut] = useState(false)

  const loadState = useCallback(async () => {
    if (!isGuestLinkToken(token)) {
      setView({ kind: 'error', message: describeGuestLinkError('LINK_NOT_FOUND') })
      return
    }

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      const session: SessionKind = !user ? 'none' : user.is_anonymous === true ? 'guest' : 'account'

      const { data, error } = await supabase.rpc('get_guest_link_state', { p_token: token })
      if (error) {
        setView({ kind: 'error', message: describeGuestLinkError(error) })
        return
      }
      const link = parseGuestLinkState(data)
      if (!link) {
        setView({ kind: 'error', message: 'Không đọc được trạng thái link. Tải lại trang.' })
        return
      }

      if (link.state === 'in_progress' && link.isOwner && link.attemptId) {
        const attemptId = link.attemptId
        const { data: attempt, error: attemptError } = await supabase
          .from('exam_attempts')
          .select('id, student_id, start_time')
          .eq('id', attemptId)
          .single()
        if (attemptError || !attempt) {
          setView({ kind: 'error', message: 'Không mở được bài đang làm. Tải lại trang.' })
          return
        }

        const { examData, error: questionsError } = await getExamQuestionsForStudent(attemptId)
        if (questionsError || !examData) {
          setView({ kind: 'error', message: questionsError || 'Không tải được đề.' })
          return
        }

        setView({
          kind: 'exam',
          attemptId,
          studentId: String(attempt.student_id),
          startTime: String(attempt.start_time),
          examData,
        })
        return
      }

      setView({ kind: 'link', link, session })
    } catch {
      setView({ kind: 'error', message: 'Lỗi kết nối. Kiểm tra mạng rồi tải lại trang.' })
    }
  }, [supabase, token])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadState()
    }, 0)
    return () => window.clearTimeout(timeoutId)
  }, [loadState])

  const loadResult = useCallback(() => getGuestLinkResultBundle(token), [token])

  const handleClaim = useCallback(
    async (name: string): Promise<string | null> => {
      const { error } = await supabase.rpc('claim_guest_link', { p_token: token, p_name: name })
      if (error) return describeGuestLinkError(error)
      setView({ kind: 'loading' })
      await loadState()
      return null
    },
    [loadState, supabase, token]
  )

  const handleSignOut = async () => {
    setSigningOut(true)
    await supabase.auth.signOut()
    setSigningOut(false)
    setView({ kind: 'loading' })
    await loadState()
  }

  if (view.kind === 'loading') return <GuestLoading />

  if (view.kind === 'error') {
    return <GuestNotice title="Không mở được link" tone="warn">{view.message}</GuestNotice>
  }

  if (view.kind === 'exam') {
    return (
      <ExamRunner
        attemptId={view.attemptId}
        examData={view.examData}
        studentId={view.studentId}
        startTime={view.startTime}
        onSubmitted={() => {
          setView({ kind: 'loading' })
          void loadState()
        }}
      />
    )
  }

  const { link, session } = view

  const closed = describeClosedGuestLink(link.state)
  if (closed) {
    return <GuestNotice title={link.exam?.title ?? 'Link làm bài'} tone="warn">{closed}</GuestNotice>
  }

  if (link.state === 'submitted') {
    const viewer: ResultViewer = { kind: 'link', studentName: link.guestName }
    // Khoá tải là token: trang xem bằng link không biết (và không cần) mã bài làm.
    return <AttemptResultView attemptId={token} loadBundle={loadResult} viewer={viewer} />
  }

  if (link.state === 'in_progress') {
    return (
      <GuestNotice title="Bài đang được làm" tone="warn">
        Link này đang được làm trên một thiết bị khác. Hãy mở lại link trên đúng thiết bị đã bắt đầu.
        Sau khi nộp, ai có link cũng xem được kết quả tại đây.
      </GuestNotice>
    )
  }

  // unused
  if (session === 'account') {
    return (
      <GuestNotice
        title="Link này dành cho khách"
        action={
          <button
            type="button"
            onClick={() => void handleSignOut()}
            disabled={signingOut}
            className="flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-3 font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Đăng xuất để làm với tư cách khách
          </button>
        }
      >
        Bạn đang đăng nhập bằng tài khoản. Bài làm qua link luôn tính là của khách, không vào tài
        khoản. Muốn làm đề này bằng tài khoản thì nhờ giáo viên gửi link phát đề thường.
      </GuestNotice>
    )
  }

  const expires = formatDateTime(link.expiresAt)
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <GuestStartForm
        examTitle={link.exam?.title ?? 'Đề thi'}
        examMeta={examMetaLine(link.exam?.duration, link.exam?.questionCount)}
        initialName={link.studentLabel}
        note={
          <>
            Giáo viên gửi link này cho riêng bạn. Làm xong, mở lại link là xem được kết quả.
            {expires && <> Link dùng được tới {expires}.</>}
          </>
        }
        onStart={handleClaim}
      />
    </div>
  )
}
