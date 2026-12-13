/**
 * Phần của đề thi theo dạng câu: Phần 1 trắc nghiệm nhiều lựa chọn, Phần 2
 * đúng/sai, Phần 3 trả lời ngắn — đúng cấu trúc đề Bộ GD&ĐT — và Phần 4 tự luận
 * cho đề kiểm tra của trường.
 *
 * Tự luận LUÔN ở Phần 4, kể cả khi `exam_questions.part_number` đang lưu 3:
 * trước 2026-12-13 trang tạo đề xếp tự luận chung Phần 3 với trả lời ngắn, và
 * dữ liệu cũ đó không được sửa. Nên chỗ nào hiển thị hay sắp xếp câu theo phần
 * phải đi qua `displayPartNumber`, không đọc thẳng cột. Các dạng khác giữ
 * nguyên `part_number` đã lưu.
 *
 * Module thuần, không import gì: test chạy bằng `node --experimental-strip-types`.
 */

export const ESSAY_PART_NUMBER = 4

/** Phần gán cho một câu khi đưa vào đề (trang tạo đề). */
export function partNumberForType(questionType: string): 1 | 2 | 3 | 4 {
  if (questionType === 'multiple_choice') return 1
  if (questionType === 'true_false') return 2
  if (questionType === 'essay') return ESSAY_PART_NUMBER
  return 3
}

/** Phần để hiển thị và sắp xếp một câu đã nằm trong đề. */
export function displayPartNumber(questionType: string, storedPartNumber: number): number {
  return questionType === 'essay' ? ESSAY_PART_NUMBER : storedPartNumber
}
