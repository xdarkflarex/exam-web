/**
 * VÌ SAO HỌC SINH KHÔNG VÀO ĐƯỢC ĐỀ — nói ra thay vì đẩy về danh sách đề.
 *
 * `get_exam_preparation` gộp năm lý do vào MỘT mã `EXAM_NOT_AVAILABLE`: đề không
 * tồn tại, chưa xuất bản, không phải đề thi thử, giao cho lớp khác, và đề Riêng
 * mà tài khoản không thuộc nhóm của thầy. Trang chuẩn bị trước đây gặp mã này là
 * `router.push('/student/exams')` im lặng — với link thầy phát qua Zalo, học sinh
 * bấm vào rồi thấy mình đứng ở danh sách đề, không hiểu vì sao.
 *
 * Lý do hay gặp nhất là đề Riêng (20261210): tài khoản tự đăng ký mặc định
 * `basic`, mà `basic` chỉ mở được đề Công khai. Hỏi
 * `student_can_open_exam(false)` — "tôi có mở được đề Riêng không" — là biết, mà
 * không phải hỏi gì về chính đề này (hỏi về đề là để lộ đề Riêng có tồn tại).
 * Vai trò thì đọc từ hồ sơ của chính mình.
 *
 * Trước 20261210 lý do này là "gói chưa mở thi thử" (`student_has_feature`). Từ
 * 20261210 công tắc gói không còn khoá đề nào nên câu đó sai: đừng đưa lại.
 */

export type PreparationBlock = 'load_failed' | 'not_student' | 'private_exam' | 'unavailable'

export interface PreparationBlockInput {
  /** `error.message` của `get_exam_preparation`; `null` nếu RPC trả về mà không có đề. */
  errorMessage: string | null
  role: string | null | undefined
  /** Kết quả `student_can_open_exam(false)`; `null` nếu không hỏi được. */
  canOpenPrivate: boolean | null
}

export function classifyPreparationBlock(input: PreparationBlockInput): PreparationBlock {
  const message = input.errorMessage ?? ''
  // Lỗi không mang mã của RPC (mạng, timeout, 5xx) thì chưa biết gì về đề —
  // đừng kết luận "đề không dành cho bạn" từ một lần rớt mạng.
  if (message.length > 0 && !message.includes('EXAM_NOT_AVAILABLE')) return 'load_failed'
  if (input.role !== 'student') return 'not_student'
  // Chỉ kết luận "đề Riêng" khi server TRẢ LỜI là không mở được đề Riêng; hỏi
  // không được thì rơi về thông báo chung.
  if (input.canOpenPrivate === false) return 'private_exam'
  return 'unavailable'
}

export const PREPARATION_BLOCK_COPY: Record<PreparationBlock, { title: string; body: string }> = {
  load_failed: {
    title: 'Không tải được đề thi',
    body: 'Kiểm tra kết nối mạng rồi thử lại.',
  },
  not_student: {
    title: 'Đề thi chỉ làm được bằng tài khoản học sinh',
    body: 'Bạn đang đăng nhập bằng tài khoản quản trị. Xem và sửa đề ở khu quản trị.',
  },
  // Không khẳng định "đề này là đề Riêng": cùng mã đó còn có thể là link sai
  // hay đề chưa mở. Nói điều chắc chắn (tài khoản này chỉ mở được đề công khai)
  // và việc tiếp theo cho cả hai kiểu người đọc.
  private_exam: {
    title: 'Đề này chưa mở cho tài khoản của bạn',
    body: 'Tài khoản của bạn làm được các đề công khai ở trang chủ. Đề thầy soạn riêng chỉ mở cho học sinh trong lớp của thầy: nếu bạn là học sinh của thầy, nhắn thầy để được mở rồi bấm lại link đề.',
  },
  unavailable: {
    title: 'Đề thi chưa mở hoặc không dành cho bạn',
    body: 'Đề có thể chưa xuất bản, đã bị ẩn, hoặc chỉ giao cho một lớp khác. Hỏi thầy nếu bạn nghĩ đây là nhầm lẫn.',
  },
}
