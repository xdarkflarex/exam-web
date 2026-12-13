import Link from 'next/link'
import { ArrowRight, Clock, ListOrdered } from 'lucide-react'
import { examBadges, type CatalogExam } from '@/lib/landing/exam-catalog'

/**
 * Thẻ một đề công khai — dùng ở kho đề `/de-thi` và ở slide đề trên trang chủ.
 *
 * Không có hook nào nên dùng được cả trong Server Component lẫn trong client
 * component (`ExamSlider`). Chỉ hiện dữ liệu thật đọc được bằng `anon`: lớp chỉ
 * hiện khi đọc được cột `grade`, số câu chỉ hiện khi đếm được (> 0).
 *
 * `href` do nơi gọi dựng (`examEntryHref`): đã đăng nhập thì vào thẳng trang
 * chuẩn bị, chưa thì qua `/login?next=` để đăng nhập xong vào đúng đề.
 */
export default function ExamCatalogCard({
  exam,
  href,
  className = '',
}: {
  exam: CatalogExam
  href: string
  className?: string
}) {
  const badges = examBadges(exam)
  return (
    <Link
      href={href}
      className={`group bento-tile flex h-full flex-col p-5 transition-colors hover:border-teal-400 dark:hover:border-teal-500 ${className}`}
    >
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
        {badges.grade && (
          <span className="rounded-full border border-slate-300 px-2.5 py-0.5 text-slate-600 dark:border-slate-600 dark:text-slate-300">
            {badges.grade}
          </span>
        )}
        <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-teal-800 dark:bg-teal-900/40 dark:text-teal-200">
          {badges.mode}
        </span>
        {badges.note && (
          <span className="rounded-full border border-slate-300 px-2.5 py-0.5 text-slate-600 dark:border-slate-600 dark:text-slate-300">
            {badges.note}
          </span>
        )}
      </div>

      <h3 className="mt-3 text-base font-semibold leading-snug text-slate-800 line-clamp-3 transition-colors group-hover:text-teal-700 dark:text-slate-100 dark:group-hover:text-teal-300">
        {exam.title}
      </h3>

      <div className="mt-auto flex items-end justify-between gap-3 pt-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          {/* `duration = 0` là đề không bấm giờ: không in "0 phút". */}
          {exam.duration > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {exam.duration} phút
            </span>
          )}
          {(exam.question_count ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />
              {exam.question_count} câu
            </span>
          )}
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-teal-700 dark:text-teal-300">
          Làm bài
          <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
        </span>
      </div>
    </Link>
  )
}
