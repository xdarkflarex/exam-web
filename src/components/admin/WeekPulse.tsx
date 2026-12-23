'use client'

/**
 * Bảy ngày qua ở trang Tổng quan: bao nhiêu lượt nộp, của bao nhiêu em.
 *
 * Dùng chung phần đọc và phần tính với trang Thống kê nên hai nơi luôn khớp số.
 * Tự tải riêng: hỏng hay chậm ở đây không giữ chân danh sách "Cần bạn xử lý".
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import PulseChart from '@/components/fragma/PulseChart'
import {
  activityBuckets,
  attemptsInWindow,
  findBlankAttempts,
  formatScore,
  homeworkRows,
  isSubmittedStatus,
  periodWindow,
  summarize,
  type ActivityBucket,
  type StatsSummary,
} from '@/lib/analytics/class-stats'
import { fetchAnswers, fetchStatsScope } from '@/lib/analytics/class-stats-data'

interface Week {
  buckets: ActivityBucket[]
  summary: StatsSummary
}

export default function WeekPulse({ onOverdue }: { onOverdue: (count: number | null) => void }) {
  const [week, setWeek] = useState<Week | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function run() {
      const scope = await fetchStatsScope({ homework: true })
      if (cancelled) return
      onOverdue(
        scope.homework
          ? homeworkRows(
              scope.homework.assignments,
              scope.homework.recipients,
              scope.homework.attempts,
              scope.students,
              scope.loadedAt
            ).reduce((sum, row) => sum + row.overdue, 0)
          : null
      )
      const current = attemptsInWindow(scope.attempts, periodWindow('7d', scope.loadedAt).current)
      const answers = await fetchAnswers(
        current.filter((attempt) => isSubmittedStatus(attempt.status)).map((attempt) => attempt.id)
      )
      if (cancelled) return
      const blank = findBlankAttempts(current, answers)
      setWeek({
        buckets: activityBuckets(current, blank, '7d', scope.loadedAt),
        summary: summarize(scope.students, current, blank),
      })
    }
    run().catch(() => {
      if (cancelled) return
      setFailed(true)
      onOverdue(null)
    })
    return () => {
      cancelled = true
    }
  }, [onOverdue])

  if (failed) {
    return (
      <section aria-label="Bảy ngày qua" className="bento-tile flex min-h-96 flex-col items-center justify-center p-6 text-center">
        <p className="font-medium text-[var(--foreground)]">Không tải được số liệu tuần này</p>
        <Link href="/admin/analytics" className="mt-2 rounded text-sm font-semibold text-[var(--accent)] hover:underline">
          Mở trang Thống kê
        </Link>
      </section>
    )
  }

  if (!week) {
    return (
      <div className="fg-pulse-board board min-h-96 rounded-3xl p-6">
        <p role="status" className="sr-only">Đang tải số liệu tuần này</p>
      </div>
    )
  }

  const { buckets, summary } = week
  const notes = [
    `Của ${summary.activeStudents}/${summary.rosterSize} em`,
    summary.medianScore !== null ? `trung vị ${formatScore(summary.medianScore)}` : null,
    summary.blank > 0 ? `${summary.blank} lượt bỏ trắng` : null,
  ].filter(Boolean)

  return (
    <PulseChart
      tone="board"
      title="Bảy ngày qua"
      unit="lượt nộp"
      maxLabels={7}
      total={{ value: summary.submissions.toLocaleString('vi-VN'), caption: notes.join(' · ') }}
      aside={
        <Link
          href="/admin/analytics?period=7d"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/30 px-3 text-sm font-medium text-[var(--mm-chalk)] transition-colors hover:border-[var(--mm-chalk-yellow)] hover:text-[var(--mm-chalk-yellow)]"
        >
          Xem thống kê
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      }
      bars={buckets.map((bucket) => ({
        key: bucket.key,
        shortLabel: bucket.shortLabel,
        label: bucket.label,
        value: bucket.submissions,
        detail:
          bucket.submissions === 0
            ? undefined
            : `${bucket.students} em${bucket.medianScore !== null ? ` · trung vị ${formatScore(bucket.medianScore)}` : ''}`,
      }))}
      empty={
        <span>
          Tuần này chưa có em nào nộp bài.
          <br />
          Giao một đề ôn tập ngắn để bắt đầu lại nhịp.
        </span>
      }
    />
  )
}
