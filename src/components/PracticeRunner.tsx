'use client'

import React, { useState, useRef, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { NotebookPen } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Question, ExamData } from '@/types'
import MathContent, { MathProvider } from './MathContent'
import ConfirmModal from './ConfirmModal'
import PracticeSidebar from './PracticeSidebar'
import QuestionImage from './QuestionImage'
import { useLoading } from '@/contexts/LoadingContext'

interface StudentAnswer {
  questionId: string
  questionType: 'multiple_choice' | 'true_false' | 'short_answer'
  selectedAnswer?: string
  selectedAnswers?: Record<string, boolean>
  textAnswer?: string
}

interface PracticeRunnerProps {
  attemptId: string
  examData: ExamData
  studentId: string
  initialAnswers?: Record<string, StudentAnswer>
}

export default function PracticeRunner({ attemptId, examData, initialAnswers }: PracticeRunnerProps) {
  const router = useRouter()
  const supabase = createClient()
  const { showLoading, hideLoading } = useLoading()
  
  const [answers, setAnswers] = useState<Record<string, StudentAnswer>>(initialAnswers || {})
  const [submitting, setSubmitting] = useState(false)
  // Mở ở phần đầu tiên có câu hỏi: đề thiếu Phần 1 thì mở Phần 1 là trang trắng.
  const [currentPart, setCurrentPart] = useState(() =>
    examData.part1.length > 0 ? 1
      : examData.part2.length > 0 ? 2
        : examData.part3.length > 0 ? 3
          : 4
  )
  const [currentQuestionId, setCurrentQuestionId] = useState<string | undefined>()
  
  const [showSubmitModal, setShowSubmitModal] = useState(false)
  const [showExitModal, setShowExitModal] = useState(false)
  const [showErrorModal, setShowErrorModal] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [savingIndicator, setSavingIndicator] = useState(false)

  const questionRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  /*
    CÂU ĐƯỢC CHẤM, không có tự luận (20261225). Tự luận trong Ôn tập để học sinh làm ra
    giấy rồi tự đối chiếu lời giải sau khi nộp: không lưu bài, không vào bài nộp, không
    đếm vào tiến độ. `submit_practice_attempt` cũng bỏ qua câu tự luận.
  */
  const allQuestions = [...examData.part1, ...examData.part2, ...examData.part3]
  const essayQuestions = examData.part4
  const totalQuestions = allQuestions.length

  const getAnsweredQuestionIds = (): Set<string> => {
    const answered = new Set<string>()
    Object.keys(answers).forEach(qId => {
      const ans = answers[qId]
      if (ans.questionType === 'multiple_choice' && ans.selectedAnswer) {
        answered.add(qId)
      } else if (ans.questionType === 'true_false' && ans.selectedAnswers && Object.keys(ans.selectedAnswers).length > 0) {
        answered.add(qId)
      } else if (ans.questionType === 'short_answer' && ans.textAnswer?.trim()) {
        answered.add(qId)
      }
    })
    return answered
  }

  // Auto-save a single answer to database
  const saveAnswerToDb = useCallback(async (questionId: string, answer: StudentAnswer) => {
    setSavingIndicator(true)
    try {
      const payload: {
        attempt_id: string
        question_id: string
        question_type: StudentAnswer['questionType']
        answered_at: string
        selected_answer?: string | null
        selected_answers?: Record<string, boolean>
        text_answer?: string | null
      } = {
        attempt_id: attemptId,
        question_id: questionId,
        question_type: answer.questionType,
        answered_at: new Date().toISOString()
      }

      if (answer.questionType === 'multiple_choice') {
        payload.selected_answer = answer.selectedAnswer || null
      } else if (answer.questionType === 'true_false') {
        payload.selected_answers = answer.selectedAnswers || {}
      } else if (answer.questionType === 'short_answer') {
        payload.text_answer = answer.textAnswer || null
      }

      // Upsert based on attempt_id + question_id
      const { error } = await supabase
        .from('student_answers')
        .upsert(payload, { onConflict: 'attempt_id,question_id' })

      if (error) {
        console.error('Auto-save error:', error)
      }
    } catch (err) {
      console.error('Auto-save error:', err)
    } finally {
      setSavingIndicator(false)
    }
  }, [attemptId, supabase])

  const handleMultipleChoiceAnswer = (questionId: string, answerId: string) => {
    const newAnswer: StudentAnswer = {
      questionId,
      questionType: 'multiple_choice',
      selectedAnswer: answerId
    }
    setAnswers(prev => ({ ...prev, [questionId]: newAnswer }))
    saveAnswerToDb(questionId, newAnswer)
  }

  const handleTrueFalseAnswer = (questionId: string, statementIndex: number, value: boolean) => {
    setAnswers(prev => {
      const existing = prev[questionId]?.selectedAnswers || {}
      const newAnswer: StudentAnswer = {
        questionId,
        questionType: 'true_false',
        selectedAnswers: { ...existing, [statementIndex]: value }
      }
      // Save after state update
      saveAnswerToDb(questionId, newAnswer)
      return { ...prev, [questionId]: newAnswer }
    })
  }

  const handleShortAnswer = (questionId: string, text: string) => {
    const newAnswer: StudentAnswer = {
      questionId,
      questionType: 'short_answer',
      textAnswer: text
    }
    setAnswers(prev => ({ ...prev, [questionId]: newAnswer }))
    
    // Debounce save for short answer (don't save on every keystroke)
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current)
    }
    saveTimeoutRef.current = setTimeout(() => {
      saveAnswerToDb(questionId, newAnswer)
    }, 800)
  }

  // Cleanup debounce timeout
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current)
      }
    }
  }, [])

  const handleQuestionClick = (questionId: string, partNumber: number) => {
    setCurrentPart(partNumber)
    setCurrentQuestionId(questionId)
    
    setTimeout(() => {
      const element = questionRefs.current[questionId]
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }, 100)
  }

  const handleSubmitClick = () => {
    setShowSubmitModal(true)
  }

  const handleSaveAndExit = () => {
    setShowExitModal(true)
  }

  const handleConfirmExit = () => {
    setShowExitModal(false)
    router.push('/student/exams')
  }

  const handleSubmit = async () => {
    if (submitting) return
    
    setSubmitting(true)
    setShowSubmitModal(false)
    showLoading('Đang nộp bài...')

    try {
      const submissionPayload = allQuestions.map((question) => {
        const studentAnswer = answers[question.id]
        return {
          question_id: question.id,
          selected_answer: studentAnswer?.selectedAnswer || null,
          selected_answers: studentAnswer?.selectedAnswers || null,
          text_answer: studentAnswer?.textAnswer || null,
        }
      })

      const { error: submitError } = await supabase.rpc('submit_practice_attempt', {
        p_attempt_id: attemptId,
        p_answers: submissionPayload,
      })

      if (submitError) {
        console.error('Submit practice attempt error:', submitError)
        hideLoading()
        // Bài đã được nộp trước đó (tab khác, nút Back): đưa thẳng tới kết quả thay
        // vì để học sinh bấm nộp mãi. Cùng cách xử lý với phòng thi thử.
        if (submitError.message.includes('SUBMISSION_PAYLOAD_CONFLICT')) {
          router.replace(`/result/${attemptId}`)
          return
        }
        setErrorMessage('Không thể nộp bài ôn tập. Vui lòng kiểm tra lại và thử lại.')
        setShowErrorModal(true)
        setSubmitting(false)
        return
      }

      hideLoading()
      router.push(`/result/${attemptId}`)
    } catch (err) {
      console.error('Submit error:', err)
      hideLoading()
      setErrorMessage('Lỗi kết nối. Vui lòng kiểm tra mạng và thử lại.')
      setShowErrorModal(true)
      setSubmitting(false)
    }
  }

  const renderQuestion = (question: Question, globalIndex: number) => {
    return (
      <div 
        key={question.id} 
        id={`question-${question.id}`}
        ref={(el) => { questionRefs.current[question.id] = el }}
        className="bg-slate-200 dark:bg-slate-800 rounded-xl p-4 sm:p-6 mb-3 sm:mb-4 border border-slate-300 dark:border-slate-700 scroll-mt-20 sm:scroll-mt-24 shadow-sm"
      >
        <div className="flex items-start gap-2 sm:gap-3 mb-3 sm:mb-4">
          <span className="flex-shrink-0 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-teal-100 dark:bg-teal-900/30 text-teal-600 dark:text-teal-400 flex items-center justify-center text-xs sm:text-sm font-bold">
            {globalIndex}
          </span>
          <div className="flex-1 min-w-0">
            <MathContent 
              content={question.content} 
              className="text-slate-800 dark:text-slate-200 text-sm sm:text-base"
            />
            {question.tikz_image_url && (
              <QuestionImage 
                src={question.tikz_image_url} 
                alt="Question diagram"
                className="mt-3 sm:mt-4 max-w-full"
              />
            )}
          </div>
        </div>

        {question.question_type === 'multiple_choice' && question.answers && (
          <div className="space-y-2 ml-0 sm:ml-10">
            {question.answers.map((answer, idx) => {
              const isSelected = answers[question.id]?.selectedAnswer === answer.id
              const optionLabel = String.fromCharCode(65 + idx)
              
              return (
                <button
                  key={answer.id}
                  onClick={() => handleMultipleChoiceAnswer(question.id, answer.id)}
                  className={`w-full text-left p-2.5 sm:p-3 rounded-lg border transition-all flex items-center gap-2 sm:gap-3 ${
                    isSelected
                      ? 'border-teal-500 dark:border-teal-600 bg-teal-50 dark:bg-teal-900/20'
                      : 'border-slate-300 dark:border-slate-600 hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                    isSelected
                      ? 'bg-teal-600 dark:bg-teal-500 text-white'
                      : 'bg-slate-300 dark:bg-slate-600 text-slate-600 dark:text-slate-300'
                  }`}>
                    {optionLabel}
                  </span>
                  <MathContent 
                    content={answer.content} 
                    className="text-slate-700 dark:text-slate-300 text-sm sm:text-base"
                  />
                </button>
              )
            })}
          </div>
        )}

        {question.question_type === 'true_false' && (
          <div className="space-y-2 sm:space-y-3 ml-0 sm:ml-10">
            {/*
              Nội dung bốn mệnh đề nằm ở `answers[].content`, KHÔNG nằm trong
              `question.content` (app nhập câu tách đề dẫn và mệnh đề ra hai
              chỗ). Bản cũ chỉ vẽ [0, 1, 2, 3] nên học sinh thấy "a) Đúng Sai"
              mà không thấy mệnh đề nào. Khoá chọn lấy `order_index` thật vì
              `submit_practice_attempt` so `selected_answers` theo đúng cột đó —
              cùng cách `ExamRunner` đang làm.
            */}
            {(question.answers?.length ? question.answers : [0, 1, 2, 3].map((order_index) => ({
              id: `${question.id}-${order_index}`,
              question_id: question.id,
              content: '',
              is_correct: false,
              order_index,
            }))).map((statement, fallbackIndex) => {
              const statementIdx = statement.order_index ?? fallbackIndex
              const currentValue = answers[question.id]?.selectedAnswers?.[statementIdx]

              return (
                <div key={statementIdx} className="flex items-center gap-2 sm:gap-4 p-2.5 sm:p-3 rounded-lg bg-slate-100 dark:bg-slate-700">
                  <span className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400 w-5 sm:w-6">
                    {String.fromCharCode(97 + statementIdx)})
                  </span>
                  <div className="min-w-0 flex-1">
                    {statement.content && (
                      <MathContent content={statement.content} className="mb-2 text-sm text-slate-700 dark:text-slate-200" />
                    )}
                    <div className="flex gap-1.5 sm:gap-2">
                      <button
                        onClick={() => handleTrueFalseAnswer(question.id, statementIdx, true)}
                        className={`px-2.5 sm:px-3 py-1 rounded text-xs sm:text-sm font-medium transition-all ${
                          currentValue === true
                            ? 'bg-green-500 text-white'
                            : 'bg-white dark:bg-slate-600 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-500'
                        }`}
                      >
                        Đúng
                      </button>
                      <button
                        onClick={() => handleTrueFalseAnswer(question.id, statementIdx, false)}
                        className={`px-2.5 sm:px-3 py-1 rounded text-xs sm:text-sm font-medium transition-all ${
                          currentValue === false
                            ? 'bg-red-500 text-white'
                            : 'bg-white dark:bg-slate-600 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-500'
                        }`}
                      >
                        Sai
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {question.question_type === 'short_answer' && (
          <div className="ml-0 sm:ml-10">
            <input
              type="text"
              value={answers[question.id]?.textAnswer || ''}
              onChange={(e) => handleShortAnswer(question.id, e.target.value)}
              placeholder="Nhập đáp án..."
              className="w-full p-2.5 sm:p-3 rounded-lg border border-slate-200 dark:border-slate-700 dark:bg-slate-700 dark:text-white focus:border-teal-500 focus:ring-2 focus:ring-teal-200 dark:focus:ring-teal-900 outline-none transition-all text-sm sm:text-base"
            />
          </div>
        )}

        {question.question_type === 'essay' && (
          <p className="ml-0 sm:ml-10 flex items-start gap-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-100">
            <NotebookPen className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Bạn làm câu này ra giấy. Nộp bài xong, lời giải sẽ hiện ở trang kết quả để bạn tự đối chiếu.</span>
          </p>
        )}
      </div>
    )
  }

  const renderPart = (questions: Question[], partNumber: number, partTitle: string, startIndex: number) => {
    if (questions.length === 0) return null

    return (
      <div className={currentPart === partNumber ? 'block' : 'hidden'}>
        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-800 dark:text-white mb-2">{partTitle}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{questions.length} câu hỏi</p>
        </div>
        {questions.map((q, idx) => renderQuestion(q, startIndex + idx + 1))}
      </div>
    )
  }

  return (
    <MathProvider>
      <div className="min-h-screen bg-slate-100 dark:bg-slate-900 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] lg:pb-0">
        {/* Header */}
        <div className="sticky top-0 z-30 bg-slate-100/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-300 dark:border-slate-700 px-4 sm:px-6 py-3 sm:py-4">
          <div className="max-w-7xl mx-auto flex items-center justify-between">
            <div>
              <h1 className="font-bold text-slate-800 dark:text-white text-base sm:text-lg line-clamp-1">{examData.examMeta.title}</h1>
              <div className="flex items-center gap-2">
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">{examData.examMeta.subject}</p>
                <span className="px-2 py-0.5 bg-teal-100 dark:bg-teal-900/30 text-teal-700 dark:text-teal-400 text-xs rounded-full font-medium">
                  Ôn tập
                </span>
              </div>
            </div>
            {/* Saving indicator */}
            {savingIndicator && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <div className="w-3 h-3 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
                Đang lưu...
              </div>
            )}
          </div>
        </div>

        {/* Responsive Layout */}
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-6">
          <div className="flex flex-col lg:flex-row gap-4 lg:gap-6">
            {/* Left: Questions */}
            <div className="flex-1 min-w-0">
              {/* Part Navigation */}
              <div className="flex gap-2 mb-4 sm:mb-6 overflow-x-auto pb-2 -mx-1 px-1 scrollbar-hide">
                {examData.part1.length > 0 && (
                  <button
                    onClick={() => setCurrentPart(1)}
                    className={`px-3 sm:px-4 py-2 rounded-lg font-medium transition-all whitespace-nowrap text-sm sm:text-base flex-shrink-0 ${
                      currentPart === 1
                        ? 'bg-teal-600 dark:bg-teal-600 text-white'
                        : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    Phần 1
                  </button>
                )}
                {examData.part2.length > 0 && (
                  <button
                    onClick={() => setCurrentPart(2)}
                    className={`px-3 sm:px-4 py-2 rounded-lg font-medium transition-all whitespace-nowrap text-sm sm:text-base flex-shrink-0 ${
                      currentPart === 2
                        ? 'bg-teal-600 dark:bg-teal-600 text-white'
                        : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    Phần 2
                  </button>
                )}
                {examData.part3.length > 0 && (
                  <button
                    onClick={() => setCurrentPart(3)}
                    className={`px-3 sm:px-4 py-2 rounded-lg font-medium transition-all whitespace-nowrap text-sm sm:text-base flex-shrink-0 ${
                      currentPart === 3
                        ? 'bg-teal-600 dark:bg-teal-600 text-white'
                        : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    Phần 3
                  </button>
                )}
                {essayQuestions.length > 0 && (
                  <button
                    onClick={() => setCurrentPart(4)}
                    className={`px-3 sm:px-4 py-2 rounded-lg font-medium transition-all whitespace-nowrap text-sm sm:text-base flex-shrink-0 ${
                      currentPart === 4
                        ? 'bg-teal-600 dark:bg-teal-600 text-white'
                        : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    Tự luận
                  </button>
                )}
              </div>

              {/* Questions */}
              {renderPart(examData.part1, 1, 'Phần 1: Trắc nghiệm nhiều lựa chọn', 0)}
              {renderPart(examData.part2, 2, 'Phần 2: Đúng / Sai', examData.part1.length)}
              {renderPart(examData.part3, 3, 'Phần 3: Trả lời ngắn', examData.part1.length + examData.part2.length)}
              {renderPart(essayQuestions, 4, 'Phần 4: Tự luận (tự đối chiếu)', totalQuestions)}
            </div>

            {/* Right: Sidebar */}
            <PracticeSidebar
              examTitle={examData.examMeta.title}
              questions={allQuestions}
              essayQuestions={essayQuestions}
              answeredQuestions={getAnsweredQuestionIds()}
              currentQuestionId={currentQuestionId}
              onQuestionClick={handleQuestionClick}
              onSubmit={handleSubmitClick}
              onSaveAndExit={handleSaveAndExit}
              submitting={submitting}
            />
          </div>
        </div>

        {/* Submit Confirmation Modal */}
        <ConfirmModal
          isOpen={showSubmitModal}
          onClose={() => setShowSubmitModal(false)}
          onConfirm={handleSubmit}
          title="Xác nhận nộp bài"
          message={`Bạn đã làm ${getAnsweredQuestionIds().size}/${totalQuestions} câu${
            essayQuestions.length > 0 ? ' (không tính tự luận)' : ''
          }. Bạn có chắc chắn muốn nộp bài? Sau khi nộp bạn sẽ không thể chỉnh sửa.${
            essayQuestions.length > 0 ? ' Lời giải phần tự luận cũng hiện ra sau khi nộp.' : ''
          }`}
          confirmText="Nộp bài"
          cancelText="Tiếp tục làm"
          type="warning"
        />

        {/* Save & Exit Confirmation Modal */}
        <ConfirmModal
          isOpen={showExitModal}
          onClose={() => setShowExitModal(false)}
          onConfirm={handleConfirmExit}
          title="Lưu và thoát"
          message={`Bài làm đã được tự động lưu (${getAnsweredQuestionIds().size}/${totalQuestions} câu). Bạn có thể quay lại làm tiếp bất cứ lúc nào.`}
          confirmText="Thoát"
          cancelText="Tiếp tục làm"
          type="info"
        />

        {/* Error Modal */}
        <ConfirmModal
          isOpen={showErrorModal}
          onClose={() => setShowErrorModal(false)}
          onConfirm={() => setShowErrorModal(false)}
          title="Có lỗi xảy ra"
          message={errorMessage}
          confirmText="Đóng"
          type="danger"
          showCancel={false}
        />
      </div>
    </MathProvider>
  )
}
