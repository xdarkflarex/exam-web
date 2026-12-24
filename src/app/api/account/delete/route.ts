import { createClient as createAdminClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import {
  canSelfDelete,
  chunk,
  ESSAY_UPLOAD_BUCKET,
  hasDeletionConfirm,
  isDeletionFunctionReady,
  mapDeletionRpcError,
  readBearerToken,
  STORAGE_REMOVE_BATCH,
  uniquePaths,
} from '@/lib/account/deletion'

/**
 * POST /api/account/delete
 *
 * Học sinh tự xoá tài khoản của mình. Google Play và App Store bắt buộc có tính
 * năng này với app có tạo tài khoản. Gọi từ app điện thoại và từ trang
 * `/xoa-tai-khoan`.
 *
 * XÁC THỰC: `Authorization: Bearer <access_token>` của chính người cần xoá. Id
 * người dùng lấy từ token qua `auth.getUser`, KHÔNG BAO GIỜ từ body — body chỉ
 * mang giá trị xác nhận chống gọi nhầm. Xem `src/lib/account/deletion.ts`.
 *
 * BA BƯỚC, ĐÚNG THỨ TỰ NÀY:
 *
 *   1. Xoá tệp ảnh bài làm trên Storage.
 *   2. Gọi `delete_student_account_data` — xoá mọi dòng trong `public` rồi xoá
 *      hồ sơ, trong một transaction.
 *   3. Xoá người dùng trong `auth.users`.
 *
 * Vì sao TỆP TRƯỚC, DỮ LIỆU SAU. Job dọn ảnh (`/api/essay-ai/uploads-ttl`) tìm
 * tệp qua hai bảng `essay_answer_uploads` và `homework_answer_uploads`. Xoá dòng
 * trước mà xoá tệp hỏng thì tệp mất chỉ mục — không job nào tìm thấy để dọn, ảnh
 * chữ viết tay của học sinh nằm lại trên Storage mãi mãi. Làm ngược lại, nếu
 * bước 2 hỏng sau khi tệp đã xoá, thì mất đúng những ảnh người dùng đang muốn
 * xoá, tài khoản còn nguyên, bấm lại là xong. Hỏng kiểu thứ hai vô hại hơn hẳn.
 *
 * Vì sao `auth.users` SAU CÙNG. Hỏng ở bước 3 thì còn một tài khoản đăng nhập
 * được nhưng không có hồ sơ. Gọi lại là đủ: bước 1 không còn tệp, bước 2 thấy
 * không có hồ sơ và trả về luôn, bước 3 chạy lại.
 *
 * CHỈ HỌC SINH: kiểm ở đây trước khi chạm vào tệp nào, và hàm SQL kiểm lần nữa.
 */

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

function fail(status: number, code: string, error: string) {
  return json({ success: false, code, error }, status)
}

/** Bảng chưa có trên database (migration chưa nạp) thì coi như không có tệp. */
function isMissingTable(error: { code?: string } | null): boolean {
  return error?.code === '42P01' || error?.code === 'PGRST205'
}

export async function POST(request: NextRequest) {
  const token = readBearerToken(request.headers.get('authorization'))
  if (!token) {
    return fail(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập để xoá tài khoản.')
  }

  let body: unknown = null
  try {
    body = await request.json()
  } catch {
    // Body không phải JSON: coi như thiếu xác nhận.
  }
  if (!hasDeletionConfirm(body)) {
    return fail(400, 'CONFIRM_REQUIRED', 'Thiếu bước xác nhận xoá tài khoản.')
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_KEY
  if (!url || !serviceKey) {
    return fail(503, 'SERVER_CONFIG_ERROR', 'Hệ thống chưa sẵn sàng để xoá tài khoản. Vui lòng thử lại sau.')
  }

  const admin = createAdminClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // Token phải là phiên còn sống của một người dùng có thật. `getUser` hỏi
  // thẳng Supabase Auth — không tự giải mã JWT, nên token đã thu hồi cũng bị từ chối.
  const { data: userData, error: userError } = await admin.auth.getUser(token)
  const user = userData?.user
  if (userError || !user) {
    return fail(401, 'UNAUTHENTICATED', 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại rồi thử lại.')
  }

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) {
    console.error('[account-delete] đọc hồ sơ lỗi:', profileError.code)
    return fail(500, 'PROFILE_READ_FAILED', 'Chưa xoá được tài khoản. Không có gì bị xoá. Vui lòng thử lại.')
  }
  if (!canSelfDelete(profile?.role ?? null)) {
    return fail(
      403,
      'ONLY_STUDENT',
      'Tài khoản giáo viên hoặc quản trị không tự xoá được. Liên hệ quản trị hệ thống.'
    )
  }

  // --- Hàm xoá đã nạp chưa? -------------------------------------------------
  // Phải hỏi TRƯỚC bước 1: migration chưa nạp mà cứ đi tiếp thì ảnh của học sinh
  // mất rồi mới biết là không xoá được tài khoản. Gọi với null không chạm vào gì.
  const { error: probeError } = await admin.rpc('delete_student_account_data', { p_user_id: null })
  if (!isDeletionFunctionReady(probeError?.message)) {
    console.error('[account-delete] hàm xoá chưa sẵn sàng:', probeError?.message ?? 'không báo lỗi')
    return fail(
      503,
      'NOT_READY',
      'Tính năng xoá tài khoản chưa sẵn sàng trên hệ thống. Không có gì bị xoá. Vui lòng thử lại sau.'
    )
  }

  // --- Bước 1: tệp ảnh ------------------------------------------------------
  const [essayUploads, homeworkUploads] = await Promise.all([
    admin.from('essay_answer_uploads').select('storage_path').eq('student_id', user.id),
    admin.from('homework_answer_uploads').select('storage_path').eq('student_id', user.id),
  ])

  for (const result of [essayUploads, homeworkUploads]) {
    if (result.error && !isMissingTable(result.error)) {
      console.error('[account-delete] đọc danh sách ảnh lỗi:', result.error.code)
      return fail(500, 'UPLOAD_LIST_FAILED', 'Chưa xoá được tài khoản. Không có gì bị xoá. Vui lòng thử lại.')
    }
  }

  const paths = uniquePaths(
    ((essayUploads.data ?? []) as Array<{ storage_path: string | null }>).map((row) => row.storage_path),
    ((homeworkUploads.data ?? []) as Array<{ storage_path: string | null }>).map((row) => row.storage_path)
  )

  for (const batch of chunk(paths, STORAGE_REMOVE_BATCH)) {
    // Tệp đã bị job TTL dọn từ trước thì Storage chỉ bỏ qua — gọi lại an toàn.
    const { error: removeError } = await admin.storage.from(ESSAY_UPLOAD_BUCKET).remove(batch)
    if (removeError) {
      console.error('[account-delete] xoá ảnh lỗi:', removeError.message)
      return fail(
        502,
        'UPLOAD_DELETE_FAILED',
        'Chưa xoá xong ảnh bài làm. Tài khoản vẫn còn nguyên — vui lòng thử lại sau ít phút.'
      )
    }
  }

  // --- Bước 2: dữ liệu và hồ sơ ---------------------------------------------
  const { error: rpcError } = await admin.rpc('delete_student_account_data', {
    p_user_id: user.id,
  })
  if (rpcError) {
    console.error('[account-delete] hàm xoá dữ liệu lỗi:', rpcError.message)
    const mapped = mapDeletionRpcError(rpcError.message)
    return fail(mapped.status, mapped.code, mapped.message)
  }

  // --- Bước 3: tài khoản đăng nhập ------------------------------------------
  const { error: authDeleteError } = await admin.auth.admin.deleteUser(user.id)
  if (authDeleteError) {
    console.error('[account-delete] xoá auth.users lỗi:', authDeleteError.message)
    return fail(
      500,
      'AUTH_DELETE_FAILED',
      'Đã xoá dữ liệu học tập nhưng chưa xoá được tài khoản đăng nhập. Bấm xoá lại một lần nữa.'
    )
  }

  return json({ success: true })
}
