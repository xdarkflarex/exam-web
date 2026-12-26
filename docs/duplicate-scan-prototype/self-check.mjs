// Tự kiểm bộ chuẩn hoá: trong một câu, hai phương án (hoặc hai ý) khác nhau không được ra cùng một khoá.
// Chạy: node --no-warnings docs/duplicate-scan-prototype/self-check.mjs "<đường dẫn app.db>"
import { load } from './load.mjs'
import { features } from './engine.mjs'

const plain = s => String(s ?? '').replace(/[\s.$]+/g, '')
const clashes = []
for (const f of load(process.argv[2]).map(features)) {
  const seen = new Map()
  f.stm.forEach((key, i) => {
    const raw = plain(f.q.answers[i].content)
    if (seen.has(key) && seen.get(key) !== raw) clashes.push([f.id, seen.get(key), raw])
    else seen.set(key, raw)
  })
}
for (const [id, a, b] of clashes.slice(0, 40)) console.log(`${id}: ${a.slice(0, 80)}  ##  ${b.slice(0, 80)}`)
console.log(`Cặp phương án khác nhau bị gộp nhầm: ${clashes.length}`)
process.exitCode = clashes.length ? 1 : 0
