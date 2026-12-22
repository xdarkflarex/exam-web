'use client'

/**
 * Bảng lệnh quản trị: Ctrl K (hoặc ⌘ K) ở bất cứ trang nào, gõ tên trang, Enter.
 *
 * Thay cho ô "Tìm kiếm..." cũ ở đầu trang, vốn gõ vào không có gì xảy ra. Khu
 * quản trị có hơn hai chục trang chia bốn nhóm, hai nhóm thu gọn, nên gõ vài chữ
 * nhanh hơn dò menu.
 *
 * Gắn MỘT lần ở `src/app/admin/layout.tsx`. Nút mở nằm ở thanh bên và gọi qua
 * sự kiện `OPEN_EVENT`, để layout không phải truyền state xuống.
 *
 * Dùng `<dialog>` gốc của trình duyệt: giữ tiêu điểm bên trong, Escape để đóng,
 * trả tiêu điểm về chỗ cũ đều có sẵn. Danh sách theo mẫu combobox: tiêu điểm ở
 * yên trong ô gõ, `aria-activedescendant` chỉ mục đang chọn.
 *
 * Chỉ điều hướng. Không đặt lệnh ghi dữ liệu ở đây: một phím Enter là chạy ngay.
 *
 * Phỏng theo "Command Deck" của Fragma UI (MIT, xem `../fragma/LICENSE.txt`).
 */

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Search } from 'lucide-react'
import { searchCommands } from '@/lib/admin/command-search'
import { menuGroups, overviewItem, quickTasks, type AdminMenuItem } from './adminMenu'
import '../fragma/fragma.css'

const OPEN_EVENT = 'admin:open-commands'

type Command = AdminMenuItem & { group: string }

const COMMANDS: Command[] = [
  { ...overviewItem, group: 'Trang' },
  ...quickTasks.map((item) => ({ ...item, group: 'Làm ngay' })),
  ...menuGroups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.label }))),
]

/** Nút mở bảng lệnh, đặt được ở bất cứ đâu trong khu quản trị. */
export function CommandTrigger({ onOpen }: { onOpen?: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      onClick={() => {
        onOpen?.()
        window.dispatchEvent(new Event(OPEN_EVENT))
      }}
      className="flex min-h-10 w-full items-center gap-2.5 rounded-xl border border-slate-300 bg-[var(--background-card)] px-3 text-left text-sm text-slate-600 transition-colors hover:border-teal-500 hover:text-teal-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-600 dark:text-slate-300 dark:hover:border-teal-400 dark:hover:text-teal-300"
    >
      <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">Tìm trang</span>
      <kbd className="hidden rounded-md border border-slate-300 px-1.5 py-0.5 font-sans text-[11px] font-medium dark:border-slate-600 lg:inline">
        Ctrl K
      </kbd>
    </button>
  )
}

export default function CommandPalette() {
  const dialogRef = useRef<HTMLDialogElement>(null)
  // Mỗi lần mở là một phiên mới: ô gõ trống, con trỏ về đầu danh sách.
  const [session, setSession] = useState(0)

  useEffect(() => {
    const open = () => {
      const dialog = dialogRef.current
      if (!dialog || dialog.open) return
      setSession((current) => current + 1)
      dialog.showModal()
    }
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
      if (event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      if (dialogRef.current?.open) dialogRef.current.close()
      else open()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener(OPEN_EVENT, open)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener(OPEN_EVENT, open)
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-label="Tìm trang quản trị"
      // Bấm ra ngoài thì chính `<dialog>` nhận cú bấm (nền là của nó).
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
      className="fg-deck mx-auto mb-auto mt-[10vh] w-[min(36rem,calc(100vw-1.5rem))] rounded-2xl border border-slate-300 bg-[var(--background-card)] p-0 text-slate-800 shadow-2xl dark:border-slate-600 dark:text-slate-100"
    >
      {session > 0 && <PaletteBody key={session} onClose={() => dialogRef.current?.close()} />}
    </dialog>
  )
}

function PaletteBody({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const listRef = useRef<HTMLUListElement>(null)
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const results = useMemo(() => searchCommands(COMMANDS, query), [query])

  const run = (command: Command) => {
    onClose()
    router.push(command.href)
  }

  const moveTo = (index: number) => {
    setCursor(index)
    listRef.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Bộ gõ tiếng Việt đang ghép chữ: Enter là để chốt chữ, không phải để chọn.
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter' && results[cursor]) {
      event.preventDefault()
      run(results[cursor])
    }
    if (results.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      moveTo((cursor + step + results.length) % results.length)
    }
  }

  return (
    <div>
      <div className="flex items-center gap-3 border-b border-slate-300 px-4 dark:border-slate-700">
        <Search className="h-5 w-5 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="admin-commands"
          aria-activedescendant={results[cursor] ? `admin-command-${cursor}` : undefined}
          aria-label="Tên trang hoặc việc cần làm"
          placeholder="Tên trang hoặc việc cần làm"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setCursor(0)
            listRef.current?.scrollTo({ top: 0 })
          }}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent text-base placeholder:text-slate-500 focus:outline-none dark:placeholder:text-slate-400"
        />
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
        >
          Đóng
        </button>
      </div>

      <ul
        ref={listRef}
        id="admin-commands"
        role="listbox"
        aria-label="Kết quả"
        className="max-h-[min(24rem,60vh)] overflow-y-auto p-2"
      >
        {results.map((command, index) => {
          const Icon = command.icon
          const active = index === cursor
          return (
            <li
              key={command.href}
              id={`admin-command-${index}`}
              role="option"
              aria-selected={active}
              onPointerMove={() => {
                if (!active) setCursor(index)
              }}
              onClick={() => run(command)}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm ${
                active
                  ? 'bg-teal-100 text-teal-900 dark:bg-teal-900/50 dark:text-teal-100'
                  : 'text-slate-700 dark:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate font-medium">{command.label}</span>
              <span className="shrink-0 text-xs text-slate-600 dark:text-slate-400">{command.group}</span>
              <ArrowRight className={`h-4 w-4 shrink-0 ${active ? '' : 'invisible'}`} aria-hidden="true" />
            </li>
          )
        })}
      </ul>
      {results.length === 0 && (
        <p role="status" className="px-4 pb-6 pt-3 text-center text-sm text-slate-600 dark:text-slate-300">
          Không có trang nào tên như vậy. Thử tên ngắn hơn, ví dụ “đề” hoặc “học sinh”.
        </p>
      )}
    </div>
  )
}
