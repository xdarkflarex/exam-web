/**
 * CÂY SGK: một dòng cho mỗi bài, gồm cả bài chưa có bài giảng.
 *
 * Nguồn là RPC `get_sgk_tree()` (migration 20261224), không truy vấn thẳng
 * `theories`: học sinh cần thấy cả khung sách, còn RLS chỉ cho đọc bài đã xuất bản.
 * Module thuần, không import client Supabase, để test được và để script nhập bài
 * dùng chung `lessonTitleKey`.
 */

/** Nhánh SGK trong `topics`, `categories`, `sections`. Cây cũ không có tiền tố này. */
export const SGK_ID_PATTERN = 'sgk-%'

export interface SgkTreeRow {
  theory_id: string
  title: string
  description: string | null
  difficulty_level: number
  theory_order: number | null
  is_published: boolean
  section_id: string
  section_name: string
  section_order: number | null
  category_id: string
  category_name: string
  category_order: number | null
  topic_id: string
  topic_name: string
  topic_order: number | null
  /** Chỉ có với quản trị; học sinh nhận `null`. */
  question_count: number | null
  low_confidence_count: number | null
}

/** Dưới ngưỡng này là máy đoán, cần người xem. `get_sgk_tree()` đếm bằng cùng con số. */
export const REVIEW_BELOW = 0.7

export function isLowConfidence(link: { source: string; confidence?: number | null }): boolean {
  return link.source === 'taxonomy_rule' && Number(link.confidence ?? 1) < REVIEW_BELOW
}

/** "TÍNH ĐƠN ĐIỆU CỦA HÀM SỐ" -> "Tính đơn điệu của hàm số". Chuỗi có chữ thường thì giữ nguyên. */
export function calmCaps(title: string): string {
  if (title !== title.toLocaleUpperCase('vi')) return title
  const lower = title.toLocaleLowerCase('vi')
  return lower.charAt(0).toLocaleUpperCase('vi') + lower.slice(1)
}

/**
 * Tên hiện cho từng bài, theo `theory_id`.
 *
 * Mục có một bài thì dùng tên trong sách ("Bài 2. Giá trị lớn nhất và ..."). Mục có
 * nhiều bài giảng (Bài 1 lớp 12 tách thành đơn điệu và cực trị) thì giữ số bài rồi
 * ghép tên riêng, nếu không hai dòng sẽ giống hệt nhau.
 */
export function sgkLessonLabels(rows: readonly SgkTreeRow[]): Map<string, string> {
  const perSection = new Map<string, number>()
  for (const row of rows) perSection.set(row.section_id, (perSection.get(row.section_id) || 0) + 1)
  return new Map(rows.map((row) => {
    if (perSection.get(row.section_id) === 1) return [row.theory_id, row.section_name]
    const number = row.section_name.match(/^(Bài|Chuyên đề)\s+\d+\.\s*/)?.[0] ?? ''
    return [row.theory_id, `${number}${calmCaps(row.title)}`]
  }))
}

/* Hai kiểu đặt dấu cùng tồn tại trong kho bài: "toạ độ" và "tọa độ". */
const TONE_PLACEMENT: Array<[RegExp, string]> = [
  [/oà/g, 'òa'], [/oá/g, 'óa'], [/oả/g, 'ỏa'], [/oã/g, 'õa'], [/oạ/g, 'ọa'],
  [/uỳ/g, 'ùy'], [/uý/g, 'úy'], [/uỷ/g, 'ủy'], [/uỹ/g, 'ũy'], [/uỵ/g, 'ụy'],
]

/**
 * Tên trong `\LessonBox` là mã LaTeX, còn trên web tên bài là văn bản thuần,
 * không qua MathJax: "$0^\circ$" -> "0°", "LỚP 10--11" -> "LỚP 10–11".
 */
export function plainLessonTitle(title: string): string {
  return title.replace(/\$(\d+)\^\{?\\circ\}?\$/g, '$1°').replace(/--/g, '–')
}

/**
 * Khoá so tên bài: bỏ số bài, hoa thường, khoảng trắng và kiểu đặt dấu.
 * Tên trong file LaTeX viết HOA và không có "Bài N.", tên khung thì ngược lại.
 */
export function lessonTitleKey(title: string): string {
  let key = title.normalize('NFC').toLocaleLowerCase('vi')
    .replace(/^\s*(bài|chuyên đề)\s+\d+\s*[.:]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
  for (const [pattern, replacement] of TONE_PLACEMENT) key = key.replace(pattern, replacement)
  return key
}

/**
 * Thư mục chương trong kho LaTeX -> id `categories`:
 * "lop12/chuong04-nguyen-ham-va-tich-phan" -> "sgk-l12-c04",
 * "lop12/chuyen-de-hoc-tap" -> "sgk-l12-cd". Chỉ đọc số lớp và số chương, phần tên
 * phía sau đổi thoải mái. `null` khi thư mục không theo quy ước.
 */
export function sgkCategoryOfDir(dir: string): string | null {
  const [, grade, chapter, extra] = dir.match(/^lop(\d{2})\/(?:chuong(\d{2})(?:-|$)|(phu-luc|chuyen-de))/) ?? []
  if (!grade) return null
  return `sgk-l${grade}-${chapter ? `c${chapter}` : extra === 'chuyen-de' ? 'cd' : 'pl'}`
}

interface ExistingTheory { id: string; section_id: string; title: string | null }
interface TreePosition { category_id: string; topic_id: string | null }

/**
 * Tìm bài có sẵn ứng với một bài sắp nhập: cùng chương trước, rồi tới cùng LỚP nếu
 * trong lớp chỉ có đúng một bài trùng tên. Bước hai cần cho bài đã chuyển chương
 * ("Ôn tập đạo hàm" sang phụ lục); trùng nhiều hơn một ("Bài tập cuối chương") thì
 * coi như không tìm thấy, vì ghi đè nhầm bài tệ hơn tạo thừa một bản nháp.
 */
export function findTheoryForLesson<T extends ExistingTheory>(
  theories: readonly T[],
  positionBySection: ReadonlyMap<string, TreePosition>,
  lesson: { categoryId: string; topicId: string | null; title: string },
): T | undefined {
  const key = lessonTitleKey(lesson.title)
  const sameTitle = theories.filter((theory) => lessonTitleKey(theory.title || '') === key)
  const inCategory = sameTitle.find(
    (theory) => positionBySection.get(theory.section_id)?.category_id === lesson.categoryId,
  )
  if (inCategory || !lesson.topicId) return inCategory
  const inTopic = sameTitle.filter(
    (theory) => positionBySection.get(theory.section_id)?.topic_id === lesson.topicId,
  )
  return inTopic.length === 1 ? inTopic[0] : undefined
}
