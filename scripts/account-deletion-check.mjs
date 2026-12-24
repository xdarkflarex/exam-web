#!/usr/bin/env node
/**
 * Thử thật `POST /api/account/delete` qua HTTP, đúng đường app và trang web đi.
 *
 * VÌ SAO CẦN. Postflight của `20261229_student_account_deletion` chỉ đọc catalog.
 * Nó không thấy được trường hợp một trigger BEFORE DELETE trả NULL làm lệnh xoá
 * bị BỎ QUA lặng lẽ, hay một khoá ngoại sót làm mọi lần xoá hỏng. `AGENTS.md`
 * mục 8 đòi thử nhánh 401/403 và chủ sở hữu bằng request thật.
 *
 * CÁCH DÙNG
 *   node --env-file=.env scripts/account-deletion-check.mjs --base-url https://<web>
 *   node --env-file=.env scripts/account-deletion-check.mjs --base-url https://<web> --write
 *
 * Không có `--write`: chỉ các nhánh PHẢI BỊ CHẶN, không cần tài khoản nào, không
 * ghi gì: thiếu token → 401, thiếu xác nhận → 400, token rác → 401.
 *
 * Có `--write`: script TỰ TẠO tài khoản thử bằng service key (email
 * `account-delete-check+...@example.com`), không bao giờ đụng tài khoản thật:
 *   - một giáo viên thử → phải nhận 403, và vẫn còn nguyên sau đó;
 *   - một học sinh thử có hồ sơ, một mục tiêu và một câu đã lưu → xoá bằng chính
 *     token của nó, rồi ĐẾM LẠI: hồ sơ, mục tiêu, câu đã lưu, người dùng auth đều
 *     phải về 0.
 * Cuối cùng dọn mọi tài khoản thử còn sót, kể cả khi phép thử hỏng giữa chừng.
 *
 * MÃ THOÁT: 0 nếu mọi phép thử đạt, 1 nếu có phép không đạt.
 */

import { randomBytes } from 'node:crypto'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '')
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY

function arg(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const BASE_URL = arg('base-url')?.replace(/\/+$/, '')
const WRITE = process.argv.includes('--write')

if (!BASE_URL) {
  console.error('Thiếu --base-url (địa chỉ website đang chạy route xoá tài khoản).')
  process.exit(1)
}
if (WRITE && (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY)) {
  console.error('--write cần NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_KEY.')
  console.error('Chạy kèm --env-file=.env.')
  process.exit(1)
}

const CONFIRM = 'delete-my-account'
const endpoint = `${BASE_URL}/api/account/delete`
const results = []

function record(name, passed, detail) {
  results.push({ name, passed })
  console.log(`${passed ? '\x1b[32m✓ ĐẠT\x1b[0m' : '\x1b[31m✗ KHÔNG ĐẠT\x1b[0m'}  ${name}`)
  if (detail) console.log(`        ${detail}`)
}

async function callDelete({ token, body }) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = await res.json().catch(() => ({}))
  return { status: res.status, payload }
}

// ---------------------------------------------------------------------------
// Nhóm 1 — PHẢI BỊ CHẶN, không cần tài khoản
// ---------------------------------------------------------------------------

{
  const r = await callDelete({ body: { confirm: CONFIRM } })
  record('Không có token → 401', r.status === 401, `HTTP ${r.status} ${r.payload.code ?? ''}`)
}
{
  const r = await callDelete({ token: 'rac.khong.hop.le', body: {} })
  record('Thiếu xác nhận → 400', r.status === 400, `HTTP ${r.status} ${r.payload.code ?? ''}`)
}
{
  const r = await callDelete({ token: 'rac.khong.hop.le', body: { confirm: CONFIRM } })
  record('Token rác → 401', r.status === 401, `HTTP ${r.status} ${r.payload.code ?? ''}`)
}

// ---------------------------------------------------------------------------
// Nhóm 2 — có ghi, chỉ trên tài khoản thử do script tự tạo
// ---------------------------------------------------------------------------

const created = []

const adminHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
}

async function adminFetch(path, init = {}) {
  const res = await fetch(`${SUPABASE_URL}${path}`, { ...init, headers: { ...adminHeaders, ...init.headers } })
  const body = await res.json().catch(() => null)
  return { status: res.status, body }
}

async function createTestUser(role) {
  const email = `account-delete-check+${role}-${randomBytes(4).toString('hex')}@example.com`
  const password = `T${randomBytes(9).toString('base64url')}9a`
  const user = await adminFetch('/auth/v1/admin/users', {
    method: 'POST',
    body: JSON.stringify({ email, password, email_confirm: true }),
  })
  if (user.status >= 300 || !user.body?.id) throw new Error(`Không tạo được người dùng thử: HTTP ${user.status}`)
  created.push(user.body.id)

  const profile = await adminFetch('/rest/v1/profiles', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ id: user.body.id, email, role, full_name: `[account-delete-check] ${role}` }),
  })
  if (profile.status >= 300) throw new Error(`Không tạo được hồ sơ thử: HTTP ${profile.status}`)
  return { id: user.body.id, email }
}

/**
 * Lấy access token của tài khoản thử mà KHÔNG đi qua đăng nhập mật khẩu: nếu dự
 * án đã bật CAPTCHA (Turnstile) thì đăng nhập mật khẩu từ script luôn bị chặn.
 * Tạo magic link bằng service key rồi đổi nó lấy phiên.
 */
async function sessionToken(email) {
  const link = await adminFetch('/auth/v1/admin/generate_link', {
    method: 'POST',
    body: JSON.stringify({ type: 'magiclink', email }),
  })
  const hashed = link.body?.hashed_token ?? link.body?.properties?.hashed_token
  if (!hashed) throw new Error(`Không tạo được magic link: HTTP ${link.status}`)

  const res = await fetch(`${SUPABASE_URL}/auth/v1/verify`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'magiclink', token_hash: hashed }),
  })
  const body = await res.json().catch(() => null)
  if (!body?.access_token) throw new Error(`Không đổi được magic link lấy phiên: HTTP ${res.status}`)
  return body.access_token
}

async function countRows(table, column, id) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${column}=eq.${id}&select=${column}`, {
    headers: { ...adminHeaders, Prefer: 'count=exact', Range: '0-0' },
  })
  const range = res.headers.get('content-range') ?? ''
  const total = Number(range.split('/')[1])
  return Number.isFinite(total) ? total : -1
}

async function authUserExists(id) {
  const r = await adminFetch(`/auth/v1/admin/users/${id}`)
  return r.status === 200
}

async function cleanup() {
  for (const id of created) {
    await adminFetch(`/rest/v1/profiles?id=eq.${id}`, { method: 'DELETE' }).catch(() => undefined)
    await adminFetch(`/auth/v1/admin/users/${id}`, { method: 'DELETE' }).catch(() => undefined)
  }
}

if (WRITE) {
  try {
    // --- Giáo viên: phải bị từ chối và còn nguyên ---------------------------
    const teacher = await createTestUser('teacher')
    const teacherToken = await sessionToken(teacher.email)
    const t = await callDelete({ token: teacherToken, body: { confirm: CONFIRM } })
    record('Giáo viên tự xoá → 403', t.status === 403, `HTTP ${t.status} ${t.payload.code ?? ''}`)
    record(
      'Giáo viên vẫn còn hồ sơ và tài khoản sau khi bị từ chối',
      (await countRows('profiles', 'id', teacher.id)) === 1 && (await authUserExists(teacher.id))
    )

    // --- Học sinh: xoá bằng chính token của mình, rồi đếm lại ----------------
    const student = await createTestUser('student')

    const goal = await adminFetch('/rest/v1/user_goals', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ user_id: student.id, goal_type: 'total_exams', target_value: 1 }),
    })
    const question = await adminFetch('/rest/v1/questions?select=id&limit=1')
    const questionId = Array.isArray(question.body) ? question.body[0]?.id : undefined
    const bookmark = questionId
      ? await adminFetch('/rest/v1/question_bookmarks', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ user_id: student.id, question_id: questionId }),
        })
      : { status: 0 }
    console.log(
      `        dữ liệu thử: mục tiêu HTTP ${goal.status}, câu đã lưu HTTP ${bookmark.status || 'bỏ qua (không có câu hỏi nào)'}`
    )

    const studentToken = await sessionToken(student.email)
    const s = await callDelete({ token: studentToken, body: { confirm: CONFIRM } })
    record('Học sinh tự xoá → 200', s.status === 200 && s.payload.success === true, `HTTP ${s.status} ${s.payload.code ?? ''}`)

    const left = {
      profiles: await countRows('profiles', 'id', student.id),
      user_goals: await countRows('user_goals', 'user_id', student.id),
      question_bookmarks: await countRows('question_bookmarks', 'user_id', student.id),
    }
    record(
      'Không còn dòng nào của học sinh đã xoá',
      Object.values(left).every((n) => n === 0),
      JSON.stringify(left)
    )
    record('Không còn tài khoản đăng nhập của học sinh đã xoá', !(await authUserExists(student.id)))

    // Gọi lại bằng token cũ: tài khoản đã mất nên phải 401, không phải 500.
    const again = await callDelete({ token: studentToken, body: { confirm: CONFIRM } })
    record('Token của tài khoản đã xoá → 401', again.status === 401, `HTTP ${again.status}`)
  } catch (error) {
    record('Phép thử có ghi chạy hết', false, String(error?.message ?? error))
  } finally {
    await cleanup()
  }
} else {
  console.log('\n(Chưa thử nhánh cho qua — thêm --write để chạy trên tài khoản thử do script tự tạo.)')
}

const failed = results.filter((r) => !r.passed).length
console.log(`\nĐạt ${results.length - failed}/${results.length}.`)
process.exit(failed > 0 ? 1 : 0)
