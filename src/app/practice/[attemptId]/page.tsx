'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import PageLoader from '@/components/fragma/PageLoader'
import { ExamData } from '@/types'
import PracticeRunner from '@/components/PracticeRunner'
import { attemptPath } from '@/lib/exam/attempt-mode'
import { getExamQuestionsForStudent } from '@/lib/exam/questions'
import { useLoading } from '@/contexts/LoadingContext'

interface StudentAnswer {
  questionId: string
  questionType: 'multiple_choice' | 'true_false' | 'short_answer'
  selectedAnswer?: string
  selectedAnswers?: Record<string, boolean>
  textAnswer?: string
}

interface ExamAttempt {
  id: string
  exam_id: string
  student_id: string
  start_time: string
  status: string
}

export default function PracticeAttemptPage() {
  const params = useParams()
  const router = useRouter()
  const attemptId = params.attemptId as string
  const supabase = useMemo(() => createClient(), [])
  const { showLoading, hideLoading } = useLoading()

  const [attempt, setAttempt] = useState<ExamAttempt | null>(null)
  const [examData, setExamData] = useState<ExamData | null>(null)
  const [initialAnswers, setInitialAnswers] = useState<Record<string, StudentAnswer>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchExamData = useCallback(async () => {
    showLoading('Đang tải đề ôn tập...')
    try {
      // Step 1: Fetch exam attempt
      const { data: attemptData, error: attemptError } = await supabase
        .from('exam_attempts')
        .select('id, exam_id, student_id, start_time, status')
        .eq('id', attemptId)
        .single()

      if (attemptError || !attemptData) {
        setError('Không tìm thấy bài làm')
        setLoading(false)
        hideLoading()
        return
      }

      const { data: { user } } = await supabase.auth.getUser()
      if (!user || attemptData.student_id !== user.id) {
        setError('Bạn không có quyền mở bài ôn tập này')
        setLoading(false)
        hideLoading()
        return
      }

      // Đã nộp thì về trang kết quả. `replace` để nút Back không quay lại đây.
      if (attemptData.status === 'submitted' || attemptData.status === 'graded') {
        hideLoading()
        router.replace(`/result/${attemptId}`)
        return
      }
      if (attemptData.status !== 'in_progress') {
        setError('Lượt làm bài này đã kết thúc. Bạn hãy quay lại danh sách đề để bắt đầu lượt mới.')
        setLoading(false)
        hideLoading()
        return
      }

      setAttempt(attemptData)

      // Step 2: RPC derives the practice exam and authorized feedback from this attempt.
      const {
        examData,
        attemptMode,
        error: questionsError,
      } = await getExamQuestionsForStudent(attemptId)

      if (questionsError || !examData) {
        setError(questionsError || 'Không thể tải câu hỏi')
        setLoading(false)
        hideLoading()
        return
      }

      if (attemptMode === 'simulation') {
        hideLoading()
        router.replace(attemptPath(attemptId, 'simulation'))
        return
      }
      if (attemptMode !== 'practice') {
        setError('Không xác định được chế độ của bài làm này')
        setLoading(false)
        hideLoading()
        return
      }

      // Tự luận (part4) có tính: đề chỉ có tự luận vẫn đọc và tự đối chiếu được.
      const totalQuestions =
        examData.part1.length + examData.part2.length + examData.part3.length + examData.part4.length
      if (totalQuestions === 0) {
        setError('Đề thi chưa có câu hỏi')
        setLoading(false)
        hideLoading()
        return
      }

      // Step 3: Load saved answers (for resume functionality)
      const { data: savedAnswers } = await supabase
        .from('student_answers')
        .select('question_id, question_type, selected_answer, selected_answers, text_answer')
        .eq('attempt_id', attemptId)

      const answersMap: Record<string, StudentAnswer> = {}
      if (savedAnswers) {
        for (const sa of savedAnswers) {
          if (
            sa.question_type !== 'multiple_choice' &&
            sa.question_type !== 'true_false' &&
            sa.question_type !== 'short_answer'
          ) {
            continue
          }

          const answer: StudentAnswer = {
            questionId: sa.question_id,
            questionType: sa.question_type
          }
          if (sa.question_type === 'multiple_choice' && sa.selected_answer) {
            answer.selectedAnswer = sa.selected_answer
          } else if (sa.question_type === 'true_false' && sa.selected_answers) {
            answer.selectedAnswers = sa.selected_answers as Record<string, boolean>
          } else if (sa.question_type === 'short_answer' && sa.text_answer) {
            answer.textAnswer = sa.text_answer
          }
          answersMap[sa.question_id] = answer
        }
      }

      setInitialAnswers(answersMap)
      setExamData(examData)
      setLoading(false)
      hideLoading()
    } catch (err) {
      console.error('Unexpected error:', err)
      setError('Lỗi kết nối')
      setLoading(false)
      hideLoading()
    }
  }, [attemptId, hideLoading, router, showLoading, supabase])

  useEffect(() => {
    if (!attemptId) return
    const timeoutId = window.setTimeout(() => {
      void fetchExamData()
    }, 0)
    return () => window.clearTimeout(timeoutId)
  }, [attemptId, fetchExamData])

  if (loading) {
    return (
      <PageLoader label="Đang mở bài ôn tập..." className="min-h-screen bg-slate-100 dark:bg-slate-900" />
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-900">
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl p-8 max-w-md text-center">
          <div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-4">
            <span className="text-2xl">⚠️</span>
          </div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-white mb-2">Lỗi</h1>
          <p className="text-slate-500 dark:text-slate-400">{error}</p>
          <button
            onClick={() => router.push('/student/exams')}
            className="mt-4 px-4 py-2 bg-teal-500 text-white rounded-lg hover:bg-teal-600 transition-colors"
          >
            Quay lại
          </button>
        </div>
      </div>
    )
  }

  if (!examData || !attempt) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-900">
        <div className="text-slate-500 dark:text-slate-400">Không có dữ liệu</div>
      </div>
    )
  }

  return (
    <PracticeRunner
      attemptId={attemptId}
      examData={examData}
      studentId={attempt.student_id}
      initialAnswers={initialAnswers}
    />
  )
}
