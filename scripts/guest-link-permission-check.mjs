#!/usr/bin/env node
/**
 * Test quyền của link làm bài cho khách (`20261213_guest_exam_links`) bằng anon
 * key và JWT THẬT, gọi thẳng PostgREST.
 *
 * VÌ SAO CẦN SCRIPT NÀY
 * Postflight đọc catalog (`has_function_privilege`, `pg_policies`): nó chứng minh
 * cấu hình, không chứng minh runtime chặn. Không dùng SQL Editor để kiểm: Editor
 * chạy bằng vai trò sở hữu, `auth.uid()` là NULL và RLS không áp.
 *
 * KHÔNG CẦN THƯ VIỆN: chỉ `fetch` của Node 18+.
 *
 * CÁCH DÙNG (tối thiểu, chỉ anon key + service key, không ghi gì):
 *   node --env-file=.env scripts/guest-link-permission-check.mjs
 *
 * Thêm các nhóm test bằng JWT lấy từ trình duyệt. Khi Turnstile đã bật, script
 * không tự tạo phiên khách được (CAPTCHA), nên:
 *   1. Mở một link khách ở cửa sổ ẩn danh, nhập tên, bấm bắt đầu.
 *   2. DevTools → Application → Local Storage → khoá `sb-<ref>-auth-token` →
 *      chép `access_token`. Làm tương tự với một tài khoản HỌC SINH THỬ (không
 *      dùng tài khoản học sinh thật) và một tài khoản admin nếu muốn nhóm admin.
 *   node --env-file=.env scripts/guest-link-permission-check.mjs \
 *     --guest-token <jwt khách> --link <token link khách đó đã nhận> \
 *     --student-token <jwt học sinh thử> \
 *     --admin-token <jwt admin> --exam-id <id một đề thi thử đã xuất bản>
 *
 * JWT truyền qua tham số, không ghi ra file. Script không in JWT.
 *
 * GHI DỮ LIỆU: nhóm admin TẠO một link nhãn "kiem-thu-quyen" rồi THU HỒI ngay
 * (dòng link nằm lại, trạng thái đã thu hồi). Các nhóm khác chỉ gửi câu ghi được
 * dựng để bị chặn; nếu một câu như vậy LỌT, script in ra để dọn tay.
 *
 * MÃ THOÁT: 0 nếu mọi test đạt, 1 nếu có test không đạt.
 */

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY

const args = process.argv.slice(2)
function arg(name) {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && i + 1 < args.length ? args[i + 1] : null
}

const guestToken = arg('guest-token')
const linkToken = arg('link')
const studentToken = arg('student-token')
const adminToken = arg('admin-token')
const examId = arg('exam-id')

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
  console.error('Thiếu NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY hoặc SUPABASE_SERVICE_KEY.')
  console.error('Chạy kèm --env-file=.env.')
  process.exit(1)
}

const RANDOM_TOKEN = 'ffffffffffffffffffffffffffffffff'
let failures = 0
let passes = 0

function headersFor(jwt) {
  return {
    apikey: jwt === SERVICE_KEY ? SERVICE_KEY : ANON_KEY,
    Authorization: `Bearer ${jwt ?? ANON_KEY}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  }
}

async function call(method, path, jwt, body) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: headersFor(jwt),
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  return { status: response.status, ok: response.ok, json, text }
}

const rpc = (fn, jwt, body = {}) => call('POST', `rpc/${fn}`, jwt, body)

function report(name, passed, detail) {
  if (passed) {
    passes += 1
    console.log(`  ĐẠT   ${name}`)
  } else {
    failures += 1
    console.log(`  TRƯỢT ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

function short(result) {
  return `HTTP ${result.status} ${result.text.slice(0, 160)}`
}

/** Bị chặn: không 2xx. */
async function expectDenied(name, promise) {
  const result = await promise
  report(name, !result.ok, short(result))
  return result
}

/** Bị chặn VỚI đúng mã lỗi trong message. */
async function expectError(name, promise, code) {
  const result = await promise
  report(name, !result.ok && result.text.includes(code), short(result))
  return result
}

async function main() {
  console.log('Nhóm A — chưa đăng nhập (anon key)')
  await expectDenied('anon không đọc được bảng guest_exam_links', call('GET', 'guest_exam_links?select=id&limit=1', null))
  await expectDenied('anon không đọc được bảng guest_ai_usage', call('GET', 'guest_ai_usage?select=attempt_id&limit=1', null))
  await expectDenied('anon không tạo được link', rpc('create_guest_exam_link', null, { p_exam_id: 'x' }))
  await expectDenied('anon không thu hồi được link', rpc('revoke_guest_exam_link', null, { p_link_id: '00000000-0000-0000-0000-000000000000' }))
  await expectDenied('anon không nhận được link', rpc('claim_guest_link', null, { p_token: RANDOM_TOKEN, p_name: 'Kiểm thử' }))
  await expectDenied('anon không tự vào đề được', rpc('start_self_guest_attempt', null, { p_exam_id: 'x', p_name: 'Kiểm thử' }))
  await expectDenied('anon không gọi được guest_ai_claim_slot', rpc('guest_ai_claim_slot', null, {
    p_attempt_id: 'x', p_ip_hash: 'a'.repeat(64), p_max_per_user: 99, p_max_per_ip: 99, p_max_global: 99,
  }))
  await expectDenied('anon không gọi được guest_uploads_due_for_purge', rpc('guest_uploads_due_for_purge', null, { p_limit: 1 }))
  await expectDenied('anon không gọi được exam_attempt_bundle_internal', rpc('exam_attempt_bundle_internal', null, { p_attempt_id: 'x' }))
  await expectDenied('anon không gọi được ensure_guest_profile_internal', rpc('ensure_guest_profile_internal', null, { p_name: 'Kiểm thử' }))
  {
    const result = await rpc('get_guest_link_state', null, { p_token: RANDOM_TOKEN })
    report('anon đọc trạng thái link lạ → not_found', result.ok && result.json?.state === 'not_found', short(result))
  }
  {
    const result = await rpc('get_guest_link_state', null, { p_token: "' OR 1=1 --" })
    report('anon gửi token sai định dạng → not_found', result.ok && result.json?.state === 'not_found', short(result))
  }
  await expectError('anon xem kết quả link lạ → LINK_NOT_FOUND', rpc('get_guest_link_result', null, { p_token: RANDOM_TOKEN }), 'LINK_NOT_FOUND')
  await expectDenied('anon không gọi được get_exam_attempt_questions (chỉ authenticated)', rpc('get_exam_attempt_questions', null, { p_attempt_id: 'x' }))

  console.log('\nNhóm V — service_role (server)')
  {
    const result = await rpc('guest_ai_claim_slot', SERVICE_KEY, {
      p_attempt_id: 'khong-ton-tai', p_ip_hash: 'a'.repeat(64), p_max_per_user: 2, p_max_per_ip: 5, p_max_global: 100,
    })
    report('guest_ai_claim_slot với bài không có → ATTEMPT_NOT_FOUND, không ghi', result.ok && result.json === 'ATTEMPT_NOT_FOUND', short(result))
  }
  await expectError('guest_ai_claim_slot từ chối ip_hash sai định dạng', rpc('guest_ai_claim_slot', SERVICE_KEY, {
    p_attempt_id: 'x', p_ip_hash: 'khong-phai-hex', p_max_per_user: 2, p_max_per_ip: 5, p_max_global: 100,
  }), 'INVALID_IP_HASH')
  {
    const result = await rpc('guest_uploads_due_for_purge', SERVICE_KEY, { p_limit: 1 })
    report('guest_uploads_due_for_purge chạy được (chỉ đọc)', result.ok && Array.isArray(result.json), short(result))
  }
  await expectDenied('service_role không đọc thẳng bảng guest_ai_usage', call('GET', 'guest_ai_usage?select=attempt_id&limit=1', SERVICE_KEY))

  if (guestToken) {
    console.log('\nNhóm G — phiên khách')
    {
      const result = await call('GET', 'guest_exam_links?select=id&limit=5', guestToken)
      report('khách đọc bảng guest_exam_links → 0 dòng (chỉ admin đọc)', result.ok && Array.isArray(result.json) && result.json.length === 0, short(result))
    }
    await expectError('khách không tạo được link', rpc('create_guest_exam_link', guestToken, { p_exam_id: 'x' }), 'FORBIDDEN')
    await expectDenied('khách không gọi được guest_ai_claim_slot', rpc('guest_ai_claim_slot', guestToken, {
      p_attempt_id: 'x', p_ip_hash: 'a'.repeat(64), p_max_per_user: 99, p_max_per_ip: 99, p_max_global: 99,
    }))
    await expectDenied('khách không gọi được exam_attempt_bundle_internal', rpc('exam_attempt_bundle_internal', guestToken, { p_attempt_id: 'x' }))
    await expectError('khách nhận link không tồn tại → LINK_NOT_FOUND', rpc('claim_guest_link', guestToken, { p_token: RANDOM_TOKEN, p_name: 'Kiểm thử' }), 'LINK_NOT_FOUND')

    const me = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${guestToken}` } })
    const meJson = me.ok ? await me.json() : null
    const guestId = meJson?.id
    report('JWT khách là phiên ẩn danh', meJson?.is_anonymous === true, `HTTP ${me.status}`)

    if (guestId) {
      const profile = await call('GET', `profiles?select=role,access_tier,is_guest,class_id&id=eq.${guestId}`, guestToken)
      const row = Array.isArray(profile.json) ? profile.json[0] : null
      report('hồ sơ khách: student, basic, is_guest, không lớp',
        row?.role === 'student' && row?.access_tier === 'basic' && row?.is_guest === true && row?.class_id === null,
        short(profile))

      const flip = await call('PATCH', `profiles?id=eq.${guestId}`, guestToken, { is_guest: false })
      report('khách không tự bỏ cờ is_guest', !flip.ok, short(flip))
      if (flip.ok) console.log(`    DỌN: UPDATE public.profiles SET is_guest = true WHERE id = '${guestId}';`)

      const attempts = await call('GET', `exam_attempts?select=id&student_id=eq.${guestId}&limit=1`, guestToken)
      const attemptId = Array.isArray(attempts.json) ? attempts.json[0]?.id : null
      if (attemptId) {
        const score = await call('PATCH', `exam_attempts?id=eq.${attemptId}`, guestToken, { score: 10 })
        report('khách không tự ghi điểm bài của mình', !score.ok || (Array.isArray(score.json) && score.json.length === 0), short(score))
      } else {
        console.log('  BỎ QUA khách ghi điểm: phiên khách chưa có bài làm')
      }
    }

    if (linkToken) {
      const state = await rpc('get_guest_link_state', guestToken, { p_token: linkToken })
      report('khách đọc link của mình → is_owner', state.ok && state.json?.is_owner === true, short(state))
      const anonState = await rpc('get_guest_link_state', null, { p_token: linkToken })
      report('người khác đọc link đó → không có is_owner, không có attempt_id',
        anonState.ok && anonState.json?.is_owner === false && anonState.json?.attempt_id === null, short(anonState))
    }
  } else {
    console.log('\nBỎ QUA nhóm G: không có --guest-token')
  }

  if (studentToken) {
    console.log('\nNhóm S — tài khoản học sinh thật (thử)')
    if (linkToken) {
      await expectError('tài khoản thật không nhận link khách', rpc('claim_guest_link', studentToken, { p_token: linkToken, p_name: 'Kiểm thử' }), 'GUEST_SESSION_REQUIRED')
    }
    await expectError('tài khoản thật không tự vào đề kiểu khách', rpc('start_self_guest_attempt', studentToken, { p_exam_id: 'x', p_name: 'Kiểm thử' }), 'GUEST_SESSION_REQUIRED')
    await expectError('học sinh không tạo được link', rpc('create_guest_exam_link', studentToken, { p_exam_id: 'x' }), 'FORBIDDEN')
    {
      const result = await call('GET', 'guest_exam_links?select=id&limit=5', studentToken)
      report('học sinh đọc bảng guest_exam_links → 0 dòng', result.ok && Array.isArray(result.json) && result.json.length === 0, short(result))
    }
  } else {
    console.log('\nBỎ QUA nhóm S: không có --student-token')
  }

  if (adminToken && examId) {
    console.log('\nNhóm AD — admin (GHI một link thử rồi thu hồi)')
    const created = await rpc('create_guest_exam_link', adminToken, { p_exam_id: examId, p_student_label: 'kiem-thu-quyen', p_valid_days: 1 })
    const token = created.json?.token
    report('admin tạo được link', created.ok && typeof token === 'string' && /^[0-9a-f]{32}$/.test(token), short(created))
    await expectError('admin không tạo được link hạn 0 ngày', rpc('create_guest_exam_link', adminToken, { p_exam_id: examId, p_valid_days: 0 }), 'INVALID_VALID_DAYS')
    if (typeof token === 'string') {
      const unused = await rpc('get_guest_link_state', null, { p_token: token })
      report('link mới → unused', unused.ok && unused.json?.state === 'unused', short(unused))
      const revoked = await rpc('revoke_guest_exam_link', adminToken, { p_link_id: created.json.id })
      report('admin thu hồi được link', revoked.ok && revoked.json === true, short(revoked))
      const after = await rpc('get_guest_link_state', null, { p_token: token })
      report('link đã thu hồi → revoked', after.ok && after.json?.state === 'revoked', short(after))
      if (guestToken) {
        await expectError('khách không nhận được link đã thu hồi', rpc('claim_guest_link', guestToken, { p_token: token, p_name: 'Kiểm thử' }), 'LINK_REVOKED')
      }
    }
  } else {
    console.log('\nBỎ QUA nhóm AD: cần cả --admin-token và --exam-id')
  }

  console.log(`\n${passes} đạt, ${failures} trượt`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch((error) => {
  console.error('Lỗi không mong đợi:', error instanceof Error ? error.message : error)
  process.exit(1)
})
