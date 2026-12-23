/**
 * Lời báo của trang đăng nhập: đổi mã lỗi thành câu nói được phải làm gì.
 *
 * Thuần, không import gì, để có test.
 */

/** `?error=` do `/auth/callback` gắn khi đăng nhập Google không xong. */
export function oauthErrorMessage(code: string | null): string {
  switch (code) {
    case null:
      return ''
    case 'no_code':
      return 'Bạn chưa hoàn tất bước chọn tài khoản Google. Bấm "Tiếp tục với Google" để làm lại.'
    case 'oauth_failed':
    case 'no_user':
      return 'Google đã trả lời nhưng phiên đăng nhập không tạo được. Thử lại, hoặc dùng email và mật khẩu.'
    default:
      // Chữ trên URL ai cũng sửa được: không in nguyên văn ra màn hình.
      return 'Đăng nhập chưa thành công. Thử lại nhé.'
  }
}

export interface AuthErrorLike {
  message: string
  code?: string
  status?: number
  name?: string
}

/** Lỗi của `signInWithPassword`, trừ CAPTCHA (`isCaptchaError` xử lý trước). */
export function passwordErrorMessage(error: AuthErrorLike): string {
  if (error.code === 'invalid_credentials' || error.message.includes('Invalid login credentials')) {
    return 'Email hoặc mật khẩu không đúng.'
  }
  if (error.code === 'email_not_confirmed' || error.message.includes('Email not confirmed')) {
    return 'Email chưa được xác minh. Mở hộp thư và bấm liên kết xác nhận trước.'
  }
  if (error.code === 'user_banned') {
    return 'Tài khoản đang bị khoá. Liên hệ thầy để được mở lại.'
  }
  if (error.status === 429 || /too many requests|rate limit/i.test(error.message)) {
    return 'Thử quá nhiều lần. Đợi vài phút rồi đăng nhập lại.'
  }
  if (error.name === 'AuthRetryableFetchError' || error.status === 0 || (error.status ?? 0) >= 500) {
    return 'Không kết nối được máy chủ đăng nhập. Kiểm tra mạng rồi thử lại.'
  }
  return 'Chưa đăng nhập được. Thử lại sau ít phút.'
}
