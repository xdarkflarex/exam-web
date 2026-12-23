import '@/components/fragma/fragma.css'

/** Khung chờ của danh sách ngắn trong một ô; không mang số nào, kể cả số 0. */
export default function ListSkeleton({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div className="fg-wait">
      <p role="status" className="sr-only">{label}</p>
      <div aria-hidden="true" className="fg-skeleton space-y-4 rounded-xl py-1">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="flex items-center gap-3">
            <span className="fg-bone h-10 w-10 shrink-0 rounded-xl" />
            <span className="min-w-0 flex-1">
              <span className="fg-bone h-4 w-3/4" />
              <span className="fg-bone mt-2 h-3 w-2/5" />
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
