'use client'

import Link from 'next/link'
import { Menu, type LucideIcon } from 'lucide-react'

export interface FloatingBottomNavItem {
  href: string
  label: string
  icon: LucideIcon
  active: boolean
}

interface FloatingBottomNavProps {
  /** Nhãn cho trình đọc màn hình, phân biệt với điều hướng chính trên desktop. */
  ariaLabel: string
  items: FloatingBottomNavItem[]
  /** Nút "Thêm" mở ngăn kéo chứa toàn bộ menu. Không có nó thì các mục ngoài
      thanh này không có đường nào mở trên mobile. */
  onMore: () => void
  moreLabel?: string
  moreExpanded?: boolean
}

/*
  THANH ĐIỀU HƯỚNG DƯỚI DẠNG "VIÊN THUỐC NỔI" — CHỈ MOBILE/TABLET (< lg)

  Dùng chung cho khu học sinh và trang quản trị của giáo viên, thay cho dải
  dính sát mép dưới có viền trên.

  - Nổi cách mép 12px và cách vạch Home ảo của iOS bằng
    `env(safe-area-inset-bottom)`: cú chạm không bị hệ điều hành nuốt thành cử
    chỉ vuốt. Mọi thứ nổi khác ở góc dưới (banner bài đang làm, nút máy tính)
    phải đứng trên mép trên của thanh: 12px + 64px = 4.75rem cộng safe-area.
    Layout chừa đáy `6rem + safe-area` để nội dung cuối trang không nằm dưới
    thanh.
  - Mục đang mở BUNG RA thành viên thuốc có icon kèm chữ, cộng một vạch nhỏ ở
    mép trên; mục khác chỉ còn icon. Trạng thái đọc được bằng HÌNH (độ rộng,
    chữ, vạch), không chỉ bằng màu (DESIGN_SYSTEM.md). Icon trần vẫn có tên đầy
    đủ qua `aria-label` và `title`.
  - Viên đang mở rộng THEO NỘI DUNG (`basis-auto`, không co), các mục còn lại
    chia đều phần thừa. Bản đầu cho nó `grow-[2.4]` và "Cây kỹ năng" bị cắt
    thành "Cây kỹ…" ở màn 360px: tỷ lệ cố định không biết nhãn dài bao nhiêu.
    Nhãn dài nhất hiện có (~130px) cộng bốn icon 48px vẫn vừa 360px.
*/
export default function FloatingBottomNav({
  ariaLabel,
  items,
  onMore,
  moreLabel = 'Thêm',
  moreExpanded,
}: FloatingBottomNavProps) {
  const anyActive = items.some((item) => item.active)

  return (
    <nav
      aria-label={ariaLabel}
      className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-40 mx-auto flex h-16 max-w-md items-stretch gap-1 rounded-full border border-slate-200 bg-[var(--background-card)] p-1.5 shadow-xl shadow-slate-900/10 sm:max-w-lg lg:hidden dark:border-slate-700 dark:shadow-black/40"
    >
      {items.map((item) => {
        const Icon = item.icon
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={item.active ? 'page' : undefined}
            aria-label={item.label}
            title={item.label}
            className={`relative flex items-center justify-center gap-1.5 rounded-full transition-colors duration-200 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
              item.active
                ? 'shrink-0 basis-auto px-3.5 bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-200'
                : 'min-w-0 grow basis-0 px-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700/60 dark:hover:text-slate-200'
            }`}
          >
            {item.active && (
              <span
                aria-hidden="true"
                className="absolute left-1/2 top-0.5 h-1 w-6 -translate-x-1/2 rounded-full bg-teal-600 dark:bg-teal-300"
              />
            )}
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
            {item.active && (
              <span aria-hidden="true" className="whitespace-nowrap text-[13px] font-bold">
                {item.label}
              </span>
            )}
          </Link>
        )
      })}

      <button
        type="button"
        onClick={onMore}
        aria-label={`${moreLabel}: mở toàn bộ menu`}
        aria-expanded={moreExpanded}
        title={moreLabel}
        className={`flex min-w-0 grow basis-0 items-center justify-center rounded-full px-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:text-slate-400 dark:hover:bg-slate-700/60 dark:hover:text-slate-200 ${
          // Đang ở trang không có trên thanh (vd. Lịch sử): cho "Thêm" một nền
          // nhạt để học sinh biết mình đang ở một mục nằm trong đó.
          anyActive ? '' : 'bg-slate-100 text-slate-700 dark:bg-slate-700/60 dark:text-slate-200'
        }`}
      >
        <Menu className="h-5 w-5 shrink-0" aria-hidden="true" />
      </button>
    </nav>
  )
}
