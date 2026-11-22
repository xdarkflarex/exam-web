/**
 * Một lớp chia ba nhóm với một đề: đã nộp → đang làm dở → chưa làm.
 *
 * Ba nhóm là một TIẾN TRÌNH (chưa mở → đang làm → đã nộp), nên màu là thang
 * thứ bậc MỘT sắc teal, đậm dần theo mức hoàn thành; dark mode đảo đầu sáng.
 * "Chưa làm" là rãnh xám trung tính — phần còn trống của thước, không phải một
 * sắc thứ tư. Đã kiểm bằng validator của skill dataviz (`--ordinal`): light
 * teal-500/teal-700 trên nền thẻ #fafcfe, đầu nhạt 2,36:1; dark teal-600/
 * teal-400 trên slate-800, đầu gần nền 3,98:1.
 *
 * Thanh chỉ là hình: con số luôn nằm trong chữ bên cạnh (chú thích hoặc dòng
 * "3/5 em"), nên thanh mang `aria-hidden`.
 */

export const PROGRESS_TONES = {
  submitted: 'bg-teal-700 dark:bg-teal-400',
  inProgress: 'bg-teal-500 dark:bg-teal-600',
  notStarted: 'bg-slate-200 dark:bg-slate-600',
} as const

interface ProgressSplitProps {
  submitted: number
  inProgress: number
  notStarted: number
  /** `thin` 4px cho thẻ đề xếp dày; `regular` 8px cho thẻ số liệu. */
  size?: 'thin' | 'regular'
}

export default function ProgressSplit({ submitted, inProgress, notStarted, size = 'regular' }: ProgressSplitProps) {
  const height = size === 'thin' ? 'h-1' : 'h-2'
  const parts = [
    { key: 'submitted', value: submitted, tone: PROGRESS_TONES.submitted },
    { key: 'inProgress', value: inProgress, tone: PROGRESS_TONES.inProgress },
    { key: 'notStarted', value: notStarted, tone: PROGRESS_TONES.notStarted },
  ].filter((part) => part.value > 0)

  if (parts.length === 0) {
    return <div aria-hidden="true" className={`${height} w-full rounded-full ${PROGRESS_TONES.notStarted}`} />
  }

  // Khe 2px màu nền tách các đoạn (gap-0.5) — không kẻ viền quanh từng đoạn.
  return (
    <div aria-hidden="true" className={`flex ${height} w-full gap-0.5`}>
      {parts.map((part) => (
        <span key={part.key} className={`h-full min-w-1 rounded-full ${part.tone}`} style={{ flex: `${part.value} 1 0%` }} />
      ))}
    </div>
  )
}

/** Chú thích dùng chung cho mọi thanh tiến độ trên trang — chữ mang màu chữ, ô vuông mang màu dữ liệu. */
export function ProgressLegend({
  submitted,
  inProgress,
  notStarted,
}: {
  submitted?: number
  inProgress?: number
  notStarted?: number
}) {
  const items = [
    { label: 'Đã nộp', value: submitted, tone: PROGRESS_TONES.submitted },
    { label: 'Đang làm', value: inProgress, tone: PROGRESS_TONES.inProgress },
    { label: 'Chưa làm', value: notStarted, tone: PROGRESS_TONES.notStarted },
  ]
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`h-2 w-3 rounded-sm ${item.tone}`} />
          {item.label}
          {typeof item.value === 'number' && (
            <strong className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">{item.value}</strong>
          )}
        </li>
      ))}
    </ul>
  )
}
