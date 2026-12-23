'use client'

/**
 * Số việc đang chờ: bài thi và bài tập tự luận chưa chấm, góp ý chưa xem, đơn đăng ký mới.
 *
 * Một bộ nhớ dùng chung cho chuông ở đầu trang và nhãn số ở thanh bên, nên hai
 * nơi không bao giờ nói hai con số khác nhau và không hỏi server hai lần. Hỏi
 * lại khi chuyển trang, nhiều nhất một lần mỗi phút, chỉ lấy số đếm.
 *
 * `null` = chưa biết hoặc không đọc được. Khi đó không hiện gì: hiện 0 là nói
 * "không còn việc", điều ta không biết.
 */

import { useEffect, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export interface AdminInbox {
  essays: number | null
  homeworkEssays: number | null
  feedbacks: number | null
  enrollments: number | null
}

const EMPTY: AdminInbox = { essays: null, homeworkEssays: null, feedbacks: null, enrollments: null }
const FRESH_MS = 60_000

let snapshot: AdminInbox = EMPTY
let loadedAt = 0
let inflight: Promise<void> | null = null
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

async function load(): Promise<void> {
  const supabase = createClient()
  const [essays, homeworkEssays, feedbacks, enrollments] = await Promise.all([
    supabase.from('exam_attempts').select('id', { count: 'exact', head: true }).eq('grading_status', 'pending_review'),
    // Nộp rồi mà chưa có điểm = còn câu tự luận chờ chấm (20261222).
    supabase.from('homework_attempts').select('id', { count: 'exact', head: true }).eq('status', 'submitted').is('score', null),
    supabase.from('question_feedbacks').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('enrollment_registrations').select('id', { count: 'exact', head: true }).eq('status', 'new'),
  ])
  snapshot = {
    essays: essays.error ? null : essays.count,
    homeworkEssays: homeworkEssays.error ? null : homeworkEssays.count,
    feedbacks: feedbacks.error ? null : feedbacks.count,
    enrollments: enrollments.error ? null : enrollments.count,
  }
  loadedAt = Date.now()
  for (const listener of listeners) listener()
}

export function useAdminInbox(): AdminInbox {
  const pathname = usePathname()
  useEffect(() => {
    if (inflight || Date.now() - loadedAt < FRESH_MS) return
    inflight = load()
      .catch(() => {
        // Mất mạng thì giữ số cũ; lần chuyển trang sau thử lại.
      })
      .finally(() => {
        inflight = null
      })
  }, [pathname])
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => EMPTY
  )
}
