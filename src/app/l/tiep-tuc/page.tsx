'use client'

/**
 * Trạm quay lại sau khi khách đăng ký hoặc đăng nhập từ trang kết quả.
 * Token nằm trong trình duyệt, không nằm trên URL; xem `src/lib/guest/claim.ts`.
 */

import { useEffect } from 'react'
import { GuestLoading } from '@/components/guest/GuestNotice'
import { navigateWithFullReload } from '@/lib/auth/full-reload'
import { readGuestReturn } from '@/lib/guest/claim'
import { guestLinkPath } from '@/lib/guest/link-state'

export default function GuestReturnPage() {
  useEffect(() => {
    const saved = readGuestReturn()
    navigateWithFullReload(saved ? guestLinkPath(saved.token) : '/student', { replace: true })
  }, [])

  return <GuestLoading />
}
