'use client'

/** Lối vào tự luyện ở cuối một bài lý thuyết (`20261228`). Bài chưa đủ câu thì không hiện gì. */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Dumbbell } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  MIN_PRACTICE_QUESTIONS,
  PRACTICE_SET_SIZE,
  parsePracticeSummary,
  type PracticeSummary,
} from '@/lib/theories/lesson-practice'

export default function LessonPracticeCard({ theoryId }: { theoryId: string }) {
  const [summary, setSummary] = useState<PracticeSummary | null>(null)

  useEffect(() => {
    let active = true
    void createClient()
      .rpc('get_lesson_practice_summary', { p_theory_id: theoryId })
      .then(({ data }) => {
        if (active) setSummary(parsePracticeSummary(data))
      })
    return () => {
      active = false
    }
  }, [theoryId])

  if (!summary || summary.available < MIN_PRACTICE_QUESTIONS) return null

  return (
    <div className="mt-5 border-t border-slate-200 pt-4 dark:border-white/10">
      <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
        <Dumbbell className="h-4 w-4 text-teal-600 dark:text-teal-300" aria-hidden="true" />
        Tự luyện
      </h3>
      <div className="rounded-xl border border-teal-600/25 bg-teal-50 p-3 dark:border-teal-300/20 dark:bg-teal-400/10">
        <p className="text-sm text-slate-700 dark:text-slate-200">
          {Math.min(summary.available, PRACTICE_SET_SIZE)} câu của bài này, máy chấm ngay.
          {summary.last && (
            <span className="tabular-nums"> Lần gần nhất đúng {summary.last.correct}/{summary.last.total}.</span>
          )}
        </p>
        <Link
          href={`/learn/practice/${encodeURIComponent(theoryId)}`}
          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
        >
          {summary.last ? 'Luyện tiếp' : 'Luyện ngay'}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </div>
  )
}
