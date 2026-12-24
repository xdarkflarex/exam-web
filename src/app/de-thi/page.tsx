import type { Metadata } from 'next'
import Link from 'next/link'
import { BookOpen, Info, Search, UserPlus } from 'lucide-react'
import LandingHeader from '@/components/landing/LandingHeader'
import LandingFooter from '@/components/landing/LandingFooter'
import ExamCatalogCard from '@/components/landing/ExamCatalogCard'
import ExamEntryChooser from '@/components/landing/ExamEntryChooser'
import {
  GRADES,
  catalogPageHref,
  countByGrade,
  countByMode,
  filterCatalog,
  groupCatalogByGrade,
  readGradeFilter,
  readModeFilter,
} from '@/lib/landing/exam-catalog'
import {
  getPublicBrand,
  getPublishedExamCatalog,
  withQuestionCountsBulk,
} from '@/lib/landing/public-catalog'
import { examEntryHref, getIsAuthenticated } from '@/lib/landing/session'

/**
 * KHO ĐỀ — `/de-thi`. Thầy yêu cầu 2026-12-14: một trang gom mọi đề đang có trên
 * trang chủ để học sinh chọn đề theo lớp mà làm.
 *
 * Trang chủ chỉ hiện `featured_exams_count` đề (mặc định 6) cộng một dòng "còn n
 * đề nữa", nên trước trang này người lạ không có chỗ nào nhìn thấy CẢ kho. Đây là
 * chỗ đó: công khai (middleware cho qua như `/`), đọc bằng vai trò `anon`, nên
 * chỉ thấy đúng những đề mà policy `anon_read_published_exam_catalog` cho thấy —
 * đề đã xuất bản và Công khai. Đề Riêng không bao giờ lên trang này, kể cả khi
 * người xem đã đăng nhập gói full: đề Riêng của các em nằm ở `/student/exams`.
 *
 * Bộ lọc là `<Link>` và một form GET, giống trang chủ: chạy khi JS chưa tải,
 * và mỗi bộ lọc là một đường dẫn gửi được (`/de-thi?lop=12` dán vào nhóm Zalo).
 */

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Kho đề thi theo lớp — Minh Math',
  description: 'Đề thi thử Toán THPT công khai, chia theo lớp 10, 11, 12. Chọn đề và làm bài trực tuyến.',
}

/** Kho đề lấy rộng hơn trang chủ: đây là chỗ xem TẤT CẢ. */
const CATALOG_POOL = 300

const CHIP_BASE =
  'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors'
const CHIP_OFF =
  'border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:border-teal-400 hover:text-teal-700 dark:hover:text-teal-300'
const CHIP_ON = 'bg-teal-600 dark:bg-teal-500 text-white'

function Chip({ href, active, label, count }: { href: string; active: boolean; label: string; count: number }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? 'true' : undefined}
      className={`${CHIP_BASE} ${active ? CHIP_ON : CHIP_OFF}`}
    >
      {label}
      <span className={active ? 'text-teal-100' : 'text-slate-400 dark:text-slate-500'}>{count}</span>
    </Link>
  )
}

export default async function ExamCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; lop?: string; kieu?: string }>
}) {
  const { q, lop, kieu } = await searchParams
  const query = (q || '').trim().slice(0, 100)
  const grade = readGradeFilter(lop)
  const mode = readModeFilter(kieu)
  const current = {
    q: query || undefined,
    lop: grade ? String(grade) : undefined,
    kieu: mode === 'simulation' ? 'thi-thu' : mode === 'practice' ? 'on-tap' : undefined,
  }

  const [catalog, brand, isAuthenticated] = await Promise.all([
    getPublishedExamCatalog(CATALOG_POOL),
    getPublicBrand(),
    getIsAuthenticated(),
  ])

  // Số trên chip đếm TRONG phần đang tìm và theo bộ lọc của hàng kia, để bấm
  // chip ra đúng con số vừa đọc (cùng luật với `ExamFilterChips` trang chủ).
  const inSearch = filterCatalog(catalog.exams, { query })
  const byGrade = countByGrade(inSearch, mode)
  const byMode = countByMode(inSearch, grade)
  const gradesWithExams = GRADES.filter((value) => byGrade[value] > 0)
  const showGrades = catalog.classified && gradesWithExams.length > 0
  const showModes = byMode.simulation > 0 && byMode.practice > 0

  const matching = filterCatalog(catalog.exams, { grade, mode, query })
  const counted = await withQuestionCountsBulk(matching)

  // Đang lọc một lớp: một khối duy nhất, CÓ cả đề dùng cho mọi lớp (học sinh
  // lớp đó làm được). Không lọc: xếp khối theo lớp, mỗi đề đúng một khối.
  const groups = grade
    ? [{ key: `lop-${grade}`, label: `Lớp ${grade}`, grade, exams: counted }]
    : groupCatalogByGrade(counted)

  const filterActive = Boolean(query || grade || mode)

  return (
    <div className="min-h-screen transition-colors">
      <LandingHeader brandName={brand.name || 'Minh Math'} hotline={brand.hotline} />

      <main className="mx-auto max-w-6xl px-4 pb-20 pt-6 sm:px-6 lg:px-8">
        {/* Đầu trang là tấm bảng, như đầu trang /learn. */}
        <header className="board ruler-edge overflow-hidden rounded-3xl p-6 pt-9 sm:p-8 sm:pt-11">
          <p className="chalk-dim text-sm font-semibold uppercase tracking-wider">Kho đề</p>
          <h1 className="mt-2 font-baloo text-3xl font-bold leading-tight sm:text-4xl">
            Chọn đề theo lớp và làm bài ngay
          </h1>
          <p className="chalk-dim mt-3 max-w-2xl">
            {catalog.exams.length > 0
              ? `${catalog.exams.length} đề công khai, đề mới nhất lên đầu. Nộp xong biết ngay câu đúng, câu sai; đáp án và lời giải cần tài khoản miễn phí.`
              : 'Đề công khai sẽ xuất hiện ở đây.'}
          </p>

          <form action="/de-thi" method="get" role="search" className="mt-6 flex max-w-xl gap-2">
            {current.lop && <input type="hidden" name="lop" value={current.lop} />}
            {current.kieu && <input type="hidden" name="kieu" value={current.kieu} />}
            <label className="relative flex-1">
              <span className="sr-only">Tìm đề theo tên</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                name="q"
                defaultValue={query}
                maxLength={100}
                placeholder="Tìm tên trường, học kì…"
                className="w-full rounded-xl border border-white/20 bg-white/95 py-2.5 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-300 dark:bg-slate-900/80 dark:text-slate-100"
              />
            </label>
            <button
              type="submit"
              className="rounded-xl bg-teal-300 px-4 py-2.5 text-sm font-semibold text-teal-950 transition-colors hover:bg-teal-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              Tìm
            </button>
          </form>
        </header>

        {/* Bộ lọc */}
        {(showGrades || showModes) && (
          <div className="mt-6 flex flex-col gap-3">
            {showGrades && (
              <nav className="flex flex-wrap gap-2" aria-label="Lọc đề theo lớp">
                <Chip
                  href={catalogPageHref(current, { lop: null })}
                  active={grade === null}
                  label="Tất cả lớp"
                  count={filterCatalog(inSearch, { mode }).length}
                />
                {[...gradesWithExams].sort((a, b) => b - a).map((value) => (
                  <Chip
                    key={value}
                    href={catalogPageHref(current, { lop: String(value) })}
                    active={grade === value}
                    label={`Lớp ${value}`}
                    count={byGrade[value]}
                  />
                ))}
              </nav>
            )}
            {showModes && (
              <nav className="flex flex-wrap gap-2" aria-label="Lọc theo loại đề">
                <Chip
                  href={catalogPageHref(current, { kieu: null })}
                  active={mode === null}
                  label="Mọi loại đề"
                  count={filterCatalog(inSearch, { grade }).length}
                />
                <Chip
                  href={catalogPageHref(current, { kieu: 'thi-thu' })}
                  active={mode === 'simulation'}
                  label="Thi thử"
                  count={byMode.simulation}
                />
                <Chip
                  href={catalogPageHref(current, { kieu: 'on-tap' })}
                  active={mode === 'practice'}
                  label="Ôn tập"
                  count={byMode.practice}
                />
              </nav>
            )}
          </div>
        )}

        {/* Cách làm bài + hạn mức chấm. Nói trước để không ai bất ngờ khi nộp. */}
        <aside className="bento-tile-quiet mt-6 flex gap-3 p-4 text-sm text-slate-600 dark:text-slate-300">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />
          <div className="space-y-1">
            <p>
              {isAuthenticated
                ? 'Bấm vào một đề rồi chọn Thi thử (có đồng hồ) hoặc Ôn tập (không đồng hồ).'
                : 'Bấm vào một đề rồi chọn: thi thử ngay với tư cách khách (chỉ nhập họ tên), hoặc đăng nhập để có thêm chế độ Ôn tập và lưu bài vào tài khoản.'}
            </p>
            <p>
              Mỗi đề được <strong className="font-semibold">chấm tự động phần tự luận tối đa 1 lượt mỗi ngày</strong>.
              Nộp lại cùng đề trong ngày thì phần tự luận được chấm vào hôm sau; trắc nghiệm vẫn có điểm ngay.
            </p>
          </div>
        </aside>

        {/* Lối tắt xuống từng khối lớp khi xem tất cả. */}
        {!grade && groups.length > 1 && (
          <nav className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Đi tới khối lớp">
            {groups.map((group) => (
              <a key={group.key} href={`#${group.key}`} className="font-semibold text-teal-700 hover:underline dark:text-teal-300">
                {group.label} ({group.exams.length})
              </a>
            ))}
          </nav>
        )}

        {groups.length > 0 ? (
          <div className="mt-8 space-y-12">
            {groups.map((group) => (
              <section key={group.key} id={group.key} className="scroll-mt-24" aria-labelledby={`${group.key}-title`}>
                <div className="mb-4 flex items-baseline justify-between gap-4 border-b-[3px] border-double border-slate-300 pb-2 dark:border-slate-600">
                  <h2 id={`${group.key}-title`} className="font-baloo text-2xl font-bold text-slate-800 dark:text-slate-100">
                    {group.label}
                  </h2>
                  <span className="text-sm text-slate-500 dark:text-slate-400">{group.exams.length} đề</span>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {group.exams.map((exam) => (
                    <ExamCatalogCard key={exam.id} exam={exam} href={examEntryHref(exam.id, isAuthenticated)} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="py-16 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-slate-300 dark:bg-slate-600">
              <BookOpen className="h-8 w-8 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            </div>
            <h2 className="mb-2 text-lg font-semibold text-slate-700 dark:text-slate-300">
              {filterActive ? 'Không có đề nào khớp' : 'Chưa có đề công khai nào'}
            </h2>
            <p className="mb-6 text-slate-500 dark:text-slate-400">
              {query
                ? `Không có đề nào khớp với “${query}” trong phần đang lọc.`
                : filterActive
                  ? 'Thử bỏ bớt một bộ lọc.'
                  : 'Thầy sẽ đưa đề lên sớm.'}
            </p>
            {filterActive && (
              <Link
                href="/de-thi"
                className="inline-flex items-center gap-2 rounded-xl bg-teal-100 px-5 py-2.5 text-sm font-semibold text-teal-700 transition-colors hover:bg-teal-200 dark:bg-teal-900/30 dark:text-teal-300 dark:hover:bg-teal-900/50"
              >
                Xem tất cả đề
              </Link>
            )}
          </div>
        )}

        {!isAuthenticated && groups.length > 0 && (
          <div className="mt-14 flex flex-col items-center gap-3 text-center">
            <p className="text-slate-600 dark:text-slate-400">Chưa có tài khoản? Đăng ký miễn phí để làm bài và xem lại kết quả.</p>
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Đăng ký miễn phí
            </Link>
          </div>
        )}
      </main>

      <LandingFooter
        brandName={brand.name || 'Minh Math'}
        copyright={brand.copyright || '© 2025 Minh Math. Luyện Thi Toán - Tin Cấp 2/Cấp 3'}
        hotline={brand.hotline}
        email={brand.email}
        address={brand.address}
        facebookUrl={brand.facebook_page}
        teacherFacebookUrl={brand.facebook_teacher}
      />

      {/* Chưa đăng nhập: bấm đề thì hỏi làm với tư cách khách hay đăng nhập. */}
      {!isAuthenticated && <ExamEntryChooser />}
    </div>
  )
}
