'use client'

import { BookOpenCheck, Eye } from 'lucide-react'
import SlidingTabs from '@/components/fragma/SlidingTabs'

export type ToolMode = 'guided' | 'self'

const MODES = [
  { value: 'guided', label: 'Xem lời giải mẫu', icon: Eye },
  { value: 'self', label: 'Tự làm', icon: BookOpenCheck },
] as const

/**
 * Chuyển giữa "Xem lời giải mẫu" và "Tự làm" — dùng chung cho mọi công cụ có
 * câu hỏi đoán trước (nguyên tắc N1–N2, docs/STUDENT_TOOLS_ROADMAP.md).
 */
export default function ModeToggle({ mode, onChange }: { mode: ToolMode; onChange: (m: ToolMode) => void }) {
  return (
    <SlidingTabs
      label="Chế độ"
      options={MODES}
      value={mode}
      onChange={onChange}
      className="w-fit shrink-0 self-start"
    />
  )
}
