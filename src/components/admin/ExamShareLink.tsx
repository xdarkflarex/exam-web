'use client'

/**
 * LINK PHÁT ĐỀ — thứ thầy dán vào Zalo cho học sinh.
 *
 * Link trỏ thẳng `/exam/prepare/<id>`. Học sinh chưa đăng nhập thì middleware
 * đưa sang `/login?next=…`, đăng nhập / đăng ký xong quay về đúng đề (xem
 * `src/lib/auth/next-path.ts`).
 *
 * Phần quan trọng không phải cái nút sao chép mà là các CẢNH BÁO bên dưới: mỗi
 * cái là một lý do có thật khiến link "không vào được" — và `get_exam_preparation`
 * gộp hết chúng vào một mã lỗi, nên học sinh không tự nói được cho thầy biết là
 * lý do nào. Thầy phải thấy chúng ngay ở chỗ lấy link, trước khi gửi:
 *   - đề chưa xuất bản;
 *   - gói Cơ bản đang tắt Thi thử (tài khoản tự đăng ký mặc định là gói này).
 *     KHÔNG khuyên bật Thi thử cho cả gói hay nâng em mới lên gói Đầy đủ: thầy
 *     chốt 2026-12-10 chỉ đề mang tên trường mới công khai, đề tự soạn từ ngân
 *     hàng là riêng — mà công tắc ở `/admin/access` mở cả loại đề một lúc;
 *   - đề gắn với một lớp (`exams.class_id`) — học sinh lớp khác bị chặn;
 *   - khung giờ: ngoài khung vẫn mở được trang, nhưng không bấm Bắt đầu được.
 * Ô "Lớp" (10/11/12) thì ngược lại: chỉ lọc danh sách, KHÔNG chặn link.
 */

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { AlertTriangle, Check, Copy, Info, Link2 } from 'lucide-react'
import { getFeatureFlags } from '@/lib/auth/access'

// `window.location.origin` không đổi trong vòng đời trang: không cần đăng ký gì.
const subscribeNothing = () => () => {}
const getOrigin = () => window.location.origin
const getServerOrigin = () => ''

/** `YYYY-MM-DDTHH:mm` (giá trị ô datetime-local) -> `HH:mm DD/MM/YYYY`. */
function formatLocalDateTime(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  if (!match) return value
  const [, year, month, day, hour, minute] = match
  return `${hour}:${minute} ${day}/${month}/${year}`
}

interface ExamShareLinkProps {
  examId: string
  isPublished: boolean
  /** `exams.class_id` khác null: chỉ học sinh của lớp đó vào được. */
  restrictedToClass: boolean
  /** Giá trị ô "Lớp" trên form ('' = mọi lớp). */
  grade: string
  /** Giá trị ô datetime-local trên form ('' = không đặt). */
  startTime: string
  endTime: string
}

interface ShareNote {
  key: string
  tone: 'warn' | 'info'
  body: ReactNode
}

export default function ExamShareLink({
  examId,
  isPublished,
  restrictedToClass,
  grade,
  startTime,
  endTime,
}: ExamShareLinkProps) {
  const origin = useSyncExternalStore(subscribeNothing, getOrigin, getServerOrigin)
  const url = `${origin}/exam/prepare/${examId}`

  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  // `null` = chưa đọc được (đang tải hoặc lỗi): không cảnh báo gì về gói.
  const [simulationForBasic, setSimulationForBasic] = useState<boolean | null>(null)

  useEffect(() => {
    let cancelled = false
    getFeatureFlags()
      .then(flags => {
        if (!cancelled) setSimulationForBasic(flags.simulation)
      })
      .catch(() => {
        if (!cancelled) setSimulationForBasic(null)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopyFailed(false)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard API cần HTTPS hoặc localhost; mở qua IP trong mạng LAN thì
      // không có. Ô link tự bôi đen khi bấm vào, nên vẫn Ctrl+C được.
      setCopyFailed(true)
    }
  }

  const notes: ShareNote[] = []
  if (!isPublished) {
    notes.push({
      key: 'draft',
      tone: 'warn',
      body: 'Đề đang là bản nháp: học sinh mở link sẽ thấy "Đề thi chưa mở". Bấm "Xuất bản bài thi" ở trên trước khi gửi.',
    })
  }
  if (simulationForBasic === false) {
    notes.push({
      key: 'basic-tier',
      tone: 'warn',
      body: (
        <>
          Gói Cơ bản đang <strong>tắt</strong> Thi thử: học sinh tự đăng ký (mặc định gói Cơ
          bản) mở link sẽ thấy &quot;Tài khoản chưa được mở phần thi thử&quot;, nên link này hiện
          chỉ dùng được cho học sinh gói Đầy đủ. Đừng bật Thi thử cho cả gói Cơ bản ở trang
          Phân quyền, hay nâng em mới lên gói Đầy đủ, chỉ để làm đề này: làm vậy là mở luôn
          mọi đề thi thử khác, kể cả đề thầy tự soạn.
        </>
      ),
    })
  }
  if (restrictedToClass) {
    notes.push({
      key: 'class',
      tone: 'warn',
      body: 'Đề chỉ giao cho một lớp: học sinh ngoài lớp đó (kể cả tài khoản vừa đăng ký) mở link sẽ không vào được.',
    })
  }
  if (startTime || endTime) {
    const openWindow = [
      startTime ? `từ ${formatLocalDateTime(startTime)}` : null,
      endTime ? `đến ${formatLocalDateTime(endTime)}` : null,
    ]
      .filter(Boolean)
      .join(' ')
    notes.push({
      key: 'window',
      tone: 'info',
      body: `Chỉ bấm "Bắt đầu thi" được ${openWindow}. Ngoài khung giờ, link vẫn mở nhưng báo chưa tới giờ hoặc đã đóng.`,
    })
  }
  if (grade) {
    notes.push({
      key: 'grade',
      tone: 'info',
      body: `Ô "Lớp ${grade}" chỉ lọc danh sách đề; học sinh lớp khác có link vẫn làm được.`,
    })
  }
  notes.push({
    key: 'login',
    tone: 'info',
    body: 'Học sinh chưa đăng nhập sẽ qua trang đăng nhập / đăng ký, xong là vào thẳng đề này.',
  })

  return (
    <div>
      <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-800 dark:text-slate-100">
        <Link2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
        Link phát đề
      </h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        Gửi link này qua Zalo / Messenger: học sinh bấm là tới thẳng trang làm đề.
      </p>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          readOnly
          value={url}
          aria-label="Link phát đề"
          onFocus={event => event.currentTarget.select()}
          className="min-w-0 flex-1 px-4 py-3 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900 font-mono text-sm text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
        />
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center justify-center gap-2 px-5 py-3 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 transition-colors"
        >
          {copied ? (
            <Check className="w-5 h-5" aria-hidden="true" />
          ) : (
            <Copy className="w-5 h-5" aria-hidden="true" />
          )}
          {copied ? 'Đã sao chép' : 'Sao chép link'}
        </button>
      </div>
      <p className="mt-1 min-h-[1.25rem] text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
        {copyFailed ? 'Trình duyệt không cho sao chép tự động — bấm vào ô link rồi nhấn Ctrl+C.' : ''}
      </p>

      <ul className="mt-2 space-y-2">
        {notes.map(note => (
          <li
            key={note.key}
            className={
              note.tone === 'warn'
                ? 'flex gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-3 text-sm text-amber-800 dark:text-amber-200'
                : 'flex gap-2 p-1 text-sm text-slate-600 dark:text-slate-300'
            }
          >
            {note.tone === 'warn' ? (
              <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Info className="mt-0.5 w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" />
            )}
            <span>{note.body}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
