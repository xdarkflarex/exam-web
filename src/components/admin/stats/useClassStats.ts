'use client'

/**
 * Trạng thái của trang Thống kê: tải một lần, sau đó đổi bộ lọc thì tính lại
 * ngay trên máy, không hỏi lại server.
 *
 * Câu trả lời của học sinh là phần nặng nhất nên chỉ tải cho những lượt nằm
 * trong kỳ đang xem (và kỳ liền trước, để so sánh), và nhớ lại theo từng lượt.
 *
 * `applied` tách khỏi bộ lọc đang chọn: khi một kỳ mới cần tải thêm câu trả
 * lời, số cũ được GIỮ NGUYÊN (mờ đi) cho tới khi đủ dữ liệu. Tính ngay thì bài
 * bỏ trắng chưa nhận ra được và điểm trung vị sẽ nhảy hai lần.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  activityBuckets,
  attemptsInWindow,
  examRows,
  finalScores,
  findBlankAttempts,
  hardestQuestions,
  homeworkRows,
  isSubmittedStatus,
  periodWindow,
  scoreDistribution,
  studentRows,
  summarize,
  topicRows,
  typeRows,
  type ModeFilter,
  type PeriodKey,
  type StatsAnswer,
  type StatsAttempt,
  type StatsStudent,
} from '@/lib/analytics/class-stats'
import {
  fetchAnswers,
  fetchQuestionTopics,
  fetchStatsScope,
  type StatsScope,
} from '@/lib/analytics/class-stats-data'

export interface StatsFilters {
  /** `all`, `none` (chưa xếp lớp) hoặc mã lớp. */
  classId: string
  mode: ModeFilter
  period: PeriodKey
}

type Topics = Map<string, { id: string; name: string }>

interface Loaded {
  scope: StatsScope
  answers: Map<string, StatsAnswer[]>
  topics: Topics
  applied: StatsFilters
}

export function studentsOfClass(scope: StatsScope, classId: string): StatsStudent[] {
  if (classId === 'all') return scope.students
  if (classId === 'none') return scope.students.filter((student) => !student.classId)
  return scope.students.filter((student) => student.classId === classId)
}

function select(scope: StatsScope, filters: StatsFilters) {
  const students = studentsOfClass(scope, filters.classId)
  const roster = new Set(students.map((student) => student.id))
  const attempts = scope.attempts.filter(
    (attempt) => roster.has(attempt.studentId) && (filters.mode === 'all' || attempt.mode === filters.mode)
  )
  const windows = periodWindow(filters.period, scope.loadedAt)
  return {
    students,
    attempts,
    current: attemptsInWindow(attempts, windows.current),
    previous: windows.previous ? attemptsInWindow(attempts, windows.previous) : null,
  }
}

function submittedIds(attempts: readonly StatsAttempt[]): string[] {
  return attempts.filter((attempt) => isSubmittedStatus(attempt.status)).map((attempt) => attempt.id)
}

export function useClassStats(filters: StatsFilters) {
  const { classId, mode, period } = filters
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  /** Bản mới nhất cho effect đọc mà không làm effect chạy lại. */
  const latest = useRef<{ refreshKey: number; scope: StatsScope; answers: Map<string, StatsAnswer[]>; topics: Topics } | null>(null)

  useEffect(() => {
    let cancelled = false

    async function run() {
      setError(null)
      setRefreshing(true)
      try {
        // Bấm "Tải lại" thì bỏ hết, đọc từ đầu.
        const known = latest.current?.refreshKey === refreshKey ? latest.current : null
        const scope = known?.scope ?? (await fetchStatsScope({ homework: true }))
        const answers = new Map(known?.answers)
        const topics: Topics = new Map(known?.topics)
        const next: StatsFilters = { classId, mode, period }

        const { current, previous } = select(scope, next)
        const missing = submittedIds([...current, ...(previous ?? [])]).filter((id) => !answers.has(id))
        if (missing.length > 0) {
          for (const id of missing) answers.set(id, [])
          for (const answer of await fetchAnswers(missing)) answers.get(answer.attemptId)?.push(answer)
        }

        const questionIds = new Set<string>()
        for (const id of submittedIds(current)) {
          for (const answer of answers.get(id) ?? []) if (!topics.has(answer.questionId)) questionIds.add(answer.questionId)
        }
        if (questionIds.size > 0) {
          for (const [id, topic] of await fetchQuestionTopics([...questionIds])) topics.set(id, topic)
        }

        if (cancelled) return
        latest.current = { refreshKey, scope, answers, topics }
        setLoaded({ scope, answers, topics, applied: next })
      } catch (reason) {
        if (cancelled) return
        setError(reason instanceof Error ? reason.message : 'Không tải được số liệu.')
      } finally {
        if (!cancelled) setRefreshing(false)
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [classId, mode, period, refreshKey])

  const reload = useCallback(() => setRefreshKey((key) => key + 1), [])

  const view = useMemo(() => {
    if (!loaded) return null
    const { scope, answers: cache, topics, applied } = loaded
    const { students, attempts, current, previous } = select(scope, applied)
    const collect = (list: readonly StatsAttempt[]) => submittedIds(list).flatMap((id) => cache.get(id) ?? [])

    const answers = collect(current)
    const blank = findBlankAttempts(current, answers)
    const previousBlank = previous ? findBlankAttempts(previous, collect(previous)) : null
    const studentOfAttempt = new Map(current.map((attempt) => [attempt.id, attempt.studentId]))
    const scores = finalScores(current, blank)

    return {
      filters: applied,
      students,
      summary: summarize(students, current, blank),
      previousSummary: previous && previousBlank ? summarize(students, previous, previousBlank) : null,
      buckets: activityBuckets(current, blank, applied.period, scope.loadedAt),
      bins: scoreDistribution(scores),
      types: typeRows(answers, blank),
      topics: topicRows(answers, blank, studentOfAttempt, topics),
      hardQuestions: hardestQuestions(answers, blank, current),
      studentRows: studentRows(students, current, attempts, blank),
      examRows: examRows(scope.exams, current, blank),
      /** Việc chờ duyệt không phụ thuộc kỳ đang xem: bài cũ càng phải thấy. */
      pending: attempts
        .filter((attempt) => isSubmittedStatus(attempt.status) && attempt.gradingStatus === 'pending_review')
        .sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? '')),
      homework: scope.homework
        ? homeworkRows(
            scope.homework.assignments,
            scope.homework.recipients,
            scope.homework.attempts,
            students,
            scope.loadedAt
          )
        : null,
    }
  }, [loaded])

  return {
    scope: loaded?.scope ?? null,
    view,
    error,
    /** Đang giữ số cũ trong lúc tải số mới. */
    stale: refreshing && loaded !== null,
    loading: refreshing && loaded === null,
    reload,
  }
}

export type StatsView = NonNullable<ReturnType<typeof useClassStats>['view']>
