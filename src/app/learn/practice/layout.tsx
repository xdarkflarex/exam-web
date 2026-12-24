import type { ReactNode } from 'react'
import FloatingFx580 from '@/components/fx580/FloatingFx580'

/** Tự luyện là chỗ làm bài, nên rút được máy tính cầm tay ảo như trang bài tập. */
export default function LessonPracticeLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <FloatingFx580 />
    </>
  )
}
