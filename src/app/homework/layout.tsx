import type { ReactNode } from 'react'
import SessionActivityHeartbeat from '@/components/SessionActivityHeartbeat'
import FloatingFx580 from '@/components/fx580/FloatingFx580'

/**
 * Trang chuẩn bị và trang làm bài tập nằm ngoài layout `(student)` nên không có
 * `SessionTimeoutProvider`. Thiếu nhịp này, làm bài quá 30 phút là bị đăng xuất
 * ngay khi quay về `/student/homework` — xem `src/lib/session/activity-heartbeat.ts`.
 */
export default function HomeworkLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SessionActivityHeartbeat />
      {children}
      <FloatingFx580 />
    </>
  )
}
