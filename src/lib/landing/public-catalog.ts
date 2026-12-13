import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { CatalogExam } from './exam-catalog'

/**
 * Đọc danh mục đề CÔNG KHAI bằng vai trò `anon` — dùng chung cho trang chủ (`/`)
 * và kho đề (`/de-thi`). Tách khỏi `src/app/page.tsx` ngày 2026-12-14 khi có
 * trang thứ hai cần đúng câu truy vấn này: hai bản chép là hai chỗ để lệch nhau
 * về cột được đọc, mà lệch cột với `anon` là khối đề biến mất im lặng.
 *
 * Từ `20261210` policy `anon_read_published_exam_catalog` chỉ trả đề
 * `is_published AND is_public AND exam_mode IN (simulation, practice)`. Tức là
 * ai mở hai trang này — có tài khoản hay không — cũng chỉ thấy đề Công khai,
 * đúng như thầy chốt: đề tự soạn là Riêng, không lên trang công khai.
 *
 * Chỉ dùng ở Server Component; không có session, không đọc cookie.
 */
export function createPublicSupabaseClient(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: {
        fetch: (url: RequestInfo | URL, options?: RequestInit) =>
          fetch(url, { ...options, cache: 'no-store' }),
      },
    }
  )
}

/**
 * Danh mục đề công khai.
 *
 * HAI ĐIỀU PHẢI NHỚ KHI SỬA CÂU SELECT NÀY:
 *
 * 1. `anon` chỉ được cấp vài CỘT của `exams` (`20260722:3339`), và grant theo
 *    cột của Postgres từ chối **cả câu** khi chạm cột chưa cấp. Thêm `grade`
 *    mà chưa nạp `20261027_landing_exam_catalog.sql` là khối đề biến mất sạch
 *    khỏi trang chủ với mọi khách, im lặng. Vì vậy có hai câu: câu đầy đủ, và
 *    câu rút gọn chạy khi câu đầy đủ bị từ chối.
 * 2. Đếm số câu hỏi tách ra (`withQuestionCounts`) và chỉ chạy cho những đề
 *    THỰC SỰ hiện lên.
 *
 * Trả `classified: false` khi chưa đọc được `grade`; giao diện tự ẩn phần lọc
 * theo lớp thay vì hiện một bộ lọc không lọc được gì.
 */
export async function getPublishedExamCatalog(poolSize: number = 60): Promise<{
  exams: CatalogExam[]
  classified: boolean
}> {
  const supabase = createPublicSupabaseClient()

  const query = (columns: string) =>
    supabase
      .from('exams')
      .select(columns)
      .eq('is_published', true)
      .in('exam_mode', ['simulation', 'practice'])
      .order('created_at', { ascending: false })
      .limit(poolSize)

  try {
    const full = await query('id, title, subject, duration, exam_mode, grade, description')
    if (!full.error && full.data) {
      return { exams: full.data as unknown as CatalogExam[], classified: true }
    }

    const lite = await query('id, title, subject, duration, exam_mode')
    return { exams: (lite.data || []) as unknown as CatalogExam[], classified: false }
  } catch (error) {
    console.error('Error fetching exam catalog:', error)
    return { exams: [], classified: false }
  }
}

/**
 * Bổ sung số câu hỏi cho đúng những đề sắp hiện.
 *
 * Đếm bằng `count: 'exact', head: true` nên không tải nội dung câu hỏi nào về.
 * Nếu `anon` không đọc được `exam_questions` (RLS) thì count = 0 và card ẩn
 * dòng đó — không hiện số bịa.
 */
export async function withQuestionCounts(exams: CatalogExam[]): Promise<CatalogExam[]> {
  if (exams.length === 0) return []
  const supabase = createPublicSupabaseClient()
  return await Promise.all(
    exams.map(async (exam) => {
      try {
        const { count } = await supabase
          .from('exam_questions')
          .select('id', { count: 'exact', head: true })
          .eq('exam_id', exam.id)
        return { ...exam, question_count: count || 0 }
      } catch {
        return { ...exam, question_count: 0 }
      }
    })
  )
}

/**
 * Như `withQuestionCounts` nhưng cho NHIỀU đề (kho đề `/de-thi`): một truy vấn
 * lấy cột `exam_id` của mọi câu thay vì một request mỗi đề.
 *
 * PostgREST cắt ở 1000 dòng và KHÔNG báo (`AGENTS.md` mục 3), mà 30 đề × 22 câu
 * đã là 660 dòng — nên phải phân trang bằng `range`. Trang nào lỗi thì dừng và
 * trả 0 cho MỌI đề, vì đếm thiếu một nửa còn tệ hơn không hiện số (thẻ tự ẩn
 * dòng "n câu" khi bằng 0).
 */
export async function withQuestionCountsBulk(exams: CatalogExam[]): Promise<CatalogExam[]> {
  if (exams.length === 0) return []
  const supabase = createPublicSupabaseClient()
  const ids = exams.map((exam) => exam.id)
  const counts = new Map<string, number>()
  const PAGE = 1000
  const MAX_PAGES = 20

  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      const { data, error } = await supabase
        .from('exam_questions')
        .select('exam_id')
        .in('exam_id', ids)
        .order('id', { ascending: true })
        .range(page * PAGE, page * PAGE + PAGE - 1)
      if (error) throw error
      const rows = (data ?? []) as { exam_id: string }[]
      for (const row of rows) counts.set(row.exam_id, (counts.get(row.exam_id) ?? 0) + 1)
      if (rows.length < PAGE) {
        return exams.map((exam) => ({ ...exam, question_count: counts.get(exam.id) ?? 0 }))
      }
    }
  } catch (error) {
    console.error('Error counting catalog questions:', error)
  }
  return exams.map((exam) => ({ ...exam, question_count: 0 }))
}

/** Tên thương hiệu và liên hệ cho đầu/chân trang của các trang công khai phụ. */
export interface PublicBrand {
  name?: string
  copyright?: string
  hotline?: string
  email?: string
  address?: string
  facebook_page?: string
  facebook_teacher?: string
}

export async function getPublicBrand(): Promise<PublicBrand> {
  try {
    const { data } = await createPublicSupabaseClient()
      .from('site_settings')
      .select('value')
      .eq('key', 'landing.brand')
      .maybeSingle()
    const value = data?.value
    return value && typeof value === 'object' ? (value as PublicBrand) : {}
  } catch {
    return {}
  }
}
