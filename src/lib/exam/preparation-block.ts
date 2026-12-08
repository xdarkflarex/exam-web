/**
 * VÌ SAO HỌC SINH KHÔNG VÀO ĐƯỢC ĐỀ — nói ra thay vì đẩy về danh sách đề.
 *
 * `get_exam_preparation` (20260803) gộp năm lý do vào MỘT mã `EXAM_NOT_AVAILABLE`:
 * đề không tồn tại, chưa xuất bản, không phải đề thi thử, giao cho lớp khác, và
 * tài khoản gói cơ bản chưa được mở thi thử. Trang chuẩn bị trước đây gặp mã này
 * là `router.push('/student/exams')` im lặng — với link thầy phát qua Zalo, học
 * sinh bấm vào rồi thấy mình đứng ở danh sách đề, không hiểu vì sao.
 *
 * Lý do hay gặp nhất là gói: tài khoản tự đăng ký mặc định `basic`, và
 * `simulation` mặc định TẮT cho `basic`. Hai lý do còn lại tách được ở client mà
 * không cần migration: vai trò đọc từ hồ sơ của chính mình, còn
 * `student_has_feature` vốn đã cấp EXECUTE cho `authenticated` (20260722).
 */

export type PreparationBlock = 'load_failed' | 'not_student' | 'feature_locked' | 'unavailable'

export interface PreparationBlockInput {
  /** `error.message` của `get_exam_preparation`; `null` nếu RPC trả về mà không có đề. */
  errorMessage: string | null
  role: string | null | undefined
  /** Kết quả `student_has_feature('simulation')`; `null` nếu không hỏi được. */
  hasSimulation: boolean | null
}

export function classifyPreparationBlock(input: PreparationBlockInput): PreparationBlock {
  const message = input.errorMessage ?? ''
  // Lỗi không mang mã của RPC (mạng, timeout, 5xx) thì chưa biết gì về đề —
  // đừng kết luận "đề không dành cho bạn" từ một lần rớt mạng.
  if (message.length > 0 && !message.includes('EXAM_NOT_AVAILABLE')) return 'load_failed'
  if (input.role !== 'student') return 'not_student'
  // Chỉ kết luận "chưa mở gói" khi server TRẢ LỜI là không; hỏi không được thì
  // rơi về thông báo chung chứ không đổ lỗi cho gói.
  if (input.hasSimulation === false) return 'feature_locked'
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
  feature_locked: {
    title: 'Tài khoản chưa được mở phần thi thử',
    body: 'Đây là đề thi thử / thi học kì, mà tài khoản của bạn chưa được mở phần này. Nhắn thầy để được mở, rồi bấm lại link đề.',
  },
  unavailable: {
    title: 'Đề thi chưa mở hoặc không dành cho bạn',
    body: 'Đề có thể chưa xuất bản, đã bị ẩn, hoặc chỉ giao cho một lớp khác. Hỏi thầy nếu bạn nghĩ đây là nhầm lẫn.',
  },
}
