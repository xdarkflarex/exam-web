/**
 * Dò câu trùng trong ngân hàng câu hỏi. Chỉ đọc, không ghi gì vào database.
 *
 *   npm run questions:duplicates -- --email <email giáo viên>
 *   npm run questions:duplicates -- --db "<bản sao app.db của question-bank>"
 *
 * Thêm `--out bao-cao.json` để ghi đủ mọi cặp ra file. File đó chứa cả nội dung
 * câu hỏi lẫn đáp án, đừng đưa vào git.
 *
 * VÌ SAO ĐĂNG NHẬP BẰNG TÀI KHOẢN THẬT chứ không dùng SUPABASE_SERVICE_KEY:
 * service key đi vòng qua toàn bộ RLS. Script này chỉ cần ĐỌC những câu mà
 * chính giáo viên đã đọc được trên giao diện, nên chạy bằng session của họ là
 * đủ, và nếu RLS có chặn gì thì script phải chịu chặn y như giao diện. Cùng khuôn
 * với `scripts/essay-ai-permission-check.mjs`.
 */

import { existsSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'

import { DIFFERENCE_LABELS, KIND_LABELS } from '../src/lib/questions/duplicates/labels.ts'
import {
  KIND_ORDER,
  canMergeInBulk,
  groupPairs,
  sameTemplateGroups,
  scanDuplicates,
} from '../src/lib/questions/duplicates/scan.ts'
import { readQuestionBank } from './question-bank-db.mjs'

const SHOWN_PER_KIND = 15

/** Lỗi người chạy tự sửa được: chỉ in câu báo, không in dấu vết ngăn xếp. */
class UsageError extends Error {}

function arg(name) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? (process.argv[index + 1] ?? null) : null
}

// ---------------------------------------------------------------------------
// Đọc câu hỏi
// ---------------------------------------------------------------------------

/**
 * Hỏi mật khẩu lúc chạy. Tham số dòng lệnh nằm lại trong lịch sử shell và hiện ở
 * danh sách tiến trình, nên `--password` chỉ dành cho lúc chạy tự động.
 */
async function askPassword(email) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await terminal.question(`Mật khẩu của ${email}: `)
  terminal.close()
  return answer.trim()
}

async function signIn(base, key, email) {
  const password = arg('password') ?? (await askPassword(email))
  const response = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!response.ok) {
    throw new UsageError(`Đăng nhập thất bại (${response.status}). Kiểm tra lại email và mật khẩu.`)
  }
  return (await response.json()).access_token
}

/**
 * Đọc hết bảng câu hỏi kèm đáp án, trừ câu đã gộp.
 *
 * PostgREST cắt mỗi lượt ở 1000 dòng hoặc ít hơn mà không báo lỗi, nên đi tiếp
 * theo số dòng thật sự nhận được và đối chiếu với tổng số, không đoán theo cỡ trang.
 */
async function readFromSupabase(email) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) {
    throw new UsageError('Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc NEXT_PUBLIC_SUPABASE_ANON_KEY trong .env.')
  }
  const base = url.replace(/\/+$/, '')
  const token = await signIn(base, key, email)
  const columns = 'id,question_type,content,tikz_code,tikz_image_url,answers(content,is_correct)'

  const questions = []
  let total = Infinity
  while (questions.length < total) {
    const query = `select=${columns}&merged_into=is.null&order=id&limit=1000&offset=${questions.length}`
    const response = await fetch(`${base}/rest/v1/questions?${query}`, {
      headers: { apikey: key, Authorization: `Bearer ${token}`, Prefer: 'count=exact' },
    })
    if (!response.ok) throw new Error(`Không đọc được bảng questions (${response.status}): ${await response.text()}`)
    const page = await response.json()
    total = Number(response.headers.get('content-range')?.split('/')[1])
    if (!Number.isFinite(total)) throw new Error('Máy chủ không cho biết tổng số câu, không chắc đã đọc đủ.')
    if (page.length === 0 && questions.length < total) {
      throw new Error(`Chỉ đọc được ${questions.length} trên ${total} câu.`)
    }
    questions.push(...page)
    console.error(`Đã tải ${questions.length}/${total} câu`)
  }

  if (questions.length > 0 && questions.every((question) => question.answers.length === 0)) {
    throw new UsageError('Tài khoản này không đọc được đáp án. Dùng tài khoản giáo viên hoặc quản trị.')
  }
  return questions
}

// ---------------------------------------------------------------------------
// In kết quả
// ---------------------------------------------------------------------------

const oneLine = (text, length) => {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim()
  return flat.length <= length ? flat : `${flat.slice(0, length)}…`
}

function describe({ kind, a, b }) {
  const side = (items) => (items.length > 0 ? oneLine(items.join(' · '), 80) : '(không có)')
  return `${DIFFERENCE_LABELS[kind]}: ${side(a)}  ↔  ${side(b)}`
}

function print(questions, scan, templates, seconds) {
  const contentOf = new Map(questions.map((question) => [question.id, question.content]))
  const groups = groupPairs(scan.pairs.filter(({ kind }) => kind === 'trung' || kind === 'viet_khac'))
  const spare = groups.reduce((sum, group) => sum + group.ids.length - 1, 0)

  for (const kind of KIND_ORDER) {
    const pairs = scan.pairs.filter((pair) => pair.kind === kind)
    if (pairs.length === 0) continue
    console.log(`\n── ${KIND_LABELS[kind].label.toUpperCase()}: ${pairs.length} cặp. ${KIND_LABELS[kind].hint}.`)
    for (const pair of pairs.slice(0, SHOWN_PER_KIND)) {
      console.log(`\n  ${pair.a}  ${oneLine(contentOf.get(pair.a), 90)}`)
      console.log(`  ${pair.b}  ${oneLine(contentOf.get(pair.b), 90)}`)
      for (const difference of pair.differences) console.log(`      ${describe(difference)}`)
    }
    if (pairs.length > SHOWN_PER_KIND) console.log(`\n  … còn ${pairs.length - SHOWN_PER_KIND} cặp, xem bằng --out`)
  }

  console.log(`\nĐã quét ${scan.scanned} câu trong ${seconds.toFixed(1).replace('.', ',')} giây.`)
  for (const kind of KIND_ORDER) {
    const count = scan.pairs.filter((pair) => pair.kind === kind).length
    console.log(`  ${KIND_LABELS[kind].label.padEnd(16)} ${String(count).padStart(5)} cặp`)
  }
  console.log(`  ${'Gộp loạt được'.padEnd(16)} ${String(scan.pairs.filter(canMergeInBulk).length).padStart(5)} cặp, chỉ khác cách gõ và từ đệm`)
  console.log(`  ${'Câu thừa'.padEnd(16)} ${String(spare).padStart(5)} câu, trong ${groups.length} nhóm trùng hoặc viết khác`)
  console.log(`  ${'Cùng dạng'.padEnd(16)} ${String(templates.length).padStart(5)} nhóm chỉ khác con số: giữ hết, nhưng đừng để chung một đề`)
}

async function main() {
  const db = arg('db')
  const email = arg('email')
  if (!db && !email) throw new UsageError('Cần --email <email giáo viên> hoặc --db "<bản sao app.db>".')
  if (db && !existsSync(db)) throw new UsageError(`Không thấy file ${db}`)
  const questions = db ? readQuestionBank(db) : await readFromSupabase(email)
  if (questions.length === 0) throw new UsageError('Không đọc được câu nào. Tài khoản có phải giáo viên không?')

  const started = performance.now()
  const scan = scanDuplicates(questions)
  const templates = sameTemplateGroups(questions, scan.pairs)
  print(questions, scan, templates, (performance.now() - started) / 1000)

  const out = arg('out')
  if (!out) return
  const byId = new Map(questions.map((question) => [question.id, question]))
  const pairs = scan.pairs.map((pair) => ({ ...pair, questionA: byId.get(pair.a), questionB: byId.get(pair.b) }))
  writeFileSync(out, JSON.stringify({ ...scan, pairs, sameTemplate: templates }, null, 2), 'utf8')
  console.log(`\nĐã ghi báo cáo đầy đủ: ${out}`)
}

try {
  await main()
} catch (error) {
  console.error(error instanceof UsageError ? error.message : error)
  process.exitCode = 1
}
