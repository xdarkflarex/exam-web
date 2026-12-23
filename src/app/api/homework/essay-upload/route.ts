import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'
import { UPLOAD_BUCKET, createAdminClient } from '@/lib/essay-ai/uploads'
import { describeHomeworkEssayError } from '@/lib/homework/essay'

/**
 * Ảnh bài làm tự luận của BÀI TẬP VỀ NHÀ.
 *
 *   POST   { attemptId, questionId, mimeType, byteSize } -> signed upload URL
 *   DELETE { uploadId }                                  -> bỏ một ảnh
 *
 * QUYỀN NẰM Ở RPC, KHÔNG Ở ĐÂY. `create_homework_essay_upload` và
 * `delete_homework_essay_upload` (20261222) được gọi bằng SESSION của học sinh và tự
 * kiểm: đúng chủ, bài đang làm, còn hạn, đúng câu tự luận của bài, còn chỗ. Route
 * chỉ thêm hai việc mà SQL không làm được: cấp signed upload URL và xoá tệp. Service
 * key dùng cho đúng hai việc đó, trên đúng đường dẫn mà RPC vừa trả về — không nhận
 * đường dẫn từ client.
 *
 * Bước xác nhận "ảnh đã lên" không đi qua route: client gọi thẳng
 * `confirm_homework_essay_upload`, hàm đó tự tra tệp trên Storage.
 *
 * Khác luồng thi thử (`/api/essay-ai/*`): không OCR, không AI.
 */

interface ApiResponse {
  uploadId?: string
  path?: string
  token?: string
  pageIndex?: number
  /** Câu còn nội dung sau khi bỏ ảnh hay không. */
  answered?: boolean
  error?: string
  code: string
}

function json(body: ApiResponse, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

function rpcFailure(raw: string | undefined) {
  const { code, status, message } = describeHomeworkEssayError(raw)
  // Chỉ log mã của ta. Message gốc của lỗi lạ có thể mang tên bảng và dữ liệu dòng.
  if (code === 'UNKNOWN') console.error('[homework essay-upload] RPC hỏng')
  return json({ error: message, code }, status)
}

async function sessionClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) return null
  const cookieStore = await cookies()
  return createServerClient(url, anonKey, {
    cookies: {
      get(name: string) {
        return cookieStore.get(name)?.value
      },
      set(name: string, value: string, options: CookieOptions) {
        cookieStore.set({ name, value, ...options })
      },
      remove(name: string, options: CookieOptions) {
        cookieStore.delete({ name, ...options })
      },
    },
  })
}

type Context =
  | { ok: false; response: NextResponse }
  | {
      ok: true
      body: Record<string, unknown>
      supabase: NonNullable<Awaited<ReturnType<typeof sessionClient>>>
      admin: NonNullable<ReturnType<typeof createAdminClient>>
    }

/** Phần chung của hai method: chặn cross-site, đọc body, xác thực, dựng client. */
async function open(request: NextRequest): Promise<Context> {
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return { ok: false, response: json({ error: 'Yêu cầu không hợp lệ.', code: 'CROSS_SITE_REQUEST' }, 403) }
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return { ok: false, response: json({ error: 'Dữ liệu không hợp lệ.', code: 'INVALID_JSON' }, 400) }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, response: json({ error: 'Dữ liệu không hợp lệ.', code: 'INVALID_BODY' }, 400) }
  }

  const supabase = await sessionClient()
  const admin = createAdminClient()
  if (!supabase || !admin) {
    console.error('[homework essay-upload] thiếu cấu hình Supabase')
    return { ok: false, response: json({ error: 'Hệ thống chưa sẵn sàng.', code: 'SERVER_CONFIG_ERROR' }, 503) }
  }

  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) {
    return { ok: false, response: rpcFailure('UNAUTHENTICATED') }
  }

  return { ok: true, body: body as Record<string, unknown>, supabase, admin }
}

export async function POST(request: NextRequest) {
  const context = await open(request)
  if (!context.ok) return context.response
  const { body, supabase, admin } = context

  const { attemptId, questionId, mimeType, byteSize } = body
  if (typeof attemptId !== 'string' || !attemptId || typeof questionId !== 'string' || !questionId) {
    return json({ error: 'Thiếu mã bài làm hoặc mã câu.', code: 'INVALID_BODY' }, 400)
  }
  if (typeof mimeType !== 'string' || typeof byteSize !== 'number' || !Number.isInteger(byteSize) || byteSize < 1) {
    return json({ error: 'Thông tin ảnh không hợp lệ.', code: 'INVALID_BODY' }, 400)
  }

  const { data, error } = await supabase.rpc('create_homework_essay_upload', {
    p_attempt_id: attemptId,
    p_question_id: questionId,
    p_mime_type: mimeType,
    // Số vượt int4 làm PostgREST trả lỗi ép kiểu thay vì IMAGE_TOO_LARGE.
    p_byte_size: Math.min(byteSize, 2_000_000_000),
  })
  if (error || !data) return rpcFailure(error?.message)

  const slot = data as { upload_id: string; storage_path: string; page_index: number }
  const { data: signed, error: signError } = await admin.storage
    .from(UPLOAD_BUCKET)
    .createSignedUploadUrl(slot.storage_path, { upsert: false })

  if (signError || !signed) {
    // Dòng `pending` để lại là vô hại: không tính là bài làm, và sau 10 phút không
    // còn giữ chỗ trong hạn mức ảnh.
    console.error('[homework essay-upload] cấp signed URL hỏng:', signError?.message ?? 'unknown')
    return json({ error: 'Không chuẩn bị được chỗ lưu ảnh.', code: 'SIGN_FAILED' }, 502)
  }

  return json({
    uploadId: slot.upload_id,
    path: slot.storage_path,
    token: signed.token,
    pageIndex: slot.page_index,
    code: 'OK',
  })
}

export async function DELETE(request: NextRequest) {
  const context = await open(request)
  if (!context.ok) return context.response
  const { body, supabase, admin } = context

  const { uploadId } = body
  if (typeof uploadId !== 'string' || !/^[0-9a-f-]{36}$/i.test(uploadId)) {
    return json({ error: 'Thiếu mã ảnh.', code: 'INVALID_BODY' }, 400)
  }

  const { data, error } = await supabase.rpc('delete_homework_essay_upload', { p_upload_id: uploadId })
  if (error || !data) return rpcFailure(error?.message)

  const result = data as { answered: boolean; storage_path: string }
  const { error: removeError } = await admin.storage.from(UPLOAD_BUCKET).remove([result.storage_path])
  if (removeError) {
    // Với học sinh ảnh đã bỏ xong (đã đánh dấu trong database). Tệp sót lại do job
    // `uploads-ttl` dọn; trả lỗi ở đây chỉ khiến các em bấm xoá lại một việc đã xong.
    console.error('[homework essay-upload] xoá tệp hỏng:', removeError.message)
  }

  return json({ answered: result.answered, code: 'OK' })
}
