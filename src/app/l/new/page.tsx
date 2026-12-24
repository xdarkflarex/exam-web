'use client'

/**
 * KHÁCH TỰ VÀO MỘT ĐỀ CÔNG KHAI — `/l/new?exam=<id>` (20261213_guest_exam_links).
 *
 * Nhập họ tên → phiên ẩn danh → `start_self_guest_attempt` tạo bài làm (đi đúng
 * `start_exam_attempt` của học sinh: giới hạn lượt, khung giờ) và một link riêng
 * cho bài đó → chuyển sang `/l/<token>`. Từ đó mọi thứ giống link của giáo viên,
 * chỉ khác kết quả xem được 3 ngày.
 *
 * Chỉ đề thi thử Công khai. RPC tự kiểm; trang này đọc trước để báo sớm.
 */

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import GuestStartForm from '@/components/guest/GuestStartForm'
import { GuestLoading, GuestNotice, examMetaLine } from '@/components/guest/GuestNotice'
import { describeGuestLinkError, guestLinkPath, isGuestLinkToken } from '@/lib/guest/link-state'

interface PublicExam {
  id: string
  title: string
  duration: number | null
  exam_mode: string
}

type View =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'account'; exam: PublicExam }
  | { kind: 'form'; exam: PublicExam }

const EXAM_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/

export default function GuestSelfStartPage() {
  return (
    <Suspense fallback={<GuestLoading />}>
      <GuestSelfStartContent />
    </Suspense>
  )
}

function GuestSelfStartContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const rawExamId = searchParams.get('exam') ?? ''
  const examId = EXAM_ID_PATTERN.test(rawExamId) ? rawExamId : null
  const supabase = useMemo(() => createClient(), [])
  const [view, setView] = useState<View>({ kind: 'loading' })

  const load = useCallback(async () => {
    if (!examId) {
      setView({ kind: 'unavailable' })
      return
    }
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      // Chỉ các cột mà khách chưa đăng nhập được đọc (danh mục trang chủ).
      const { data, error } = await supabase
        .from('exams')
        .select('id, title, duration, exam_mode')
        .eq('id', examId)
        .maybeSingle()

      if (error || !data || data.exam_mode !== 'simulation') {
        setView({ kind: 'unavailable' })
        return
      }

      const exam: PublicExam = {
        id: String(data.id),
        title: String(data.title),
        duration: typeof data.duration === 'number' ? data.duration : null,
        exam_mode: String(data.exam_mode),
      }
      setView(user && user.is_anonymous !== true ? { kind: 'account', exam } : { kind: 'form', exam })
    } catch {
      setView({ kind: 'unavailable' })
    }
  }, [examId, supabase])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void load()
    }, 0)
    return () => window.clearTimeout(timeoutId)
  }, [load])

  const handleStart = useCallback(
    async (name: string): Promise<string | null> => {
      if (!examId) return describeGuestLinkError('EXAM_NOT_AVAILABLE')
      const { data, error } = await supabase.rpc('start_self_guest_attempt', {
        p_exam_id: examId,
        p_name: name,
      })
      if (error) return describeGuestLinkError(error)

      const token =
        data && typeof data === 'object' && !Array.isArray(data)
          ? (data as Record<string, unknown>).token
          : null
      if (!isGuestLinkToken(token)) return 'Không mở được bài. Tải lại trang rồi thử lại.'

      router.replace(guestLinkPath(token))
      return null
    },
    [examId, router, supabase]
  )

  if (view.kind === 'loading') return <GuestLoading />

  if (view.kind === 'unavailable') {
    return (
      <GuestNotice title="Đề này không mở cho khách" tone="warn">
        Khách chỉ làm được các đề thi thử Công khai ở trang chủ. Đề có thể đã bị gỡ, hoặc chỉ dành
        cho học sinh có tài khoản.
      </GuestNotice>
    )
  }

  if (view.kind === 'account') {
    return (
      <GuestNotice
        title={view.exam.title}
        action={
          <Link
            href={`/exam/prepare/${view.exam.id}`}
            className="rounded-lg bg-teal-600 px-5 py-3 font-medium text-white hover:bg-teal-700"
          >
            Làm bằng tài khoản của bạn
          </Link>
        }
      >
        Bạn đang đăng nhập, nên bài sẽ tính vào tài khoản và xem lại được lâu dài.
      </GuestNotice>
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <GuestStartForm
        examTitle={view.exam.title}
        examMeta={examMetaLine(view.exam.duration, null)}
        note={
          <>
            Không cần tài khoản. Sau khi bắt đầu, trang chuyển sang một link riêng của bài làm:{' '}
            <strong>lưu link đó lại</strong> để xem kết quả trong 3 ngày. Nộp xong thấy ngay điểm và
            câu nào đúng, sai; đáp án và lời giải cần tài khoản miễn phí.
          </>
        }
        onStart={handleStart}
      />
    </div>
  )
}
