import { createHmac } from 'crypto'
import { createAdminClient } from '@/lib/essay-ai/uploads'
import {
  clientIpFromHeaders,
  guestAiDeniedMessage,
  guestAiSlotAllows,
  parseGuestAiSlotCode,
  readGuestAiLimits,
  type GuestAiPurpose,
} from './quota'

export type GuestAiSlotResult =
  | { ok: true }
  | { ok: false; status: number; code: string; error: string }

/**
 * IP không được lưu thô. HMAC với khoá chỉ server có: cùng IP ra cùng chuỗi để
 * đếm, nhưng từ chuỗi không dò ngược ra IP được (IPv4 chỉ có 2^32 giá trị, băm
 * trơn là dò ra trong vài phút).
 */
function hashIp(ip: string, key: string): string {
  return createHmac('sha256', key).update(`guest-ai-ip:${ip}`).digest('hex')
}

/**
 * Xin lượt AI cho một bài làm của KHÁCH trước khi gọi provider. Chỉ gọi khi
 * `gateAttempt` đã xác nhận người gọi là chủ bài và là phiên ẩn danh.
 *
 * Hỏng ở đâu cũng KHÔNG gọi AI (đóng khi lỗi): mất một lần chấm tự động thì
 * giáo viên chấm tay, còn mở khi lỗi là để chi phí chạy không trần.
 */
export async function claimGuestAiSlot(params: {
  attemptId: string
  headers: Headers
  purpose: GuestAiPurpose
}): Promise<GuestAiSlotResult> {
  const serviceKey = process.env.SUPABASE_SERVICE_KEY
  const admin = createAdminClient()
  if (!admin || !serviceKey) {
    return {
      ok: false,
      status: 503,
      code: 'SERVER_CONFIG_ERROR',
      error: 'Hệ thống chưa sẵn sàng.',
    }
  }

  const limits = readGuestAiLimits(process.env)
  const ip = clientIpFromHeaders((name) => params.headers.get(name))

  const { data, error } = await admin.rpc('guest_ai_claim_slot', {
    p_attempt_id: params.attemptId,
    p_ip_hash: hashIp(ip, serviceKey),
    p_max_per_user: limits.perGuest,
    p_max_per_ip: limits.perIpPerDay,
    p_max_global: limits.sitePerDay,
  })

  if (error) {
    console.error('[guest ai-slot] xin lượt hỏng:', error.message)
    return {
      ok: false,
      status: 503,
      code: 'GUEST_AI_CHECK_FAILED',
      error: guestAiDeniedMessage(null, params.purpose),
    }
  }

  const code = parseGuestAiSlotCode(data)
  if (guestAiSlotAllows(code)) {
    return { ok: true }
  }

  return {
    ok: false,
    status: 429,
    code: 'GUEST_AI_LIMIT',
    error: guestAiDeniedMessage(code, params.purpose),
  }
}
