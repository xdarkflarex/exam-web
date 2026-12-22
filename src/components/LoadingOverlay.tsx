'use client'

import { useLoading } from '@/contexts/LoadingContext'
import { AxisLoader } from '@/components/fragma/PageLoader'

export default function LoadingOverlay() {
  const { isLoading, loadingMessage } = useLoading()

  if (!isLoading) return null

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm" />
      
      {/* Loading Card */}
      <div className="relative bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-100 dark:border-slate-700 p-8 max-w-sm mx-4">
        <div className="flex flex-col items-center text-center">
          <AxisLoader className="mb-6" />
          
          {/* Text */}
          <div className="space-y-2">
            <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-100">
              {loadingMessage || 'Đang tải dữ liệu...'}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Vui lòng chờ trong giây lát
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
