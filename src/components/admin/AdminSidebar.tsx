'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { navigateWithFullReload } from '@/lib/auth/full-reload'
import { createClient } from '@/lib/supabase/client'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, LogOut, Menu, Network, X } from 'lucide-react'
import MinhMathLogo from '@/components/MinhMathLogo'
import { menuGroups, overviewItem, type AdminMenuGroup, type AdminMenuItem } from './adminMenu'
import { CommandTrigger } from './CommandPalette'
import { useAdminInbox, type AdminInbox } from './useAdminInbox'
import '@/components/fragma/fragma.css'

/**
 * Các route con phải được liệt kê ở đây để mục cha không sáng cùng lúc với chúng.
 * Trước đây `isActive` dùng `startsWith` cho mọi mục, nên đứng ở
 * `/admin/questions/sources` thì cả "Câu hỏi" lẫn "Gom nguồn câu hỏi" đều sáng.
 */
const childRoutes = menuGroups
  .flatMap((group) => group.items)
  .filter((item) => item.child)
  .map((item) => item.href)

const BADGE_TEXT: Record<keyof AdminInbox, string> = {
  essays: 'bài chờ duyệt',
  homeworkEssays: 'bài tập chờ chấm',
  feedbacks: 'góp ý chưa xem',
  enrollments: 'đơn mới',
}

function CountBadge({ count, text }: { count: number; text: string }) {
  return (
    <span className="ml-auto shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold tabular-nums tracking-normal text-amber-900 dark:bg-amber-900/50 dark:text-amber-100">
      {count > 99 ? '99+' : count}
      <span className="sr-only"> {text}</span>
    </span>
  )
}

/**
 * Nền của mục đang mở TRƯỢT sang mục mới (Focus Rail của Fragma UI, MIT).
 * Đo rồi ghi thẳng vào style của khung như `SlidingTabs`, không đi qua state.
 */
function measureRail(rail: HTMLElement) {
  const active = rail.querySelector<HTMLElement>('[aria-current="page"]')
  if (!active) {
    delete rail.dataset.measured
    return
  }
  const top = active.getBoundingClientRect().top - rail.getBoundingClientRect().top
  rail.style.setProperty('--fg-y', `${top}px`)
  rail.style.setProperty('--fg-h', `${active.offsetHeight}px`)
  rail.dataset.measured = ''
}

export default function AdminSidebar() {
  const pathname = usePathname()
  const inbox = useAdminInbox()
  const railRef = useRef<HTMLDivElement>(null)
  const openButtonRef = useRef<HTMLButtonElement>(null)
  const asideRef = useRef<HTMLElement>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(menuGroups.map((group) => [group.id, !group.defaultOpen]))
  )

  const isActive = (href: string) => {
    // `/admin` là tiền tố của mọi route admin nên phải khớp chính xác.
    if (href === '/admin') return pathname === '/admin'

    // Mục cha không được sáng khi đang ở route con đã khai báo riêng.
    const shadowed = childRoutes.some(
      (child) => child !== href && child.startsWith(`${href}/`) && pathname.startsWith(child)
    )
    if (shadowed) return false

    return pathname === href || pathname.startsWith(`${href}/`)
  }

  // Thu gọn nhóm hay đổi trang đều làm mục đang mở đổi chỗ; khung đổi chiều cao
  // thì đo lại. Mục đang mở được đưa vào tầm nhìn: menu dài hơn màn hình laptop.
  useEffect(() => {
    const rail = railRef.current
    if (!rail) return
    measureRail(rail)
    rail.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
    const observer = new ResizeObserver(() => measureRail(rail))
    observer.observe(rail)
    const frame = requestAnimationFrame(() => {
      rail.dataset.animate = ''
    })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [pathname])

  // Ngăn kéo trên điện thoại: mở thì đưa tiêu điểm vào trong, Escape để đóng.
  useEffect(() => {
    if (!mobileOpen) return
    const button = openButtonRef.current
    // Đợi ngăn kéo thôi `invisible`: phần tử đang ẩn không nhận được tiêu điểm.
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => asideRef.current?.querySelector<HTMLElement>('button')?.focus())
    })
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKeyDown)
      button?.focus()
    }
  }, [mobileOpen])

  /** Nhóm chứa trang đang mở phải bung ra, dù người dùng đã thu gọn nó. */
  const groupHasActive = (group: AdminMenuGroup) => group.items.some((item) => isActive(item.href))

  const toggleGroup = (id: string) => {
    setCollapsed((current) => ({ ...current, [id]: !current[id] }))
  }

  const handleLogout = async () => {
    try {
      const supabase = createClient()
      await supabase.auth.signOut()
      // Tải lại trang để bỏ cache router của phiên vừa đăng xuất (src/lib/auth/full-reload.ts).
      navigateWithFullReload('/login')
    } catch (error) {
      console.error('Logout error:', error)
      navigateWithFullReload('/login')
    }
  }

  const renderLink = (item: AdminMenuItem) => {
    const Icon = item.icon
    const active = isActive(item.href)
    const count = item.badge ? (inbox[item.badge] ?? 0) : 0

    return (
      <li key={item.href}>
        <Link
          href={item.href}
          onClick={() => setMobileOpen(false)}
          aria-current={active ? 'page' : undefined}
          className={`
            fg-rail-item relative flex scroll-my-12 items-center gap-3 rounded-xl py-2.5 pr-3 transition-colors duration-200
            ${item.child ? 'pl-8' : 'pl-3 sm:pl-4'}
            ${active
              ? 'text-teal-800 dark:text-teal-300 font-medium'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100'
            }
          `}
        >
          <Icon className={`h-5 w-5 flex-shrink-0 ${active ? 'text-teal-700 dark:text-teal-300' : 'text-slate-500 dark:text-slate-400'}`} aria-hidden="true" />
          <span className="text-sm">{item.label}</span>
          {count > 0 && item.badge && <CountBadge count={count} text={BADGE_TEXT[item.badge]} />}
        </Link>
      </li>
    )
  }

  const sidebarContent = (
    <>
      {/* Logo */}
      <div className="h-14 sm:h-16 flex items-center justify-between gap-3 px-4 sm:px-6 border-b border-slate-300 dark:border-slate-700">
        <div className="flex items-center gap-3">
          <MinhMathLogo size={36} />
          <div>
            <h1 className="font-bold text-slate-800 dark:text-slate-100 text-base sm:text-lg">Minh Math</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block">Quản lý nội dung</p>
          </div>
        </div>
        {/* Close button for mobile */}
        <button
          onClick={() => setMobileOpen(false)}
          aria-label="Đóng menu"
          className="lg:hidden p-2 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800"
        >
          <X className="w-5 h-5 text-slate-600 dark:text-slate-400" />
        </button>
      </div>

      {/* Tìm trang: có ở mọi trang quản trị, kể cả trang không dùng AdminHeader. */}
      <div className="px-3 pt-4 sm:px-4">
        <CommandTrigger onOpen={() => setMobileOpen(false)} />
      </div>

      {/* Navigation */}
      <nav aria-label="Điều hướng quản trị" className="flex-1 overflow-y-auto px-3 py-4 sm:px-4">
        <div ref={railRef} className="fg-rail relative">
          <span className="fg-rail-thumb" aria-hidden="true" />
          <ul className="space-y-1">{renderLink(overviewItem)}</ul>

          {menuGroups.map((group) => {
            const hasActive = groupHasActive(group)
            const open = hasActive || !collapsed[group.id]
            // Nhóm đang thu gọn thì việc chờ bên trong phải thấy được từ ngoài.
            const hidden = open
              ? 0
              : group.items.reduce((sum, item) => sum + (item.badge ? (inbox[item.badge] ?? 0) : 0), 0)

            return (
              <div key={group.id} className="mt-4">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={open}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 whitespace-nowrap text-left text-[11px] font-bold uppercase tracking-[0.1em] text-slate-600 transition-colors hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  {group.label}
                  {hidden > 0 && <CountBadge count={hidden} text="việc chờ trong nhóm này" />}
                  <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${hidden > 0 ? '' : 'ml-auto'} ${open ? '' : '-rotate-90'}`} />
                </button>
                {open && <ul className="mt-1 space-y-1">{group.items.map(renderLink)}</ul>}
              </div>
            )
          })}
        </div>
      </nav>

      {/* Xem như học sinh + Đăng xuất */}
      <div className="space-y-1 border-t border-slate-300 p-3 dark:border-slate-700 sm:p-4">
        {/* `/learn` là trang học sinh, không phải màn quản trị — để trong menu
            chính sẽ gây nhầm là một mục quản lý. */}
        <Link
          href="/learn"
          onClick={() => setMobileOpen(false)}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 sm:px-4"
        >
          <Network className="h-5 w-5 flex-shrink-0" />
          <span className="text-sm">Xem như học sinh</span>
        </Link>
        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-slate-600 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-slate-300 dark:hover:bg-red-900/20 dark:hover:text-red-400 sm:px-4"
        >
          <LogOut className="h-5 w-5 flex-shrink-0" />
          <span className="text-sm">Đăng xuất</span>
        </button>
      </div>
    </>
  )

  return (
    <>
      {/* Mobile Menu Button - Fixed at top */}
      <button
        ref={openButtonRef}
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-label="Mở menu quản trị"
        aria-expanded={mobileOpen}
        className="lg:hidden fixed left-3 top-2 z-40 rounded-xl border border-slate-300 bg-slate-200 p-2 dark:border-slate-700 dark:bg-slate-800"
      >
        <Menu className="w-5 h-5 text-slate-700 dark:text-slate-300" />
      </button>

      {/* Mobile Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/*
        Một `aside` duy nhất cho cả mobile và desktop.
        Trước đây `sidebarContent` được render hai lần (một cho drawer, một cho
        desktop), nhân đôi toàn bộ link trong DOM và tạo ra id/aria-current trùng.
        Giờ khác biệt chỉ nằm ở cách trình bày: drawer trượt trên mobile,
        cố định trên desktop.
      */}
      <aside
        ref={asideRef}
        className={`
          fixed left-0 top-0 z-50 flex h-full w-64 flex-col border-r border-slate-300 bg-slate-100 transition-[transform,visibility] duration-300 ease-in-out dark:border-slate-700 dark:bg-slate-900
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full max-lg:invisible'}
          lg:z-40 lg:h-screen lg:translate-x-0
        `}
      >
        {sidebarContent}
      </aside>
    </>
  )
}
