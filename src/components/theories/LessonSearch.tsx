'use client'

/** Ô tìm bài trên bảng: không cần gõ dấu, tìm trong cả ba lớp. Danh sách nổi lên, cây đứng yên. */

import { useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { searchMap, type LessonPlace, type MapGrade } from '@/lib/theories/knowledge-map'

export default function LessonSearch({ grades, onPick }: { grades: MapGrade[]; onPick: (place: LessonPlace) => void }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const hits = searchMap(grades, query)
  const shown = open && query.trim() !== ''

  return (
    <div
      className="relative lg:w-72"
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !query) return
        setQuery('')
        inputRef.current?.focus()
      }}
    >
      <label className="relative block">
        <span className="sr-only">Tìm bài học</span>
        <Search className="chalk-dim pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setOpen(true)
          }}
          placeholder="Tìm bài, ví dụ: tich phan"
          // 16px trên điện thoại: nhỏ hơn thì Safari tự phóng to trang khi chạm vào.
          className="fg-board-field w-full rounded-2xl py-2.5 pl-9 pr-3 text-base lg:text-sm"
        />
      </label>
      <p className="sr-only" role="status">{shown ? `${hits.length} bài khớp` : ''}</p>

      {shown && (
        <div className="absolute inset-x-0 top-full z-20 mt-2 max-h-80 overflow-y-auto overscroll-contain rounded-2xl border border-slate-300 bg-[var(--background-card)] p-1.5 text-slate-800 shadow-2xl dark:border-slate-600 dark:text-slate-100 lg:left-auto lg:right-0 lg:w-96">
          {hits.length ? (
            <ul>
              {hits.map((place) => (
                <li key={place.lesson.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      setQuery('')
                      onPick(place)
                    }}
                    className="w-full rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    <span className="block text-sm font-semibold">{place.lesson.title}</span>
                    <span className="block text-xs text-slate-600 dark:text-slate-400">
                      {place.grade.name} · {place.chapter.name}
                      {!place.lesson.published && ' · chưa có bài giảng'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-4 text-center text-sm text-slate-600 dark:text-slate-300">Không có bài nào khớp.</p>
          )}
        </div>
      )}
    </div>
  )
}
