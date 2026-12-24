/**
 * HỌC SINH TỰ XOÁ TÀI KHOẢN — phần logic thuần của `POST /api/account/delete`.
 *
 * Tách khỏi route để test được bằng `node --test`: đây là chỗ quyết định ai được
 * xoá tài khoản nào, và sai ở đây là mất dữ liệu không hoàn lại được.
 *
 * XÁC THỰC BẰNG `Authorization: Bearer <access_token>`, KHÔNG bằng cookie. Hai
 * lý do: app điện thoại không có cookie jar dùng chung với trình duyệt (cùng lý
 * do mục A17 ở `docs/VIEC_DANG_MO.md`), và header Bearer không bao giờ tự đính
 * kèm theo request nên route không cần chống CSRF. Trang `/xoa-tai-khoan` trên
 * web cũng gửi Bearer, lấy từ phiên đang mở — một đường xác thực cho cả hai nơi.
 */

/**
 * Giá trị `confirm` mà client phải gửi kèm.
 *
 * KHÔNG phải lớp bảo mật — token mới là thứ xác thực. Nó chặn một lệnh gọi nhầm
 * (một script thử, một lần bấm lệch) biến thành xoá tài khoản thật. Ý muốn của
 * con người được kiểm ở giao diện: phải gõ đúng chữ "XOÁ" mới bấm được nút.
 */
export const ACCOUNT_DELETE_CONFIRM = 'delete-my-account'

/** Supabase Storage nhận tối đa 1000 đường dẫn một lần; chia nhỏ hơn cho chắc. */
export const STORAGE_REMOVE_BATCH = 100

export const ESSAY_UPLOAD_BUCKET = 'essay-uploads'

export interface DeletionError {
  status: number
  code: string
  message: string
}

/** Token trong header `Authorization`. Không đúng dạng `Bearer <token>` thì null. */
export function readBearerToken(header: string | null | undefined): string | null {
  if (!header) return null
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header)
  return match ? match[1] : null
}

export function hasDeletionConfirm(body: unknown): boolean {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false
  return (body as Record<string, unknown>).confirm === ACCOUNT_DELETE_CONFIRM
}

/**
 * Ai được xoá. Chỉ học sinh — giáo viên/admin có dữ liệu của người khác dựa vào
 * (lớp, đề, lượt chấm), tự xoá là làm mồ côi dữ liệu của cả lớp.
 *
 * Không có hồ sơ (`role === null`) thì CHO xoá: đó là tài khoản Google chưa hoàn
 * tất hồ sơ, hoặc lần gọi lại sau khi bước xoá `auth.users` hỏng giữa chừng.
 * Giáo viên/admin luôn có hồ sơ — vai trò nằm ở đó — nên nhánh này không mở
 * đường cho họ.
 */
export function canSelfDelete(role: string | null | undefined): boolean {
  return role === undefined || role === null || role === 'student'
}

/**
 * Hàm SQL chạy SAU bước xoá ảnh, nên khi nó hỏng thì ảnh đã mất. Không được nói
 * "không có gì bị xoá" ở đây.
 */
export const PARTIAL_DELETE_NOTE =
  'Tài khoản, bài làm và điểm vẫn còn nguyên; ảnh bài tự luận có thể đã bị xoá.'

/** Hàm chưa nạp trên database: PostgREST trả "Could not find the function". */
export function isMissingDeletionFunction(message: string | null | undefined): boolean {
  return /could not find the function|PGRST202/i.test(message ?? '')
}

/**
 * Route gọi hàm với `p_user_id = null` để hỏi "hàm đã nạp chưa" TRƯỚC khi xoá
 * ảnh. Hàm có thật thì luôn từ chối bằng đúng mã này và không chạm vào gì.
 */
export function isDeletionFunctionReady(message: string | null | undefined): boolean {
  return (message ?? '').startsWith('ACCOUNT_DELETE_NO_USER')
}

/**
 * Lỗi từ hàm `delete_student_account_data` thành phản hồi HTTP. Mã lỗi là chữ
 * đầu của `message` (hàm raise `ACCOUNT_DELETE_*`).
 */
export function mapDeletionRpcError(message: string | null | undefined): DeletionError {
  const text = message ?? ''

  if (text.startsWith('ACCOUNT_DELETE_ONLY_STUDENT')) {
    return {
      status: 403,
      code: 'ONLY_STUDENT',
      message: 'Tài khoản giáo viên hoặc quản trị không tự xoá được. Liên hệ quản trị hệ thống.',
    }
  }
  if (text.startsWith('ACCOUNT_DELETE_BLOCKED')) {
    return {
      status: 409,
      code: 'BLOCKED',
      message:
        'Chưa xoá được vì còn dữ liệu liên kết với tài khoản. ' +
        `${PARTIAL_DELETE_NOTE} Hãy báo giáo viên để được hỗ trợ.`,
    }
  }
  if (isMissingDeletionFunction(text)) {
    return {
      status: 503,
      code: 'NOT_READY',
      message: 'Tính năng xoá tài khoản chưa sẵn sàng trên hệ thống. Vui lòng thử lại sau.',
    }
  }
  return {
    status: 500,
    code: 'DELETE_FAILED',
    message: `Chưa xoá được tài khoản. ${PARTIAL_DELETE_NOTE} Vui lòng thử lại.`,
  }
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  if (size <= 0) throw new RangeError('size phải lớn hơn 0')
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** Gộp đường dẫn tệp từ nhiều bảng, bỏ trùng và bỏ giá trị rỗng. */
export function uniquePaths(...lists: ReadonlyArray<ReadonlyArray<string | null | undefined>>): string[] {
  const seen = new Set<string>()
  for (const list of lists) {
    for (const path of list) {
      if (typeof path === 'string' && path.trim()) seen.add(path)
    }
  }
  return [...seen]
}
