import type { ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import CountUpNumber from '@/components/motion/CountUpNumber'
import { formatScore, type PeriodKey, type StatsSummary } from '@/lib/analytics/class-stats'

const PREVIOUS_LABEL: Record<Exclude<PeriodKey, 'all'>, string> = {
  '7d': '7 ngày trước đó',
  '30d': '30 ngày trước đó',
  '12w': '12 tuần trước đó',
}

/** Tăng/giảm so với kỳ trước: có mũi tên, dấu và chữ, không chỉ có màu. */
function Delta({ value, format, against }: { value: number | null; format: (value: number) => string; against: string }) {
  if (value === null) return null
  const text = format(Math.abs(value))
  const flat = value === 0 || text === format(0)
  const Icon = flat ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium ${
        flat
          ? 'text-[var(--foreground-secondary)]'
          : value > 0
            ? 'text-teal-800 dark:text-teal-300'
            : 'text-rose-800 dark:text-rose-300'
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {flat ? `Bằng ${against}` : `${value > 0 ? 'Tăng' : 'Giảm'} ${text} so với ${against}`}
    </span>
  )
}

function Cell({ label, value, note, delta }: { label: string; value: ReactNode; note: ReactNode; delta: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col bg-[var(--background-card)] p-4 sm:p-5">
      <dt className="text-sm text-[var(--foreground-secondary)]">{label}</dt>
      <dd className="mt-1.5 font-baloo text-3xl font-semibold leading-none text-[var(--foreground)] sm:text-4xl">{value}</dd>
      <dd className="mt-2 text-xs leading-5 text-[var(--foreground-secondary)] sm:text-sm">{note}</dd>
      <dd className="mt-auto pt-2">{delta}</dd>
    </div>
  )
}

export default function KpiStrip({
  summary,
  previous,
  period,
}: {
  summary: StatsSummary
  previous: StatsSummary | null
  period: PeriodKey
}) {
  const against = period === 'all' ? '' : PREVIOUS_LABEL[period]
  const diff = (now: number | null, before: number | null | undefined) =>
    previous === null || now === null || before === null || before === undefined ? null : now - before
  const accuracy = summary.accuracy === null ? null : Math.round(summary.accuracy * 100)
  const accuracyBefore = previous?.accuracy == null ? null : Math.round(previous.accuracy * 100)
  const absent = summary.rosterSize - summary.activeStudents

  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--border)] xl:grid-cols-4">
      <Cell
        label="Học sinh đã nộp bài"
        value={
          <>
            <CountUpNumber value={summary.activeStudents} />
            <span className="text-xl text-[var(--foreground-secondary)] sm:text-2xl">/{summary.rosterSize}</span>
          </>
        }
        note={
          summary.rosterSize === 0 ? 'Chưa có học sinh trong bộ lọc'
          : absent > 0 ? `${absent} em chưa nộp bài nào`
          : 'Cả danh sách đều đã nộp'
        }
        delta={<Delta value={diff(summary.activeStudents, previous?.activeStudents)} format={(value) => `${value} em`} against={against} />}
      />
      <Cell
        label="Lượt nộp"
        value={<CountUpNumber value={summary.submissions} />}
        note={summary.blank > 0 ? `${summary.blank} lượt bỏ trắng, không tính điểm` : 'Không có lượt bỏ trắng'}
        delta={<Delta value={diff(summary.submissions, previous?.submissions)} format={(value) => `${value} lượt`} against={against} />}
      />
      <Cell
        label="Điểm trung vị"
        value={formatScore(summary.medianScore)}
        note={summary.scored > 0 ? `Trên ${summary.scored} lượt có điểm cuối` : 'Chưa có lượt nào đủ để tính'}
        delta={
          <Delta value={diff(summary.medianScore, previous?.medianScore)} format={(value) => `${formatScore(value)} điểm`} against={against} />
        }
      />
      <Cell
        label="Câu đúng hoàn toàn"
        value={accuracy === null ? '—' : `${accuracy}%`}
        note="Không gồm bài bỏ trắng và bài chờ duyệt"
        delta={<Delta value={diff(accuracy, accuracyBefore)} format={(value) => `${value} điểm %`} against={against} />}
      />
    </dl>
  )
}
