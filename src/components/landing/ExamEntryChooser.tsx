'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { LogIn, UserRound, X } from 'lucide-react'
import { examIdFromEntryHref } from '@/lib/landing/exam-entry'
import { guestStartPath } from '@/lib/guest/link-state'

/**
 * Popup "vào đề thế nào?" cho người CHƯA đăng nhập (thầy yêu cầu 2026-12-14).
 *
 * Trước đây bấm một đề là sang thẳng `/login`, lối "làm với tư cách khách" nằm
 * ở cuối trang đăng nhập — học sinh không thấy, ngại đăng ký rồi bỏ đi. Giờ bấm
 * đề là hiện hai lựa chọn ngang hàng, có ghi chú khác nhau ở đâu.
 *
 * Cách gắn: một component cho cả trang (trang chủ, `/de-thi`), chỉ render khi
 * chưa đăng nhập. Nó bắt cú bấm ở pha capture vào mọi link dạng
 * `/login?next=/exam/prepare/<id>` (`examIdFromEntryHref`) — slide, lưới đề, kho
 * đề — nên thẻ đề không phải sửa gì. Tắt JavaScript, hay bấm Ctrl/⌘/chuột giữa
 * để mở tab mới, thì link vẫn chạy như cũ.
 *
 * `/l/new` tự kiểm đề có mở cho khách không và báo nếu không.
 */
export default function ExamEntryChooser() {
  const [examId, setExamId] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const firstActionRef = useRef<HTMLAnchorElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const anchor = (event.target as Element | null)?.closest?.('a[href]')
      if (!(anchor instanceof HTMLAnchorElement)) return
      if (anchor.target && anchor.target !== '_self') return
      if (anchor.closest('[data-exam-entry-chooser]')) return
      const id = examIdFromEntryHref(anchor.getAttribute('href'), window.location.origin)
      if (!id) return
      event.preventDefault()
      event.stopPropagation()
      returnFocusRef.current = anchor
      setExamId(id)
    }
    // Capture: chạy trước handler của <Link> (React gắn ở gốc tài liệu).
    window.addEventListener('click', onClick, true)
    return () => window.removeEventListener('click', onClick, true)
  }, [])

  const close = useCallback(() => {
    setExamId(null)
    returnFocusRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!examId) return
    firstActionRef.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        close()
        return
      }
      // Giữ Tab trong popup.
      if (event.key !== 'Tab' || !dialogRef.current) return
      const focusables = dialogRef.current.querySelectorAll<HTMLElement>('a[href], button')
      if (focusables.length === 0) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
    }
  }, [examId, close])

  if (!examId) return null

  const loginHref = `/login?next=${encodeURIComponent(`/exam/prepare/${examId}`)}`

  return (
    <div
      data-exam-entry-chooser
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/60 p-4 sm:items-center"
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="exam-entry-title"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="exam-entry-title" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Em muốn vào đề thế nào?
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label="Đóng"
            className="-m-1 rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <Link
            ref={firstActionRef}
            href={guestStartPath(examId)}
            className="flex gap-3 rounded-xl border-2 border-teal-500 bg-teal-50 p-4 text-left transition-colors hover:bg-teal-100 dark:border-teal-400 dark:bg-teal-900/30 dark:hover:bg-teal-900/50"
          >
            <UserRound className="mt-0.5 h-5 w-5 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />
            <span>
              <span className="block font-semibold text-slate-900 dark:text-slate-50">Làm ngay, không cần tài khoản</span>
              <span className="mt-1 block text-sm text-slate-600 dark:text-slate-300">
                Chỉ nhập họ tên. Nộp xong thấy điểm và câu nào đúng, sai; đáp án và lời giải cần tài khoản.
              </span>
            </span>
          </Link>

          <Link
            href={loginHref}
            className="flex gap-3 rounded-xl border border-slate-300 p-4 text-left transition-colors hover:border-teal-400 hover:bg-slate-50 dark:border-slate-600 dark:hover:border-teal-500 dark:hover:bg-slate-800"
          >
            <LogIn className="mt-0.5 h-5 w-5 shrink-0 text-slate-600 dark:text-slate-300" aria-hidden="true" />
            <span>
              <span className="block font-semibold text-slate-900 dark:text-slate-50">Đăng nhập hoặc đăng ký</span>
              <span className="mt-1 block text-sm text-slate-600 dark:text-slate-300">
                Bài làm và kết quả được lưu lâu dài trong tài khoản. Đăng ký miễn phí.
              </span>
            </span>
          </Link>
        </div>

        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
          Đã có tài khoản thì nên đăng nhập, để bài làm này được tính vào tài khoản của em.
        </p>
      </div>
    </div>
  )
}
