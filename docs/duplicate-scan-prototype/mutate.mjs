// Thử biến thể: lấy câu thật, sửa một chỗ, xem luật xếp loại ra sao.
// Chạy: node --no-warnings docs/duplicate-scan-prototype/mutate.mjs "<đường dẫn app.db>" <phép thử> [số câu] [hạt giống]
import { load } from './load.mjs'
import { features, candidates, optionDf } from './engine.mjs'
import { classify, differences } from './rules.mjs'

const [, , dbPath, kind, count = '1200', seedArg = '7'] = process.argv
let seed = Number(seedArg)
const random = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff
  return seed / 0x7fffffff
}
const pick = list => list[Math.floor(random() * list.length)]
const shuffle = list => {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const stripSource = s => s.replace(/^\s*\*{0,2}[([][^)\]]{4,90}[)\]]\*{0,2}\s*[.:]?\s*/, '')
const text = q => String(q.content ?? '')
const everywhere = (q, f) => ({ ...q, content: f(text(q)), answers: q.answers.map(a => ({ ...a, content: f(String(a.content ?? '')) })) })
/** Đổi cách viết LaTeX và chính tả mà không đổi nghĩa. */
const respell = s => s
  .replace(/\\dfrac/g, '\\FR').replace(/\\frac/g, '\\dfrac').replace(/\\FR/g, '\\frac')
  .replace(/\\overrightarrow/g, '\\VE').replace(/\\vec(?![a-z])/g, '\\overrightarrow').replace(/\\VE/g, '\\vec')
  .replace(/toạ/g, 'TOA1').replace(/tọa/g, 'toạ').replace(/TOA1/g, 'tọa')
  .replace(/vectơ/g, 'véctơ').replace(/(\d)\{,\}(\d)/g, '$1,$2').replace(/\\left|\\right/g, '').replace(/\\,/g, ' ')
/** Gõ sai ba chữ cái trong phần lời văn. */
const typo = s => {
  const spots = []
  let inMath = false
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '$') inMath = !inMath
    else if (!inMath && /\p{Ll}/u.test(s[i])) spots.push(i)
  }
  if (spots.length < 20) return null
  let out = s
  for (let k = 0; k < 3; k++) {
    const i = pick(spots)
    out = out.slice(0, i) + pick('aăâbcdđeêghiklmnoôơpqrstuưvxy') + out.slice(i + 1)
  }
  return out
}
const changeNumber = s => {
  const body = stripSource(s), offset = s.length - body.length
  const spots = [...body.matchAll(/(?<![\w^_{\\.,])(\d+)(?![\w}])/g)].filter(m => m[1].length <= 4)
  if (!spots.length) return null
  const m = pick(spots), at = offset + m.index
  return s.slice(0, at) + (Number(m[1]) + pick([1, 2, 3])) + s.slice(at + m[1].length)
}
const changeSign = s => {
  const spots = [...s.matchAll(/(?<=[\w})]\s*)([+-])(?=\s*[\w\\({])/g)].filter(m => (s.slice(0, m.index).match(/\$/g) ?? []).length % 2)
  if (!spots.length) return null
  const m = pick(spots)
  return s.slice(0, m.index) + (m[1] === '+' ? '-' : '+') + s.slice(m.index + 1)
}
const OPPOSITES = [['lớn nhất', 'nhỏ nhất'], ['cực đại', 'cực tiểu'], ['đồng biến', 'nghịch biến'], ['tiệm cận đứng', 'tiệm cận ngang'], ['thứ nhất', 'thứ ba'], ['diện tích', 'thể tích'], ['trung vị', 'trung bình'], ['phương sai', 'độ lệch chuẩn'], ['song song', 'vuông góc']]
const changeWord = s => {
  const at = w => s.search(new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, 'u'))
  const usable = OPPOSITES.flatMap(([a, b]) => [[a, b], [b, a]]).filter(([a]) => at(a) >= 0)
  if (!usable.length) return null
  const [a, b] = pick(usable), i = at(a)
  return s.slice(0, i) + b + s.slice(i + a.length)
}
const changeKey = q => {
  const list = q.answers
  if (q.question_type === 'multiple_choice') {
    const right = list.findIndex(a => Number(a.is_correct))
    if (right < 0 || list.length < 2) return null
    const other = pick(list.map((_, i) => i).filter(i => i !== right))
    return { ...q, answers: list.map((a, i) => ({ ...a, is_correct: i === other ? 1 : 0 })) }
  }
  if (q.question_type === 'true_false') {
    const k = Math.floor(random() * list.length)
    return { ...q, answers: list.map((a, i) => i === k ? { ...a, is_correct: Number(a.is_correct) ? 0 : 1 } : a) }
  }
  if (q.question_type !== 'short_answer') return null
  const value = parseFloat(String(list[0]?.content ?? '').replace(/[${}\s]/g, '').replace(',', '.'))
  return Number.isFinite(value) ? { ...q, answers: [{ ...list[0], content: String(value + pick([1, 2, 3])) }] } : null
}
const inStem = f => q => {
  const changed = f(text(q))
  return changed == null || changed === q.content ? null : { ...q, content: changed }
}
const andKey = f => q => {
  const changed = inStem(f)(q)
  return changed && changeKey(changed)
}

const KINDS = {
  // Không đổi nghĩa: phải bắt được.
  dao_phuong_an: q => q.answers.length > 1 ? { ...q, answers: shuffle(q.answers) } : null,
  doi_nguon: q => ({ ...q, content: '(Sở Lạng Sơn - Lần 2 - 2027) ' + stripSource(text(q)) }),
  cach_viet: q => {
    const r = everywhere(q, respell)
    return r.content === q.content && r.answers.every((a, i) => a.content === q.answers[i].content) ? null : r
  },
  loi_go: inStem(typo),
  tat_ca: q => {
    const stem = typo(respell(stripSource(text(q))))
    return stem == null ? null : { ...everywhere(q, respell), content: '(THPT Lê Lợi 2027) ' + stem, answers: shuffle(q.answers.map(a => ({ ...a, content: respell(String(a.content ?? '')) }))) }
  },
  // Đổi nghĩa mà đáp án giữ nguyên, tức một bản bị đọc sai: không được là TRUNG, và phải có cờ chỗ lệch.
  doi_so_giu_da: inStem(changeNumber),
  doi_dau_giu_da: inStem(changeSign),
  doi_tu_giu_da: inStem(changeWord),
  // Đổi nghĩa và đổi đáp án, tức câu khác: không được là TRUNG hay VIET_KHAC.
  doi_so_doi_da: andKey(changeNumber),
  doi_tu_doi_da: andKey(changeWord),
  // Chỉ sai đáp án: phải là LECH_DA.
  doi_dap_an: changeKey,
}
if (!KINDS[kind]) {
  console.error('Phép thử: ' + Object.keys(KINDS).join(', '))
  process.exit(1)
}

const questions = load(dbPath), N = questions.length, source = [], mutants = []
for (const i of shuffle(questions.map((_, k) => k))) {
  if (mutants.length >= Number(count)) break
  const m = KINDS[kind](questions[i])
  if (m) {
    source.push(i)
    mutants.push({ ...m, id: 'M' + mutants.length })
  }
}
const F = [...questions, ...mutants].map(features), df = optionDf(F)
const seen = new Set(candidates(F, { from: N }).list.map(([a, b]) => `${a},${b}`)), tally = {}
mutants.forEach((_, k) => {
  const a = F[source[k]], b = F[N + k]
  const r = seen.has(`${source[k]},${N + k}`) ? classify(a, b, { dfA: df.get(a.ansKey), dfB: df.get(b.ansKey) }) : null
  const name = !r ? 'khong_bao' : r.tier !== 'VIET_KHAC' ? r.tier : differences(a, b).length ? 'VIET_KHAC_co_co_lech' : 'VIET_KHAC_khong_co'
  tally[name] = (tally[name] ?? 0) + 1
})
console.log(kind.padEnd(16), `n=${mutants.length}`, JSON.stringify(tally))
