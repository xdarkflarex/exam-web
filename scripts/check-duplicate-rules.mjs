/**
 * Kiểm luật dò câu trùng trên kho thật. Chỉ đọc.
 *
 * Chạy sau mỗi lần sửa `src/lib/questions/duplicates/`:
 *
 *   npm run questions:duplicates:check -- "<bản sao app.db của question-bank>"
 *
 * Bốn phép kiểm, sai một phép là thoát với mã 1:
 *
 *  1. Tự kiểm bộ chuẩn hoá: trong một câu, hai phương án khác nhau không được ra
 *     cùng một khoá. Phép này từng lộ 72 cặp bị gộp nhầm, như [-3;3] với (-3;3).
 *  2. Đối xứng: đổi chỗ hai câu, hay đảo thứ tự cả kho, không đổi kết quả.
 *  3. Nhãn đọc tay: không báo cặp nào đã đọc là khác nhau, không bỏ sót thêm.
 *  4. Phép thử biến thể: sửa một chỗ trong câu thật rồi xem luật xếp loại ra sao.
 *
 * `npm test` đã kiểm cùng các tính chất này trên câu tự soạn. Script này thêm hàng
 * nghìn câu thật, với đủ kiểu gõ mà câu tự soạn không nghĩ ra hết.
 */

import { existsSync, readFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { fileURLToPath } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

import {
  MISREAD_STEM,
  OTHER_QUESTION,
  SAME_QUESTION,
  WRONG_KEY,
  seededRandom,
  shuffle,
} from '../fixtures/question-duplicates/mutations.ts'
import { featuresOf } from '../src/lib/questions/duplicates/features.ts'
import { candidatePairs } from '../src/lib/questions/duplicates/candidates.ts'
import { classifyPair } from '../src/lib/questions/duplicates/rules.ts'
import { canMergeInBulk, checkIncoming, scanDuplicates } from '../src/lib/questions/duplicates/scan.ts'
import { readQuestionBank } from './question-bank-db.mjs'

const SEED = 2027

/** Bốn cặp máy chưa bắt được, đã biết: viết lại bằng lời khác hoặc biến đổi đại số. */
const KNOWN_MISSES = 4

/**
 * Mỗi phép thử: điều kiện phải đạt, tính theo tỉ lệ trên số câu đã sửa.
 * Mức của hai phép có gõ sai thấp hơn vì ba chữ sai trong một đề ngắn có thể rơi
 * đúng vào từ mang nghĩa; đo 2026-12-27 là 95 % và 93,5 %.
 */
const TRIALS = {
  doi_nguon: { change: SAME_QUESTION.doi_nguon, need: (t) => t.trung === t.n, want: 'mọi câu ra "trung"' },
  dao_phuong_an: { change: SAME_QUESTION.dao_phuong_an, need: (t) => t.trung === t.n, want: 'mọi câu ra "trung"' },
  cach_viet: { change: SAME_QUESTION.cach_viet, need: (t) => t.trung >= 0.995 * t.n, want: 'ít nhất 99,5 % ra "trung"' },
  loi_go: { change: SAME_QUESTION.loi_go, need: (t) => t.trung + t.viet_khac >= 0.91 * t.n, want: 'bắt được ít nhất 91 %' },
  tat_ca: { change: SAME_QUESTION.tat_ca, need: (t) => t.trung + t.viet_khac >= 0.91 * t.n, want: 'bắt được ít nhất 91 %' },
  doi_so_giu_dap_an: { change: MISREAD_STEM.doi_so_giu_dap_an, need: neverSilent, want: 'không "trung", không gộp loạt' },
  dao_so_giu_dap_an: { change: MISREAD_STEM.dao_so_giu_dap_an, need: neverSilent, want: 'không "trung", không gộp loạt' },
  doi_dau_giu_dap_an: { change: MISREAD_STEM.doi_dau_giu_dap_an, need: neverSilent, want: 'không "trung", không gộp loạt' },
  doi_tu_giu_dap_an: { change: MISREAD_STEM.doi_tu_giu_dap_an, need: neverSilent, want: 'không "trung", không gộp loạt' },
  doi_so_doi_dap_an: { change: OTHER_QUESTION.doi_so_doi_dap_an, need: neverSame, want: 'không "trung", không "viet_khac"' },
  doi_tu_doi_dap_an: { change: OTHER_QUESTION.doi_tu_doi_dap_an, need: neverSame, want: 'không "trung", không "viet_khac"' },
  doi_dap_an: { change: WRONG_KEY.doi_dap_an, need: (t) => t.lech_dap_an === t.n, want: 'mọi câu ra "lech_dap_an"' },
}

function neverSilent(tally) {
  return tally.trung === 0 && tally.gop_loat === 0
}
function neverSame(tally) {
  return tally.trung === 0 && tally.viet_khac === 0
}

function runTrial(name, questions, bank, count) {
  const random = seededRandom(SEED)
  const mutants = []
  const sourceOf = new Map()
  // Đề nhắc tới hình mà kho không có hình thì máy cố ý không kết luận "trung".
  const missingFigure = new Set(bank.filter((item) => item.figureMissing).map((item) => item.id))
  const usable = questions.filter((question) => !missingFigure.has(question.id))
  for (const question of shuffle(usable, random)) {
    if (mutants.length >= count) break
    const changed = TRIALS[name].change(question, random)
    if (!changed) continue
    const id = `~${mutants.length}`
    mutants.push({ ...changed, id })
    sourceOf.set(id, question.id)
  }
  const tally = { n: mutants.length, trung: 0, viet_khac: 0, lech_dap_an: 0, khac: 0, khong_bao: 0, gop_loat: 0 }
  for (const { id, pairs } of checkIncoming(mutants, bank)) {
    const source = sourceOf.get(id)
    const pair = pairs.find((item) => item.a === source || item.b === source)
    const kind = !pair ? 'khong_bao' : pair.kind in tally ? pair.kind : 'khac'
    tally[kind]++
    if (pair && canMergeInBulk(pair)) tally.gop_loat++
  }
  return tally
}

async function main() {
  const args = process.argv.slice(2)
  const path = args.find((arg) => !arg.startsWith('--'))
  const countAt = args.indexOf('--count')
  const count = countAt >= 0 ? Number(args[countAt + 1]) : 1200
  if (!path || !existsSync(path)) {
    console.error(path ? `Không thấy file ${path}` : 'Thiếu đường dẫn. Ví dụ:')
    console.error('  npm run questions:duplicates:check -- "D:/ban-sao/app.db"')
    process.exit(1)
  }

  const trials = startTrials(path, count)
  const questions = readQuestionBank(path)
  const bank = questions.map(featuresOf)
  const failures = []
  const report = (ok, text) => {
    console.log(`${ok ? 'ĐẠT ' : 'HỎNG'} ${text}`)
    if (!ok) failures.push(text)
  }

  const clashes = normalizerClashes(bank)
  report(clashes.length === 0, `Bộ chuẩn hoá: ${clashes.length} cặp phương án khác nhau bị gộp nhầm`)
  for (const [id, a, b] of clashes.slice(0, 10)) console.log(`       ${id}: ${a.slice(0, 70)}  ##  ${b.slice(0, 70)}`)

  const started = performance.now()
  const scan = scanDuplicates(questions)
  const seconds = ((performance.now() - started) / 1000).toFixed(1)
  const byKind = Object.entries(Object.groupBy(scan.pairs, (pair) => pair.kind))
    .map(([kind, list]) => `${kind} ${list.length}`)
    .join(', ')
  console.log(`     Quét ${scan.scanned} câu, so ${scan.compared} cặp, báo ${scan.pairs.length} cặp trong ${seconds} giây: ${byKind}`)
  console.log(`     Gộp hàng loạt được: ${scan.pairs.filter(canMergeInBulk).length} cặp`)

  const oneWay = candidatePairs(bank).filter(
    ([i, j]) => classifyPair(bank[i], bank[j])?.kind !== classifyPair(bank[j], bank[i])?.kind
  )
  report(oneWay.length === 0, `Đối xứng: ${oneWay.length} cặp đổi loại khi đổi chỗ hai câu`)
  const reversed = scanDuplicates([...questions].reverse())
  report(
    JSON.stringify(reversed.pairs) === JSON.stringify(scan.pairs),
    'Thứ tự câu trong kho không ảnh hưởng tới kết quả'
  )

  checkLabels(scan, new Set(questions.map((question) => question.id)), report)

  const results = await trials
  for (const [name, { need, want }] of Object.entries(TRIALS)) {
    const tally = results.get(name)
    const { n, ...counts } = tally
    const shown = Object.entries(counts).filter(([, value]) => value > 0).map(([key, value]) => `${key} ${value}`)
    report(n > 0 && need(tally), `${name.padEnd(18)} ${String(n).padStart(4)} câu, cần ${want}: ${shown.join(', ')}`)
  }

  console.log(failures.length === 0 ? '\nMọi phép kiểm đều đạt.' : `\n${failures.length} phép kiểm HỎNG.`)
  process.exitCode = failures.length === 0 ? 0 : 1
}

/** Mỗi phép thử không phụ thuộc phép khác, nên chia cho vài luồng. */
async function startTrials(path, count) {
  const names = Object.keys(TRIALS)
  const lanes = Math.min(4, Math.max(1, cpus().length - 2))
  const results = new Map()
  await Promise.all(
    Array.from(
      { length: lanes },
      (_, lane) =>
        new Promise((resolve, reject) => {
          const worker = new Worker(fileURLToPath(import.meta.url), {
            workerData: { path, count, names: names.filter((_, i) => i % lanes === lane) },
          })
          worker.on('message', ({ name, tally }) => results.set(name, tally))
          worker.on('error', reject)
          worker.on('exit', resolve)
        })
    )
  )
  return results
}

function normalizerClashes(bank) {
  const plain = (text) => text.replace(/[\s.$]+/g, '')
  const clashes = []
  for (const question of bank) {
    const seen = new Map()
    for (const { key, source } of question.answers) {
      const raw = plain(source)
      if (seen.has(key) && seen.get(key) !== raw) clashes.push([question.id, seen.get(key), raw])
      else seen.set(key, raw)
    }
  }
  return clashes
}

function checkLabels(scan, ids, report) {
  const url = new URL('../fixtures/question-duplicates/labels.json', import.meta.url)
  const keyOf = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`)
  const labels = JSON.parse(readFileSync(url, 'utf8')).filter(([a, b]) => ids.has(a) && ids.has(b))
  const reported = new Set(scan.pairs.map(({ a, b }) => keyOf(a, b)))
  const wrong = labels.filter(([a, b, label]) => label === 'N' && reported.has(keyOf(a, b)))
  const missed = labels.filter(([a, b, label]) => 'DK'.includes(label) && !reported.has(keyOf(a, b)))
  report(wrong.length === 0, `Nhãn đọc tay (${labels.length} cặp còn trong kho): báo nhầm ${wrong.length}`)
  report(missed.length <= KNOWN_MISSES, `Nhãn đọc tay: bỏ sót ${missed.length}, trước đây ${KNOWN_MISSES}`)
  for (const [a, b] of [...wrong, ...missed].slice(0, 12)) console.log(`       ${a}  ${b}`)
}

if (isMainThread) {
  await main()
} else {
  const { path, names, count } = workerData
  const questions = readQuestionBank(path)
  const bank = questions.map(featuresOf)
  for (const name of names) parentPort.postMessage({ name, tally: runTrial(name, questions, bank, count) })
}
