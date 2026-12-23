import { Suspense } from 'react'
import AdminHeader from '@/components/admin/AdminHeader'
import StatsSkeleton from '@/components/admin/stats/StatsSkeleton'
import StatsWorkspace from '@/components/admin/stats/StatsWorkspace'

/** Bộ lọc nằm trên URL (`useSearchParams`) nên cần Suspense để build tĩnh được. */
export default function AnalyticsPage() {
  return (
    <Suspense
      fallback={
        <>
          <AdminHeader title="Thống kê" subtitle="Kết quả thi thử, ôn tập và bài tập" />
          <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
            <StatsSkeleton />
          </div>
        </>
      }
    >
      <StatsWorkspace />
    </Suspense>
  )
}
