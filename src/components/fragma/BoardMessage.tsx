/**
 * Trang thông báo toàn màn hình viết trên bảng phấn: 404 và trang lỗi.
 *
 * Hai hình đều nói đúng chuyện đang xảy ra bằng ngôn ngữ của môn học:
 *   - `asymptote`: đồ thị y = 1/(x − 404), không xác định tại x = 404;
 *   - `gap`: hàm số gián đoạn, đi tới giữa chừng thì đứt.
 * Hình là trang trí (`aria-hidden`), chú thích dưới hình thì đọc được.
 *
 * Dùng được từ cả Server lẫn Client Component.
 *
 * Bố cục và vòng loang phỏng theo "Deep Cut", ô tìm kiếm phỏng theo "Missing
 * Page" của Fragma UI (MIT, xem LICENSE.txt cùng thư mục).
 */

import type { ReactNode } from 'react'
import './fragma.css'

interface BoardMessageProps {
  code: string
  title: string
  body: ReactNode
  figure: 'asymptote' | 'gap'
  caption: string
  children: ReactNode
}

function Axes() {
  return (
    <g stroke="var(--mm-chalk-dim)" strokeWidth="1.5" strokeLinecap="round" opacity="0.7">
      <path d="M16 170H462" />
      <path d="M454 164l9 6-9 6" />
      <path d="M56 304V18" />
      <path d="M50 26l6-9 6 9" />
    </g>
  )
}

function Asymptote() {
  return (
    <>
      <Axes />
      <path d="M270 20V304" stroke="var(--mm-chalk-yellow)" strokeWidth="2" strokeDasharray="7 7" />
      <g className="chalk-stroke" style={{ stroke: 'var(--mm-chalk-teal)' }}>
        <path pathLength="100" d="M70 184C160 188 236 200 258 300" />
        <path pathLength="100" d="M282 24C296 130 356 152 452 157" />
      </g>
      <circle className="fg-ping" cx="270" cy="170" r="17" stroke="var(--mm-chalk-yellow)" strokeWidth="1.5" />
      <circle cx="270" cy="170" r="5.5" fill="var(--mm-board)" stroke="var(--mm-chalk-yellow)" strokeWidth="2.5" />
      <g fill="var(--mm-chalk)" fontSize="17" fontStyle="italic" fontFamily="ui-serif, Georgia, serif">
        <text x="280" y="194" fill="var(--mm-chalk-yellow)">404</text>
        <text x="452" y="194">x</text>
        <text x="34" y="30">y</text>
        <text x="37" y="190">O</text>
      </g>
    </>
  )
}

function Gap() {
  return (
    <>
      <Axes />
      <g className="chalk-stroke" style={{ stroke: 'var(--mm-chalk-teal)' }}>
        <path pathLength="100" d="M70 250C130 236 190 210 246 130" />
        <path pathLength="100" d="M270 226C330 214 390 160 448 66" />
      </g>
      <circle className="fg-ping" cx="250" cy="124" r="17" stroke="var(--mm-chalk-yellow)" strokeWidth="1.5" />
      <circle cx="250" cy="124" r="5.5" fill="var(--mm-board)" stroke="var(--mm-chalk-yellow)" strokeWidth="2.5" />
      <circle cx="266" cy="227" r="5" fill="var(--mm-chalk-teal)" />
      <g fill="var(--mm-chalk)" fontSize="17" fontStyle="italic" fontFamily="ui-serif, Georgia, serif">
        <text x="452" y="194">x</text>
        <text x="34" y="30">y</text>
        <text x="37" y="190">O</text>
      </g>
    </>
  )
}

export default function BoardMessage({ code, title, body, figure, caption, children }: BoardMessageProps) {
  return (
    <main className="flex min-h-dvh p-3 sm:p-5">
      <section className="board ruler-edge board-ledge flex w-full items-center overflow-hidden rounded-3xl px-5 pb-12 pt-10 sm:px-10">
        <div className="mx-auto grid w-full max-w-5xl items-center gap-8 lg:grid-cols-[1.05fr_1fr] lg:gap-14">
          <div className="min-w-0">
            <p className="chalk-yellow font-baloo text-7xl font-bold leading-none sm:text-8xl">{code}</p>
            <h1 className="mt-4 font-baloo text-3xl font-bold leading-tight sm:text-4xl">{title}</h1>
            <div className="chalk-dim mt-3 max-w-prose text-base leading-relaxed">{body}</div>
            <div className="mt-7">{children}</div>
          </div>

          <figure className="mx-auto w-full max-w-md lg:max-w-none">
            <svg viewBox="0 0 480 320" fill="none" className="h-auto w-full" aria-hidden="true">
              {figure === 'asymptote' ? <Asymptote /> : <Gap />}
            </svg>
            <figcaption className="chalk-dim mt-2 text-center text-sm">{caption}</figcaption>
          </figure>
        </div>
      </section>
    </main>
  )
}

/** Nút chính trên bảng: teal SÁNG chữ tối, xem DESIGN_SYSTEM.md mục "Chất liệu". */
export const BOARD_PRIMARY =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-300 px-5 py-2.5 text-sm font-semibold text-teal-950 transition-colors hover:bg-teal-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white'

export const BOARD_SECONDARY =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/40 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white'
