import type { ReactNode } from 'react'
import SessionActivityHeartbeat from '@/components/SessionActivityHeartbeat'
import FloatingFx580 from '@/components/fx580/FloatingFx580'

/**
 * Trang làm bài ôn tập nằm ngoài layout `(student)` nên không có
 * `SessionTimeoutProvider`. Thiếu nhịp này, ôn quá 30 phút là bị đăng xuất ngay
 * ở trang kết quả — xem `src/lib/session/activity-heartbeat.ts`.
 */
export default function PracticeLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SessionActivityHeartbeat />
      {children}
      <FloatingFx580 />
    </>
  )
}
