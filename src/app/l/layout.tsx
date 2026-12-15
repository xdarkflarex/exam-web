import type { ReactNode } from 'react'
import FloatingFx580 from '@/components/fx580/FloatingFx580'

/** Link làm bài cho khách: cũng rút được máy tính cầm tay ảo như học sinh. */
export default function GuestLinkLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <FloatingFx580 />
    </>
  )
}
