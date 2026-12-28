/**
 * Đọc ra nguyên nhân khi dịch vụ chấm hỏng, và viết nó thành một dòng nhật ký
 * an toàn.
 *
 * VÌ SAO CÓ FILE NÀY: ngày 24 và 25/12/2026 có năm câu chấm hỏng mà nhật ký chỉ
 * ghi `provider failed: unknown`. Chữ `unknown` ấy gộp chung hết tiền, sai tham
 * số, sai tên model và đứt kết nối, nên không lần lại được nguyên nhân.
 *
 * KHÔNG đưa `error.message` hay phần thân phản hồi vào dòng nhật ký. Dịch vụ
 * chấm có thể chép lại request (kèm bài làm) trong phần lỗi, và V8 trích nguyên
 * văn một đoạn phản hồi vào message của `SyntaxError`.
 *
 * Module THUẦN để test chạy bằng `node --experimental-strip-types`.
 */

import { ProviderError, type ProviderErrorKind } from './contracts.ts'

/**
 * Nghĩa của mã HTTP lỗi, theo https://api-docs.deepseek.com/quick_start/error_codes
 * (đọc 2026-12-28).
 *
 * 400 và 422 vẫn là `unknown`: tài liệu không nói tên model hết hạn trả mã nào,
 * nên đặt tên cho nó ở đây là đoán. Mã HTTP trong nhật ký giữ nguyên manh mối.
 */
export function classifyProviderStatus(status: number): ProviderErrorKind {
  if (status === 401 || status === 403) return 'auth'
  if (status === 402) return 'insufficient_balance'
  if (status === 429) return 'rate_limit'
  if (status >= 500) return 'network'
  return 'unknown'
}

/** Ví dụ: `insufficient_balance (HTTP 402)`, `timeout`, `unknown (TypeError)`. */
export function describeProviderFailure(error: unknown): string {
  if (error instanceof ProviderError) {
    return error.statusCode === undefined ? error.kind : `${error.kind} (HTTP ${error.statusCode})`
  }
  // Không phải ProviderError tức là lỗi trong mã của ta, không phải của dịch vụ
  // chấm. Tên lớp lỗi là phần duy nhất chắc chắn không mang nội dung bài làm.
  return `unknown (${error instanceof Error ? error.name : typeof error})`
}
