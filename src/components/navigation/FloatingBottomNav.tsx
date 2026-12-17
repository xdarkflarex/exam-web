'use client'

import { useEffect, useRef, type ReactNode, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { Menu, X, type LucideIcon } from 'lucide-react'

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
  /** Toàn bộ menu, hiện trong bảng bật lên từ thanh khi bấm nút cuối. Không có
      nó thì các mục ngoài thanh không có đường nào mở trên mobile. */
  menuLabel: string
  menuContent: ReactNode
  menuOpen: boolean
  onMenuOpenChange: (open: boolean) => void
}

const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'

/*
  THANH ĐIỀU HƯỚNG "VIÊN THUỐC NỔI" + MENU BẬT LÊN — CHỈ DƯỚI `lg` (< 1024px)

  Dùng chung cho khu học sinh và trang quản trị của giáo viên. Desktop không
  dùng component này: học sinh có thanh ngang, giáo viên có sidebar 256px.

  - Nổi cách mép 12px và cách vạch Home ảo của iOS bằng
    `env(safe-area-inset-bottom)`: cú chạm không bị hệ điều hành nuốt thành cử
    chỉ vuốt. Mọi thứ nổi khác ở góc dưới (banner bài đang làm, nút máy tính)
    phải đứng trên mép trên của thanh: 12px + 64px = 4.75rem cộng safe-area.
    Layout chừa đáy `6rem + safe-area` để nội dung cuối trang không nằm dưới
    thanh.
  - Viên đang mở rộng THEO NỘI DUNG (`basis-auto`, không co), có icon kèm chữ
    và một vạch nhỏ ở mép trên; các mục còn lại chỉ icon, chia đều phần thừa.
    Trạng thái đọc được bằng HÌNH, không chỉ bằng màu (DESIGN_SYSTEM.md). Bản
    đầu cho viên `grow-[2.4]` và "Cây kỹ năng" bị cắt thành "Cây kỹ…" ở 360px.
  - Nút cuối mở MENU BẬT LÊN ngay trên thanh, thay cho ngăn kéo trượt từ cạnh
    trái (2026-12-17): ngón cái không phải với lên góc trên, và chỉ còn một cửa
    vào menu. Bảng chỉ được vẽ khi mở, nên không trùng link với điều hướng
    desktop. Khi mở: Esc / bấm nền / bấm lại nút đều đóng, tiêu điểm vào bảng và
    bị giữ trong bảng + thanh, đóng xong trả tiêu điểm về nút, trang bên dưới
    không cuộn. Nền mờ, bảng và thanh nâng lên trên nút máy tính nổi (z-65).
*/
export default function FloatingBottomNav({
  ariaLabel,
  items,
  menuLabel,
  menuContent,
  menuOpen,
  onMenuOpenChange,
}: FloatingBottomNavProps) {
  const anyActive = items.some((item) => item.active)
  const sheetRef = useRef<HTMLDivElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)

  // Tiêu điểm vào bảng khi mở; trả về nút khi đóng. Khoá cuộn trang bên dưới.
  useEffect(() => {
    if (menuOpen) {
      wasOpen.current = true
      sheetRef.current?.focus()
      const previous = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      return () => {
        document.body.style.overflow = previous
      }
    }
    if (wasOpen.current) {
      wasOpen.current = false
      toggleRef.current?.focus()
    }
  }, [menuOpen])

  // Esc đóng; Tab vòng trong bảng + thanh, không lọt ra trang bị nền che.
  const handleKeyDown = (event: KeyboardEvent) => {
    if (!menuOpen) return
    if (event.key === 'Escape') {
      event.preventDefault()
      onMenuOpenChange(false)
      return
    }
    if (event.key !== 'Tab') return
    const nodes = [
      ...(sheetRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []),
      ...(navRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []),
    ]
    if (nodes.length === 0) return
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    const current = document.activeElement
    if (event.shiftKey && (current === first || current === sheetRef.current)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && current === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div onKeyDown={handleKeyDown} className="lg:hidden">
      {menuOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => onMenuOpenChange(false)}
            className="fixed inset-0 z-[70] bg-slate-950/40 backdrop-blur-[2px]"
          />
          <div
            ref={sheetRef}
            id="floating-nav-menu"
            role="dialog"
            aria-modal="true"
            aria-label={menuLabel}
            tabIndex={-1}
            className="animate-slide-up fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] z-[71] mx-auto flex max-h-[calc(100dvh-7rem-env(safe-area-inset-bottom,0px))] max-w-md flex-col overflow-hidden rounded-3xl border border-slate-200 bg-[var(--background-card)] shadow-2xl shadow-slate-900/20 outline-none sm:max-h-[70dvh] sm:max-w-lg dark:border-slate-700 dark:shadow-black/50"
          >
            <div className="overflow-y-auto overscroll-contain">{menuContent}</div>
          </div>
        </>
      )}

      <nav
        ref={navRef}
        aria-label={ariaLabel}
        className={`fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] mx-auto flex h-16 max-w-md items-stretch gap-1 rounded-full border border-slate-200 bg-[var(--background-card)] p-1.5 shadow-xl shadow-slate-900/10 sm:max-w-lg dark:border-slate-700 dark:shadow-black/40 ${
          menuOpen ? 'z-[71]' : 'z-40'
        }`}
      >
        {items.map((item) => {
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => onMenuOpenChange(false)}
              aria-current={item.active ? 'page' : undefined}
              aria-label={item.label}
              title={item.label}
              className={`relative flex items-center justify-center gap-1.5 rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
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
          ref={toggleRef}
          type="button"
          onClick={() => onMenuOpenChange(!menuOpen)}
          aria-label={menuOpen ? 'Đóng menu' : 'Mở toàn bộ menu'}
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? 'floating-nav-menu' : undefined}
          title={menuOpen ? 'Đóng menu' : 'Menu'}
          className={`flex min-w-0 grow basis-0 items-center justify-center rounded-full px-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
            menuOpen
              ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
              : anyActive
                ? 'text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700/60 dark:hover:text-slate-200'
                : // Trang hiện tại không có trên thanh (vd. Lịch sử): nền nhạt
                  // để biết mục đang mở nằm trong menu.
                  'bg-slate-100 text-slate-700 dark:bg-slate-700/60 dark:text-slate-200'
          }`}
        >
          {menuOpen ? (
            <X className="h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5 shrink-0" aria-hidden="true" />
          )}
        </button>
      </nav>
    </div>
  )
}
