'use client'

/**
 * Kết quả ôn tập theo đúng thứ tự giáo viên nghĩ: chọn LỚP → chọn ĐỀ → em nào
 * đã nộp, được bao nhiêu điểm, em nào đang làm dở, em nào chưa làm.
 *
 * Bản trước để lớp là một ô lọc phụ mặc định "Tất cả lớp", nên vừa mở trang đã
 * không thấy em chưa làm, điểm nằm trong dòng chữ nhỏ, và bảng 700px bị cắt
 * mất cột "Xem bài" ở màn laptop. Bản này đưa lớp lên làm bước 1, thẻ đề mang
 * tiến độ của chính lớp đó, và điểm là con số to nhất mỗi dòng.
 *
 * Lựa chọn nằm trên URL (`?lop=…&de=…`) để F5, nút Back và link gửi cho đồng
 * nghiệp mở đúng lớp, đúng đề; lớp gần nhất còn được nhớ trong trình duyệt.
 *
 * Phần tính nằm ở `src/lib/analytics/practice-results.ts` (có test); phần đọc
 * database ở `practice-results-data.ts` (có phân trang qua giới hạn 1000 dòng).
 * Trang này chỉ chọn và vẽ.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { AlertTriangle, BookOpenCheck, Loader2, MousePointerClick, RefreshCw } from 'lucide-react'
import { AdminHeader } from '@/components/admin'
import ClassPicker, { type ClassOption } from '@/components/admin/practice-results/ClassPicker'
import ExamPicker, { type ExamChoice } from '@/components/admin/practice-results/ExamPicker'
import ExamResults from '@/components/admin/practice-results/ExamResults'
import StepHeading from '@/components/admin/practice-results/StepHeading'
import {
  SCOPE_PARAM_ALL,
  SCOPE_PARAM_UNASSIGNED,
  arrangeExamsForScope,
  isInScope,
  lastActivityByExam,
  parseScopeParam,
  rosterRows,
  rosterStats,
  scopeToParam,
  summarizeExamAttempts,
  type ClassScope,
  type PracticeAttemptRow,
  type RosterStats,
  type StudentRowInput,
} from '@/lib/analytics/practice-results'
import {
  fetchPracticeResultsData,
  type PracticeExam,
  type PracticeResultsData,
  type PracticeStudent,
} from '@/lib/analytics/practice-results-data'

const SCOPE_STORAGE_KEY = 'admin:practice-results:lop'

function readStoredScope(): string | null {
  try {
    return window.localStorage.getItem(SCOPE_STORAGE_KEY)
  } catch {
    return null
  }
}

function storeScope(value: string) {
  try {
    window.localStorage.setItem(SCOPE_STORAGE_KEY, value)
  } catch {
    // Chế độ ẩn danh/chặn lưu trữ: chỉ mất phần "nhớ lớp", trang vẫn chạy.
  }
}

/** Ghi lựa chọn lên URL mà không điều hướng. Next đồng bộ `history.replaceState` với router. */
function writeSelectionToUrl(scopeParam: string | null, examId: string | null) {
  const params = new URLSearchParams(window.location.search)
  if (scopeParam) params.set('lop', scopeParam)
  else params.delete('lop')
  if (examId) params.set('de', examId)
  else params.delete('de')
  const query = params.toString()
  window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`)
}

function studentName(student: PracticeStudent): string {
  return student.full_name || student.email || 'Không rõ tên'
}

export default function PracticeResultsPage() {
  const [data, setData] = useState<PracticeResultsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  /** Giá trị thô của `?lop=`; kiểm lại với danh sách lớp mỗi lần vẽ. */
  const [scopeParam, setScopeParam] = useState<string | null>(null)
  /** Đề người dùng đã chọn; `null` = để trang chọn đề có hoạt động gần nhất. */
  const [chosenExamId, setChosenExamId] = useState<string | null>(null)
  const restoredSelection = useRef(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const next = await fetchPracticeResultsData()
      setData(next)
      // Lần tải đầu: khôi phục lựa chọn từ URL, không có thì lấy lớp xem lần trước.
      if (!restoredSelection.current) {
        restoredSelection.current = true
        const params = new URLSearchParams(window.location.search)
        setScopeParam(params.get('lop') ?? readStoredScope())
        setChosenExamId(params.get('de'))
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Không tải được dữ liệu.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const studentById = useMemo(
    () => new Map((data?.students ?? []).map((student) => [student.id, student])),
    [data]
  )
  const classById = useMemo(
    () => new Map((data?.classes ?? []).map((classRow) => [classRow.id, classRow])),
    [data]
  )

  // Lớp khối cao lên trước (12 → 10), cùng khối thì theo tên có số: 12A2 trước 12A10.
  const classes = useMemo(
    () =>
      [...(data?.classes ?? [])].sort(
        (a, b) => (b.grade ?? 0) - (a.grade ?? 0) || a.name.localeCompare(b.name, 'vi', { numeric: true })
      ),
    [data]
  )

  const scope: ClassScope | null = useMemo(() => {
    if (!data) return null
    const parsed = parseScopeParam(scopeParam, new Set(classes.map((classRow) => classRow.id)))
    if (parsed) return parsed
    // Chỉ một lớp thì chọn luôn; không đọc được lớp nào thì xem tất cả.
    if (classes.length === 1) return { kind: 'class', classId: classes[0].id }
    if (classes.length === 0) return { kind: 'all' }
    return null
  }, [data, scopeParam, classes])

  const classOptions: ClassOption[] = useMemo(() => {
    const students = data?.students ?? []
    const count = (classId: string | null) => students.filter((student) => (student.class_id ?? null) === classId).length
    const options: ClassOption[] = classes.map((classRow) => ({
      value: classRow.id,
      label: classRow.name,
      count: count(classRow.id),
    }))
    const unassigned = students.filter((student) => !student.class_id || !classById.has(student.class_id)).length
    if (unassigned > 0) options.push({ value: SCOPE_PARAM_UNASSIGNED, label: 'Chưa xếp lớp', count: unassigned })
    options.push({ value: SCOPE_PARAM_ALL, label: 'Tất cả lớp', count: students.length })
    return options
  }, [data, classes, classById])

  /** Lớp của một em theo phạm vi: lớp không còn trong danh sách coi như chưa xếp lớp. */
  const classIdOf = useCallback(
    (student: PracticeStudent | undefined) =>
      student?.class_id && classById.has(student.class_id) ? student.class_id : null,
    [classById]
  )

  const roster = useMemo(() => {
    if (!data || !scope) return []
    return data.students
      .filter((student) => isInScope(classIdOf(student), scope))
      .map((student) => ({ id: student.id, name: studentName(student) }))
  }, [data, scope, classIdOf])

  // Lượt làm của các em trong phạm vi. "Tất cả lớp" giữ cả lượt của em không đọc
  // được hồ sơ — bỏ đi là làm bài nộp biến mất khỏi trang.
  const scopedAttempts: PracticeAttemptRow[] = useMemo(() => {
    if (!data || !scope) return []
    if (scope.kind === 'all') return data.attempts
    return data.attempts.filter((attempt) => {
      const student = studentById.get(attempt.student_id)
      return Boolean(student) && isInScope(classIdOf(student), scope)
    })
  }, [data, scope, studentById, classIdOf])

  // Mỗi đề: từng em trong phạm vi một dòng, và tổng hợp cho thẻ đề.
  const perExam = useMemo(() => {
    const byExam = new Map<string, PracticeAttemptRow[]>()
    for (const attempt of scopedAttempts) {
      const list = byExam.get(attempt.exam_id) ?? []
      list.push(attempt)
      byExam.set(attempt.exam_id, list)
    }
    const result = new Map<string, { rows: StudentRowInput[]; stats: RosterStats }>()
    for (const exam of data?.exams ?? []) {
      const summaries = summarizeExamAttempts(exam.id, byExam.get(exam.id) ?? [], data?.answeredCounts)
      const rows = rosterRows(roster, summaries)
      result.set(exam.id, { rows, stats: rosterStats(rows) })
    }
    return result
  }, [data, scopedAttempts, roster])

  const scopeGrade = scope?.kind === 'class' ? classById.get(scope.classId)?.grade ?? null : null

  const { primary, others } = useMemo(() => {
    const toChoice = (exam: PracticeExam): ExamChoice => ({
      id: exam.id,
      title: exam.title,
      grade: exam.grade,
      isPublished: exam.is_published,
      stats: perExam.get(exam.id)?.stats ?? rosterStats([]),
    })
    const arranged = arrangeExamsForScope(data?.exams ?? [], scopeGrade, lastActivityByExam(scopedAttempts))
    return { primary: arranged.primary.map(toChoice), others: arranged.others.map(toChoice) }
  }, [data, scopeGrade, scopedAttempts, perExam])

  const activeExamId =
    chosenExamId && data?.exams.some((exam) => exam.id === chosenExamId) ? chosenExamId : primary[0]?.id ?? null
  const activeExam = data?.exams.find((exam) => exam.id === activeExamId) ?? null
  const activeResult = activeExamId ? perExam.get(activeExamId) ?? null : null

  const scopeLabel =
    scope?.kind === 'class'
      ? `Lớp ${classById.get(scope.classId)?.name ?? ''}`
      : scope?.kind === 'unassigned'
        ? 'Học sinh chưa xếp lớp'
        : 'Tất cả lớp'

  function chooseScope(value: string) {
    setScopeParam(value)
    storeScope(value)
    writeSelectionToUrl(value, chosenExamId)
  }

  function chooseExam(examId: string) {
    setChosenExamId(examId)
    writeSelectionToUrl(scope ? scopeToParam(scope) : scopeParam, examId)
  }

  const classLabelOf = useCallback(
    (studentId: string) => {
      const classId = classIdOf(studentById.get(studentId))
      return (classId && classById.get(classId)?.name) || 'Chưa xếp lớp'
    },
    [classIdOf, studentById, classById]
  )
  const searchTextOf = useCallback((studentId: string) => studentById.get(studentId)?.email ?? '', [studentById])

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-900">
      <AdminHeader title="Kết quả ôn tập" subtitle="Chọn lớp, chọn đề — xem em nào đã làm và được bao nhiêu điểm" />

      <div className="space-y-6 p-4 sm:p-6 lg:p-8">
        {loading && !data ? (
          <div className="flex items-center justify-center gap-3 py-24 text-slate-600 dark:text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            Đang tải kết quả ôn tập…
          </div>
        ) : error && !data ? (
          <ErrorNotice message={error} onRetry={() => void load()} />
        ) : !data || data.exams.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-800">
            <BookOpenCheck className="mx-auto mb-3 h-10 w-10 text-slate-400" aria-hidden="true" />
            <p className="font-semibold text-slate-700 dark:text-slate-200">Chưa có đề ôn tập nào</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Tạo đề và chọn loại &ldquo;Ôn tập&rdquo; ở{' '}
              <Link href="/admin/exams" className="font-semibold text-teal-700 underline dark:text-teal-300">
                Đề thi
              </Link>
              .
            </p>
          </div>
        ) : (
          <>
            {error && <ErrorNotice message={error} onRetry={() => void load()} />}
            {data.warnings.map((warning) => (
              <div
                key={warning}
                className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>{warning}</p>
              </div>
            ))}

            <section
              aria-labelledby="buoc-chon-lop"
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <StepHeading step={1} id="buoc-chon-lop">
                  Chọn lớp
                </StepHeading>
                <button
                  type="button"
                  onClick={() => void load()}
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 disabled:opacity-60 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700 dark:focus-visible:ring-teal-400"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Làm mới
                </button>
              </div>
              <ClassPicker
                options={classOptions}
                value={scope ? scopeToParam(scope) : null}
                onChange={chooseScope}
                labelledBy="buoc-chon-lop"
              />
            </section>

            {!scope ? (
              <Prompt>Chọn một lớp ở bước 1 để xem các đề ôn tập và kết quả của lớp đó.</Prompt>
            ) : (
              // Tải lại thì giữ nguyên khung, chỉ làm mờ — không nháy khung trống.
              <div
                className={`grid gap-6 transition-opacity xl:grid-cols-[300px_minmax(0,1fr)] ${loading ? 'opacity-60' : ''}`}
                aria-busy={loading}
              >
                <section aria-labelledby="buoc-chon-de" className="min-w-0 space-y-3">
                  <StepHeading step={2} id="buoc-chon-de" hint="Đề có bài nộp gần đây xếp trước">
                    Chọn đề ôn tập
                  </StepHeading>
                  <ExamPicker
                    primary={primary}
                    others={others}
                    selectedId={activeExamId}
                    onSelect={chooseExam}
                    labelledBy="buoc-chon-de"
                    emptyText={
                      scopeGrade ? `Chưa có đề ôn tập nào cho khối ${scopeGrade}.` : 'Chưa có đề ôn tập nào.'
                    }
                  />
                </section>

                <section aria-labelledby="buoc-ket-qua" className="min-w-0">
                  {activeExam && activeResult ? (
                    <ExamResults
                      examId={activeExam.id}
                      scopeKey={scopeToParam(scope)}
                      title={activeExam.title}
                      grade={activeExam.grade}
                      scopeLabel={scopeLabel}
                      rows={activeResult.rows}
                      stats={activeResult.stats}
                      showClass={scope.kind === 'all'}
                      classLabelOf={classLabelOf}
                      searchTextOf={searchTextOf}
                    />
                  ) : (
                    <>
                      <h2 id="buoc-ket-qua" className="sr-only">
                        Kết quả
                      </h2>
                      <Prompt>Chọn một đề ôn tập ở bước 2 để xem từng em đã làm ra sao.</Prompt>
                    </>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function Prompt({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white/60 px-5 py-8 text-sm text-slate-600 dark:border-slate-600 dark:bg-slate-800/40 dark:text-slate-300">
      <MousePointerClick className="h-5 w-5 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />
      <p>{children}</p>
    </div>
  )
}

function ErrorNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div>
        <p>Không tải được dữ liệu: {message}</p>
        <button type="button" onClick={onRetry} className="mt-2 font-semibold underline">
          Thử lại
        </button>
      </div>
    </div>
  )
}
