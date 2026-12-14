'use client'

import { useCallback } from 'react'
import { useParams } from 'next/navigation'
import AttemptResultView, { type ResultViewer } from '@/components/result/AttemptResultView'
import { getExamAttemptQuestionBundle } from '@/lib/exam/questions'

const OWNER: ResultViewer = { kind: 'owner' }

/**
 * Kết quả bài thi của chính học sinh. Phần hiển thị nằm ở
 * `src/components/result/AttemptResultView.tsx`, dùng chung với trang link của
 * khách (`/l/[token]`).
 */
export default function ResultPage() {
  const params = useParams()
  const attemptId = params.attemptId as string
  const loadBundle = useCallback(() => getExamAttemptQuestionBundle(attemptId), [attemptId])

  return <AttemptResultView attemptId={attemptId} loadBundle={loadBundle} viewer={OWNER} />
}
