'use client'

/**
 * Dải câu hỏi: mỗi câu một đoạn, bấm để tới câu đó.
 *
 * Trạng thái không chỉ nói bằng màu: câu sai có vân chéo, câu đang đứng có viền, và nhãn
 * đọc màn hình nói đủ. Không có chuyển động nào, vì dải này nằm trong màn đang làm bài.
 *
 * Phỏng theo "Chapter Track" của Fragma UI (MIT, xem LICENSE.txt cùng thư mục).
 */

import './fragma.css'

export type TrackState = 'todo' | 'done' | 'right' | 'wrong'

export interface TrackStep {
  id: string
  number: number
  state: TrackState
  /** Chưa tới lượt: còn câu bắt buộc phía trước chưa làm. */
  locked?: boolean
}

const STATE_LABEL: Record<TrackState, string> = {
  todo: 'chưa làm',
  done: 'đã làm',
  right: 'đúng',
  wrong: 'sai',
}

interface QuestionTrackProps {
  label: string
  steps: readonly TrackStep[]
  currentId?: string | null
  onSelect: (id: string) => void
}

export default function QuestionTrack({ label, steps, currentId = null, onSelect }: QuestionTrackProps) {
  return (
    <nav aria-label={label}>
      <ol className="scrollbar-hide -mx-1 flex overflow-x-auto px-1">
        {steps.map((step) => (
          <li key={step.id} className="min-w-8 flex-1">
            <button
              type="button"
              onClick={() => onSelect(step.id)}
              disabled={step.locked}
              aria-current={step.id === currentId ? 'step' : undefined}
              aria-label={`Câu ${step.number}, ${STATE_LABEL[step.state]}`}
              className="fg-step"
            >
              <span data-state={step.state}>{step.number}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}
