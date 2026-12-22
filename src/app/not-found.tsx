import type { Metadata } from 'next'
import Link from 'next/link'
import { FileText, Home, Search } from 'lucide-react'
import BoardMessage, { BOARD_PRIMARY, BOARD_SECONDARY } from '@/components/fragma/BoardMessage'

/**
 * Trang 404.
 *
 * Khách chưa đăng nhập gõ sai địa chỉ thường không tới đây: middleware đưa họ
 * sang `/login` trước. Người thấy trang này chủ yếu là học sinh đã đăng nhập và
 * người mở link cũ, nên hai lối ra đều là trang ai cũng mở được.
 *
 * Ô tìm là form GET thường: chạy cả khi JS chưa tải.
 */
export const metadata: Metadata = {
  title: 'Không tìm thấy trang — Minh Math',
}

export default function NotFound() {
  return (
    <BoardMessage
      code="404"
      title="Không tìm thấy trang này"
      body="Đường dẫn có thể đã đổi hoặc bị gõ nhầm. Bạn tìm đề trong kho, hoặc quay về trang chủ."
      figure="asymptote"
      caption="y = 1/(x − 404) không xác định tại x = 404"
    >
      <form action="/de-thi" role="search" className="flex max-w-md gap-2">
        <label htmlFor="not-found-search" className="sr-only">
          Tìm trong kho đề
        </label>
        <input
          id="not-found-search"
          type="search"
          name="q"
          required
          placeholder="Tên đề, trường hoặc mã đề"
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/40 bg-white/10 px-4 text-base text-white placeholder:text-white/70 focus:outline-none focus:ring-2 focus:ring-teal-300 sm:text-sm"
        />
        <button type="submit" className={BOARD_PRIMARY}>
          <Search className="h-4 w-4" aria-hidden="true" />
          Tìm đề
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-3">
        <Link href="/" className={BOARD_SECONDARY}>
          <Home className="h-4 w-4" aria-hidden="true" />
          Trang chủ
        </Link>
        <Link href="/de-thi" className={BOARD_SECONDARY}>
          <FileText className="h-4 w-4" aria-hidden="true" />
          Kho đề
        </Link>
      </div>
    </BoardMessage>
  )
}
