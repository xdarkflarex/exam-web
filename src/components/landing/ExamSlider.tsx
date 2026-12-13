'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import ExamCatalogCard from '@/components/landing/ExamCatalogCard'
import type { CatalogExam } from '@/lib/landing/exam-catalog'

/**
 * SLIDE ĐỀ CHẠY trên trang chủ (thầy yêu cầu 2026-12-14).
 *
 * Một hàng thẻ đề trượt ngang, tự chuyển sang đề kế mỗi `intervalMs`. Dựng trên
 * `scroll-snap` gốc của trình duyệt chứ không tự dịch `transform`:
 *   - vuốt bằng tay trên điện thoại chạy ngay, kể cả khi JS chưa tải xong;
 *   - không có trạng thái vị trí nào phải giữ đồng bộ với thanh cuộn;
 *   - chiều cao cố định theo thẻ, nên tự chạy không gây layout shift (NT8).
 *
 * Tự chạy TẠM DỪNG khi: chuột đang ở trên, đang focus bàn phím bên trong, vừa
 * chạm/vuốt (dừng 8 giây rồi chạy tiếp), tab bị ẩn, hoặc người xem bấm nút tạm
 * dừng. `prefers-reduced-motion` thì KHÔNG tự chạy — nút trái/phải vẫn dùng được.
 * Tới thẻ cuối thì quay về đầu.
 *
 * `href` của từng đề do server dựng sẵn (`examEntryHref`), component này không
 * biết gì về phiên đăng nhập.
 */
export interface ExamSlide {
  exam: CatalogExam
  href: string
}

const TOUCH_PAUSE_MS = 8000

export default function ExamSlider({
  slides,
  intervalMs = 4500,
}: {
  slides: ExamSlide[]
  intervalMs?: number
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [touchPausedUntil, setTouchPausedUntil] = useState(0)
  const [userPaused, setUserPaused] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [pageHidden, setPageHidden] = useState(false)
  const [active, setActive] = useState(0)

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(media.matches)
    update()
    media.addEventListener('change', update)
    const onVisibility = () => setPageHidden(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      media.removeEventListener('change', update)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  /** Bề rộng một bước = bề rộng thẻ đầu + khoảng cách giữa hai thẻ. */
  const stepWidth = useCallback(() => {
    const track = trackRef.current
    const first = track?.children[0] as HTMLElement | undefined
    const second = track?.children[1] as HTMLElement | undefined
    if (!track || !first) return 0
    return second ? second.offsetLeft - first.offsetLeft : first.offsetWidth
  }, [])

  const scrollBy = useCallback(
    (direction: 1 | -1) => {
      const track = trackRef.current
      const step = stepWidth()
      if (!track || step <= 0) return
      const maxLeft = track.scrollWidth - track.clientWidth
      const behavior: ScrollBehavior = reducedMotion ? 'auto' : 'smooth'
      // Lệch vài pixel do làm tròn: coi như đã ở mép.
      if (direction === 1 && track.scrollLeft >= maxLeft - 4) {
        track.scrollTo({ left: 0, behavior })
      } else if (direction === -1 && track.scrollLeft <= 4) {
        track.scrollTo({ left: maxLeft, behavior })
      } else {
        track.scrollBy({ left: direction * step, behavior })
      }
    },
    [reducedMotion, stepWidth]
  )

  // Theo dõi thẻ đang ở đầu khung để tô chấm chỉ vị trí.
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const step = stepWidth()
        if (step <= 0) return
        const maxLeft = track.scrollWidth - track.clientWidth
        const index = track.scrollLeft >= maxLeft - 4 ? slides.length - 1 : Math.round(track.scrollLeft / step)
        setActive(Math.max(0, Math.min(slides.length - 1, index)))
      })
    }
    track.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      track.removeEventListener('scroll', onScroll)
    }
  }, [slides.length, stepWidth])

  const playing =
    !reducedMotion && !userPaused && !hovered && !focused && !pageHidden && slides.length > 1

  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => {
      if (Date.now() < touchPausedUntil) return
      scrollBy(1)
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [playing, intervalMs, scrollBy, touchPausedUntil])

  if (slides.length === 0) return null

  const buttonClass =
    'flex h-10 w-10 items-center justify-center rounded-full border border-slate-300 bg-[var(--background-card)] text-slate-600 shadow-sm transition-colors hover:border-teal-400 hover:text-teal-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-600 dark:text-slate-300 dark:hover:text-teal-300'

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Đề thi đang mở"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false)
      }}
    >
      <div
        ref={trackRef}
        onPointerDown={() => setTouchPausedUntil(Date.now() + TOUCH_PAUSE_MS)}
        className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-4 px-4 pb-3 [scrollbar-width:none] sm:mx-0 sm:scroll-px-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((slide, index) => (
          <div
            key={slide.exam.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${index + 1} / ${slides.length}`}
            className="w-[82%] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-2rem)/3)]"
          >
            <ExamCatalogCard exam={slide.exam} href={slide.href} className="min-h-[11rem]" />
          </div>
        ))}
      </div>

      {slides.length > 1 && (
        <div className="mt-4 flex items-center justify-between gap-4">
          <div className="flex flex-wrap gap-1.5" aria-hidden="true">
            {slides.map((slide, index) => (
              <span
                key={slide.exam.id}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  index === active ? 'w-6 bg-teal-600 dark:bg-teal-400' : 'w-1.5 bg-slate-300 dark:bg-slate-600'
                }`}
              />
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!reducedMotion && (
              <button
                type="button"
                onClick={() => setUserPaused((value) => !value)}
                className={buttonClass}
                aria-label={userPaused ? 'Cho slide tự chạy' : 'Tạm dừng slide'}
              >
                {userPaused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
              </button>
            )}
            <button type="button" onClick={() => scrollBy(-1)} className={buttonClass} aria-label="Đề trước">
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => scrollBy(1)} className={buttonClass} aria-label="Đề kế tiếp">
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
