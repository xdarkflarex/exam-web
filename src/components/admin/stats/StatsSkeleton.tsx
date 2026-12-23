import '@/components/fragma/fragma.css'

/** Giữ đúng chỗ của dải số và bảng nhịp làm bài. Không mang số nào, kể cả số 0. */
export default function StatsSkeleton() {
  return (
    <div className="fg-wait space-y-6">
      <p role="status" className="sr-only">Đang tải số liệu thống kê</p>
      <div aria-hidden="true" className="space-y-6">
        <div className="fg-skeleton grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--border)] xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="h-36 bg-[var(--background-card)] p-5">
              <span className="fg-bone h-3.5 w-28 max-w-full" />
              <span className="fg-bone mt-3 h-9 w-20" />
              <span className="fg-bone mt-3 h-3 w-32 max-w-full" />
            </div>
          ))}
        </div>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <div className="fg-skeleton bento-tile h-96 p-6">
            <span className="fg-bone h-5 w-36" />
            <span className="fg-bone mt-6 h-10 w-24" />
            <span className="mt-8 flex h-44 items-end gap-2">
              {[40, 65, 30, 80, 55, 45, 70, 35, 60, 50].map((height, index) => (
                <span key={index} className="fg-bone flex-1" style={{ height: `${height}%` }} />
              ))}
            </span>
          </div>
          <div className="fg-skeleton bento-tile space-y-5 p-6">
            <span className="fg-bone h-5 w-32" />
            {Array.from({ length: 4 }, (_, index) => (
              <span key={index} className="block">
                <span className="fg-bone h-4 w-3/4" />
                <span className="fg-bone mt-2 h-3 w-1/2" />
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
