'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import PageLoader from '@/components/fragma/PageLoader'
import { getOrCreateHomeworkAttempt } from '@/lib/homework/actions'

export default function HomeworkPreparePage() {
  const params = useParams()
  const router = useRouter()
  const assignmentId = params.examId as string
  const supabase = createClient()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (assignmentId) prepare()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignmentId])

  const prepare = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push('/login')
        return
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('class_id')
        .eq('id', user.id)
        .single()

      const recipientFilter = profile?.class_id
        ? `student_id.eq.${user.id},class_id.eq.${profile.class_id}`
        : `student_id.eq.${user.id}`
      const { data: recipient } = await supabase
        .from('homework_assignment_recipients')
        .select('id')
        .eq('assignment_id', assignmentId)
        .or(recipientFilter)
        .limit(1)
        .maybeSingle()
      const { data: assignment } = await supabase
        .from('homework_assignments')
        .select('id, status, homeworks!inner(is_published)')
        .eq('id', assignmentId)
        .eq('status', 'published')
        .eq('homeworks.is_published', true)
        .maybeSingle()

      if (!recipient || !assignment) {
        setError('Không tìm thấy bài tập')
        return
      }

      const attemptId = await getOrCreateHomeworkAttempt(assignmentId, user.id)
      router.replace(`/homework/${attemptId}`)
    } catch (err) {
      console.error('prepare homework', err)
      setError('Lỗi kết nối')
    }
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-900">
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl p-8 max-w-md text-center">
          <h1 className="text-xl font-bold text-slate-800 dark:text-white mb-2">Lỗi</h1>
          <p className="text-slate-500 dark:text-slate-400 mb-4">{error}</p>
          <button
            onClick={() => router.push('/student/homework')}
            className="px-4 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 transition-colors"
          >
            Quay lại
          </button>
        </div>
      </div>
    )
  }

  return (
    <PageLoader label="Đang mở bài tập..." className="min-h-screen bg-slate-100 dark:bg-slate-900" />
  )
}
