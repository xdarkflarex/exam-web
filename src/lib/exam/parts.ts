/**
 * Phần của đề thi theo dạng câu: Phần 1 trắc nghiệm nhiều lựa chọn, Phần 2
 * đúng/sai, Phần 3 trả lời ngắn — đúng cấu trúc đề Bộ GD&ĐT — và Phần 4 tự luận
 * cho đề kiểm tra của trường.
 *
 * Phần 4 CHỈ là phần hiển thị. Database chặn `exam_questions.part_number` ngoài
 * 1–3 (`exam_questions_part_number_check`, có từ schema gốc nên không nằm trong
 * `supabase/migrations` — xác minh 2026-12-13 bằng một INSERT bị từ chối), nên tự
 * luận vẫn LƯU ở phần 3, đánh số tiếp sau câu trả lời ngắn. Chỗ nào hiển thị
 * hay sắp xếp câu theo phần phải đi qua `displayPartNumber`, không đọc thẳng cột.
 *
 * Module thuần, không import gì: test chạy bằng `node --experimental-strip-types`.
 */

export const ESSAY_PART_NUMBER = 4

/** Phần LƯU vào `exam_questions.part_number` khi đưa câu vào đề (trang tạo đề). */
export function partNumberForType(questionType: string): 1 | 2 | 3 {
  if (questionType === 'multiple_choice') return 1
  if (questionType === 'true_false') return 2
  return 3
}

/** Phần để hiển thị và sắp xếp một câu đã nằm trong đề. */
export function displayPartNumber(questionType: string, storedPartNumber: number): number {
  return questionType === 'essay' ? ESSAY_PART_NUMBER : storedPartNumber
}
