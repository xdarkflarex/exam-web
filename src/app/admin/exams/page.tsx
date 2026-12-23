'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { FileText, Clock, Users, CheckCircle, Plus, Search, Filter, ChevronRight, Globe, Lock, Loader2 } from 'lucide-react'
import { AdminHeader } from '@/components/admin'
import ConfirmModal from '@/components/ConfirmModal'
import { isPracticeExam } from '@/lib/exam/exam-schedule'

interface Exam {
  id: string
  title: string
  subject: string
  duration: number
  is_published: boolean
  created_at: string
  grade: number | null
  exam_mode: string | null
  /** 20261210: Công khai (mọi tài khoản) hay Riêng (chỉ gói Đầy đủ). */
  is_public: boolean
  attempt_count?: number
  question_count?: number
}

export default function AdminExamsPage() {
  const router = useRouter()
  const supabase = createClient()
  
  const [exams, setExams] = useState<Exam[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [filterStatus, setFilterStatus] = useState<'all' | 'published' | 'draft'>('all')
  const [filterGrade, setFilterGrade] = useState<'all' | '10' | '11' | '12'>('all')
  const [filterMode, setFilterMode] = useState<'all' | 'practice' | 'simulation'>('all')
  const [filterAudience, setFilterAudience] = useState<'all' | 'public' | 'private'>('all')
  /* CHỌN HÀNG LOẠT (20261210). Sau migration mọi đề thành Riêng; thầy phải mở
     Công khai cả loạt đề mang tên trường một lúc, không phải mở từng đề. */
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkSaving, setBulkSaving] = useState(false)
  const [bulkMessage, setBulkMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [confirmPublicOpen, setConfirmPublicOpen] = useState(false)

  useEffect(() => {
    fetchExams()
  }, [])

  const fetchExams = async () => {
    try {
      const { data: examsData, error: examsError } = await supabase
        .from('exams')
        .select(`
          id,
          title,
          subject,
          duration,
          is_published,
          created_at,
          grade,
          exam_mode,
          is_public
        `)
        .in('exam_mode', ['practice', 'simulation'])
        .order('created_at', { ascending: false })

      if (examsError) {
        console.error('Fetch exams error:', examsError)
        setLoading(false)
        return
      }

      const examsWithCounts = await Promise.all(
        (examsData || []).map(async (exam) => {
          const [attemptResult, questionResult] = await Promise.all([
            supabase
              .from('exam_attempts')
              .select('*', { count: 'exact', head: true })
              .eq('exam_id', exam.id),
            supabase
              .from('exam_questions')
              .select('*', { count: 'exact', head: true })
              .eq('exam_id', exam.id)
          ])

          return {
            ...exam,
            attempt_count: attemptResult.count || 0,
            question_count: questionResult.count || 0
          }
        })
      )

      setExams(examsWithCounts)
      setLoading(false)
    } catch (err) {
      console.error('Unexpected error:', err)
      setLoading(false)
    }
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    })
  }

  const filteredExams = exams.filter(exam => {
    const matchesSearch = exam.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         exam.subject.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesFilter = filterStatus === 'all' || 
                         (filterStatus === 'published' && exam.is_published) ||
                         (filterStatus === 'draft' && !exam.is_published)
    const matchesGrade = filterGrade === 'all' || exam.grade === parseInt(filterGrade)
    const matchesMode = filterMode === 'all' || exam.exam_mode === filterMode
    const matchesAudience = filterAudience === 'all' ||
                         (filterAudience === 'public' && exam.is_public) ||
                         (filterAudience === 'private' && !exam.is_public)
    return matchesSearch && matchesFilter && matchesGrade && matchesMode && matchesAudience
  })

  const selectedCount = selectedIds.size
  // 20261211: đề ôn tập luôn Riêng (ràng buộc `exams_practice_never_public`).
  // Gửi lẫn một đề ôn tập là database từ chối CẢ lệnh, nên "Mở công khai" chỉ
  // gửi đề thi thử và nói rõ đã bỏ qua bao nhiêu đề ôn tập.
  const selectedPracticeIds = exams
    .filter(exam => selectedIds.has(exam.id) && isPracticeExam(exam.exam_mode))
    .map(exam => exam.id)
  const publicCandidateCount = selectedCount - selectedPracticeIds.length
  const allFilteredSelected =
    filteredExams.length > 0 && filteredExams.every(exam => selectedIds.has(exam.id))

  const toggleSelected = (examId: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(examId)) next.delete(examId)
      else next.add(examId)
      return next
    })
  }

  // "Chọn tất cả" chọn đúng những đề ĐANG HIỆN theo bộ lọc, không phải mọi đề.
  const toggleAllFiltered = () => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (allFilteredSelected) filteredExams.forEach(exam => next.delete(exam.id))
      else filteredExams.forEach(exam => next.add(exam.id))
      return next
    })
  }

  const applyAudience = async (nextPublic: boolean) => {
    const skipped = nextPublic ? selectedPracticeIds : []
    const ids = Array.from(selectedIds).filter(id => !skipped.includes(id))
    if (ids.length === 0 || bulkSaving) return
    const skippedNote = skipped.length > 0 ? ` Bỏ qua ${skipped.length} đề ôn tập: đề ôn tập luôn Riêng.` : ''
    setBulkSaving(true)
    setBulkMessage(null)
    // Không dùng `finally`: React Compiler 1.0 gặp nó là bỏ qua cả component.
    let message: { tone: 'ok' | 'error'; text: string }
    try {
      // `.select('id')`: RLS chặn thì UPDATE không báo lỗi mà chỉ sửa ít dòng hơn.
      const { data, error } = await supabase
        .from('exams')
        .update({ is_public: nextPublic })
        .in('id', ids)
        .select('id')

      if (error) {
        console.error('Bulk audience error:', error)
        message = {
          tone: 'error',
          text: error.message.includes('exams_practice_never_public')
            ? 'Không đổi được: trong số đã chọn có đề ôn tập, mà đề ôn tập luôn Riêng.'
            : 'Không đổi được: ' + error.message,
        }
      } else {
        const changed = new Set((data ?? []).map(row => row.id as string))
        setExams(prev => prev.map(exam => (changed.has(exam.id) ? { ...exam, is_public: nextPublic } : exam)))
        setSelectedIds(new Set(ids.filter(id => !changed.has(id))))
        const label = nextPublic ? 'Đã mở công khai' : 'Đã chuyển về riêng'
        message =
          changed.size === ids.length
            ? { tone: 'ok', text: `${label} ${changed.size} đề.${skippedNote}` }
            : {
                tone: 'error',
                text: `${label} ${changed.size}/${ids.length} đề. Các đề còn lại (vẫn đang chọn) tài khoản này không có quyền sửa.${skippedNote}`,
              }
      }
    } catch (err) {
      console.error('Unexpected error:', err)
      message = { tone: 'error', text: 'Lỗi kết nối' }
    }
    setBulkMessage(message)
    setBulkSaving(false)
  }

  const stats = {
    total: exams.length,
    published: exams.filter(e => e.is_published).length,
    draft: exams.filter(e => !e.is_published).length
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <AdminHeader title="Quản lý đề thi" subtitle={`${exams.length} đề thi trong hệ thống`} />
      
      <div className="p-4 sm:p-6 lg:p-8">
        {/* Stats Summary */}
        <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-6 sm:mb-8 animate-list-stagger">
          <button 
            onClick={() => setFilterStatus('all')}
            className={`p-3 sm:p-4 rounded-xl border transition-all ${
              filterStatus === 'all' 
                ? 'bg-teal-50 dark:bg-teal-900/30 border-teal-200 dark:border-teal-700' 
                : 'bg-slate-50 dark:bg-slate-800 border-slate-100 dark:border-slate-700 hover:border-slate-200 dark:hover:border-slate-600'
            }`}
          >
            <p className="text-lg sm:text-2xl font-bold text-slate-800 dark:text-slate-100">{stats.total}</p>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">Tổng số đề</p>
          </button>
          <button 
            onClick={() => setFilterStatus('published')}
            className={`p-3 sm:p-4 rounded-xl border transition-all ${
              filterStatus === 'published' 
                ? 'bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-700' 
                : 'bg-slate-50 dark:bg-slate-800 border-slate-100 dark:border-slate-700 hover:border-slate-200 dark:hover:border-slate-600'
            }`}
          >
            <p className="text-lg sm:text-2xl font-bold text-green-600 dark:text-green-400">{stats.published}</p>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">Đang mở</p>
          </button>
          <button 
            onClick={() => setFilterStatus('draft')}
            className={`p-3 sm:p-4 rounded-xl border transition-all ${
              filterStatus === 'draft' 
                ? 'bg-amber-50 dark:bg-amber-900/30 border-amber-200 dark:border-amber-700' 
                : 'bg-slate-50 dark:bg-slate-800 border-slate-100 dark:border-slate-700 hover:border-slate-200 dark:hover:border-slate-600'
            }`}
          >
            <p className="text-lg sm:text-2xl font-bold text-amber-600 dark:text-amber-400">{stats.draft}</p>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">Bản nháp</p>
          </button>
        </div>

        {/* Grade & Mode Filters */}
        <div className="flex flex-wrap gap-2 mb-4">
          <div className="flex gap-1">
            {(['all', '10', '11', '12'] as const).map(g => (
              <button
                key={g}
                onClick={() => setFilterGrade(g)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  filterGrade === g
                    ? 'bg-teal-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {g === 'all' ? 'Tất cả lớp' : `Lớp ${g}`}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {(['all', 'simulation', 'practice'] as const).map(m => (
              <button
                key={m}
                onClick={() => setFilterMode(m)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  filterMode === m
                    ? 'bg-teal-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {m === 'all' ? 'Tất cả loại' : m === 'simulation' ? 'Đề thi' : 'Chỉ ôn tập'}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {(['all', 'public', 'private'] as const).map(a => (
              <button
                key={a}
                onClick={() => setFilterAudience(a)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  filterAudience === a
                    ? 'bg-teal-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {a === 'all' ? 'Công khai và Riêng' : a === 'public' ? 'Công khai' : 'Riêng'}
              </button>
            ))}
          </div>
        </div>

        {/* Actions Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4 mb-6">
          <div className="flex items-center gap-4 flex-1">
            {/* Search */}
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Tìm kiếm đề thi..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full sm:w-64 lg:w-80 pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
              />
            </div>
          </div>
          
          <button
            onClick={() => router.push('/admin/exams/create')}
            className="flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 bg-teal-600 dark:bg-teal-500 text-white rounded-xl font-medium hover:bg-teal-700 dark:hover:bg-teal-600 btn-action"
          >
            <Plus className="w-5 h-5" />
            <span className="hidden xs:inline">Tạo đề mới</span>
            <span className="xs:hidden">Tạo mới</span>
          </button>
        </div>

        {/* Loading State */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="flex flex-col items-center gap-4">
              <div className="w-8 h-8 border-2 border-teal-600 border-t-transparent rounded-full animate-spin"></div>
              <p className="text-slate-500 dark:text-slate-400">Đang tải danh sách...</p>
            </div>
          </div>
        ) : filteredExams.length === 0 ? (
          <div className="bg-slate-50 dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 p-8 sm:p-12 text-center">
            <div className="w-16 h-16 bg-slate-100 dark:bg-slate-700 rounded-full flex items-center justify-center mx-auto mb-4">
              <FileText className="w-8 h-8 text-slate-400 dark:text-slate-500" />
            </div>
            <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-100 mb-2">
              {searchTerm ? 'Không tìm thấy đề thi' : 'Chưa có đề thi nào'}
            </h3>
            <p className="text-slate-500 dark:text-slate-400 mb-6">
              {searchTerm ? 'Thử tìm kiếm với từ khóa khác' : 'Bắt đầu tạo đề thi đầu tiên của bạn'}
            </p>
            {!searchTerm && (
              <button
                onClick={() => router.push('/admin/exams/create')}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-teal-600 dark:bg-teal-500 text-white rounded-xl font-medium hover:bg-teal-700 dark:hover:bg-teal-600 transition-colors"
              >
                <Plus className="w-5 h-5" />
                Tạo đề mới
              </button>
            )}
          </div>
        ) : (
          <>
          {/* Thanh chọn hàng loạt: Công khai / Riêng (20261210). */}
          <div className="mb-3 flex flex-col gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={allFilteredSelected}
                onChange={toggleAllFiltered}
                className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              Chọn tất cả {filteredExams.length} đề đang hiện
              {selectedCount > 0 && (
                <span className="text-slate-500 dark:text-slate-400">· đã chọn {selectedCount}</span>
              )}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={publicCandidateCount === 0 || bulkSaving}
                onClick={() => setConfirmPublicOpen(true)}
                className="flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {bulkSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
                Mở công khai
              </button>
              <button
                type="button"
                disabled={selectedCount === 0 || bulkSaving}
                onClick={() => applyAudience(false)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Lock className="h-3.5 w-3.5" />
                Chuyển về riêng
              </button>
              {selectedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Bỏ chọn
                </button>
              )}
            </div>
          </div>
          {selectedPracticeIds.length > 0 && (
            <p className="mb-3 text-xs text-amber-700 dark:text-amber-300">
              {selectedPracticeIds.length} đề ôn tập đang chọn sẽ được bỏ qua khi mở công khai: đề ôn tập luôn Riêng
              (không đồng hồ, không giới hạn lượt).
            </p>
          )}
          {bulkMessage && (
            <p
              role="status"
              className={`mb-3 text-sm ${
                bulkMessage.tone === 'ok' ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'
              }`}
            >
              {bulkMessage.text}
            </p>
          )}
          <div className="space-y-3 animate-list-stagger">
            {filteredExams.map((exam) => (
              <div
                key={exam.id}
                onClick={() => router.push(`/admin/exams/${exam.id}`)}
                className="bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-100 dark:border-slate-700 p-4 sm:p-5 hover:shadow-md hover:border-teal-200 dark:hover:border-teal-600 transition-all cursor-pointer group"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-3 sm:gap-4">
                    {/* Ô chọn nằm trong thẻ bấm-để-mở: chặn sự kiện để tích chọn
                        không mở luôn trang đề. */}
                    <label
                      onClick={(e) => e.stopPropagation()}
                      className="flex h-10 sm:h-12 cursor-pointer items-center pr-1"
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.has(exam.id)}
                        onChange={() => toggleSelected(exam.id)}
                        aria-label={`Chọn đề ${exam.title}`}
                        className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                      />
                    </label>
                    <div className="w-10 h-10 sm:w-12 sm:h-12 bg-teal-50 dark:bg-teal-900/30 rounded-xl flex items-center justify-center flex-shrink-0">
                      <FileText className="w-5 h-5 sm:w-6 sm:h-6 text-teal-600 dark:text-teal-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-slate-800 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-400 transition-colors text-sm sm:text-base truncate">
                        {exam.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 sm:gap-4 mt-1 sm:mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                        <span className="truncate">{exam.subject}</span>
                        {exam.grade && (
                          <span className="px-1.5 py-0.5 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 rounded text-xs font-medium">
                            Lớp {exam.grade}
                          </span>
                        )}
                        <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${
                          exam.exam_mode === 'practice'
                            ? 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400'
                            : 'bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-400'
                        }`}>
                          {exam.exam_mode === 'practice' ? 'Chỉ ôn tập' : 'Đề thi'}
                        </span>
                        <span className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium ${
                          exam.is_public
                            ? 'bg-sky-50 dark:bg-sky-900/30 text-sky-700 dark:text-sky-400'
                            : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}>
                          {exam.is_public ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                          {exam.is_public ? 'Công khai' : 'Riêng'}
                        </span>
                        <span className="flex items-center gap-1">
                          <FileText className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                          {exam.question_count} câu
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                          {exam.duration}p
                        </span>
                        <span className="hidden sm:flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" />
                          {exam.attempt_count} lượt
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-4 pl-0 sm:pl-4">
                    <span className={`px-2 sm:px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1 sm:gap-1.5 ${
                      exam.is_published 
                        ? 'bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400' 
                        : 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${
                        exam.is_published ? 'bg-green-500' : 'bg-amber-500'
                      }`}></span>
                      {exam.is_published ? 'Mở' : 'Nháp'}
                    </span>
                    <span className="text-xs sm:text-sm text-slate-400 dark:text-slate-500">{formatDate(exam.created_at)}</span>
                    <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5 text-slate-300 dark:text-slate-600 group-hover:text-teal-500 dark:group-hover:text-teal-400 transition-colors flex-shrink-0" />
                  </div>
                </div>
              </div>
            ))}
          </div>
          </>
        )}
      </div>

      <ConfirmModal
        isOpen={confirmPublicOpen}
        onClose={() => setConfirmPublicOpen(false)}
        onConfirm={() => {
          setConfirmPublicOpen(false)
          void applyAudience(true)
        }}
        title={`Mở công khai ${publicCandidateCount} đề thi thử?`}
        message={
          'Mọi tài khoản sẽ làm được các đề này, kể cả em vừa tự đăng ký, và đề đã xuất bản hiện ở trang chủ cho cả khách chưa đăng nhập. Chỉ nên mở đề thi thử mang tên trường; đề thầy tự soạn để Riêng.' +
          (selectedPracticeIds.length > 0
            ? ` ${selectedPracticeIds.length} đề ôn tập đang chọn sẽ được bỏ qua: đề ôn tập luôn Riêng.`
            : '')
        }
        confirmText="Mở công khai"
        type="warning"
      />
    </div>
  )
}
