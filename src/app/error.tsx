'use client'

import { useEffect } from 'react'
import { Home, RefreshCcw } from 'lucide-react'
import BoardMessage, { BOARD_PRIMARY, BOARD_SECONDARY } from '@/components/fragma/BoardMessage'

/**
 * Trang lỗi chung. Trước khi có file này, một lỗi lúc render làm trắng cả trang
 * với dòng tiếng Anh mặc định của Next.
 *
 * "Trang chủ" là `<a>` chứ không phải `<Link>`: sau một lỗi render, tải lại từ
 * đầu chắc chắn hơn là chuyển trang bên trong ứng dụng đang hỏng.
 */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[ErrorPage]', error)
  }, [error])

  return (
    <BoardMessage
      code="Lỗi"
      title="Trang này đang gặp sự cố"
      body={
        <>
          <p>Bấm “Thử lại” để mở lại phần này. Nếu bạn đang làm bài, hãy thử lại trước khi đóng trang.</p>
          {error.digest && (
            <p className="mt-2 text-sm">
              Vẫn lỗi thì gửi thầy mã này: <span className="font-mono">{error.digest}</span>
            </p>
          )}
        </>
      }
      figure="gap"
      caption="Hàm số gián đoạn tại một điểm"
    >
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={reset} className={BOARD_PRIMARY}>
          <RefreshCcw className="h-4 w-4" aria-hidden="true" />
          Thử lại
        </button>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className={BOARD_SECONDARY}>
          <Home className="h-4 w-4" aria-hidden="true" />
          Trang chủ
        </a>
      </div>
    </BoardMessage>
  )
}
