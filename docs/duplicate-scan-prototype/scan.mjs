// Quét cả kho một lượt, in số cặp theo loại rồi chấm với các cặp đã đọc tay trong labels.json.
// Chạy: node --no-warnings docs/duplicate-scan-prototype/scan.mjs "<đường dẫn app.db>" [tệp kết quả .json]
import { readFileSync, writeFileSync } from 'node:fs'
import { load } from './load.mjs'
import { features, candidates, optionDf } from './engine.mjs'
import { classify, differences } from './rules.mjs'

const [, , dbPath, outPath] = process.argv
if (!dbPath) {
  console.error('Thiếu đường dẫn tới app.db của question-bank.')
  process.exit(1)
}

const started = performance.now()
const F = load(dbPath).map(features)
const { list, n: byChannel } = candidates(F)
const df = optionDf(F)
const found = []
for (const [i, j] of list) {
  const r = classify(F[i], F[j], { dfA: df.get(F[i].ansKey), dfB: df.get(F[j].ansKey) })
  if (r) found.push({ a: F[i].id, b: F[j].id, type: F[i].type, tier: r.tier, why: r.why, lech: differences(F[i], F[j]).map(d => d.loai) })
}
console.log(`${F.length} câu, ${list.length} cặp ứng viên, ${found.length} cặp được báo, ${((performance.now() - started) / 1000).toFixed(1)} giây`)
console.log('Ứng viên mới theo từng đường:', byChannel)

const byTier = {}
for (const r of found) {
  const row = (byTier[r.tier] ??= { tong: 0, khong_lech: 0, co_lech: 0 })
  row.tong++
  row[r.lech.length ? 'co_lech' : 'khong_lech']++
}
console.table(byTier)

const keyOf = (a, b) => [a, b].sort().join('|')
const labels = new Map(JSON.parse(readFileSync(new URL('./labels.json', import.meta.url), 'utf8')).map(([a, b, l]) => [keyOf(a, b), l]))
const reported = new Map(found.map(r => [keyOf(r.a, r.b), r.tier]))
const cross = {}
for (const [k, tier] of reported) {
  const l = labels.get(k) ?? 'chua_doc'
  cross[tier] ??= {}
  cross[tier][l] = (cross[tier][l] ?? 0) + 1
}
console.log('Đối chiếu với nhãn đọc tay (D cùng một câu, V biến thể, K cùng câu nhưng lệch đáp án, N không trùng):')
console.table(cross)
console.log('Bỏ sót (nhãn D hoặc K mà không báo):', [...labels].filter(([k, l]) => 'DK'.includes(l) && !reported.has(k)).map(([k]) => k))
console.log('Báo nhầm (nhãn N mà vẫn báo):', [...labels].filter(([k, l]) => l === 'N' && reported.has(k)).map(([k]) => k))

if (outPath) writeFileSync(outPath, JSON.stringify(found, null, 1))
