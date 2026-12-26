import { figure, compareFigure } from './figure.mjs';
import { canon, splitSource, tight, numbersOf, skeleton, optKeys, gist } from './canon.mjs';
import { createHash } from 'node:crypto';
import { mathSet, setSim } from './math.mjs';
import { marksOf } from './marks.mjs';
const h = s => createHash('sha1').update(s).digest('hex').slice(0, 16);
// Câu dẫn lặp lại ở mọi câu Đúng/Sai, không nói gì về nội dung câu.
const BOILER = /(?:khi đó|hãy)?\s*(?:hãy\s+)?(?:xét|xác định|cho biết)?\s*(?:tính)?\s*(?:đúng|đúng,)\s*(?:hay|hoặc|,|\/)?\s*sai\s*(?:của)?\s*(?:các|mỗi|những)?\s*(?:mệnh đề|khẳng định|phát biểu|ý|câu)?\s*(?:sau|dưới đây|sau đây)?(?:\s*(?:đúng hay sai|là đúng hay sai))?|(?:các|những)\s+(?:mệnh đề|khẳng định|phát biểu)\s+(?:sau|sau đây|dưới đây)\s+(?:là\s+)?đúng\s+hay\s+sai|khi đó\s*$/gu;
export function features(q) {
  const { source, body } = splitSource(q.content);
  const c0 = canon(body).toLowerCase(), c1 = q.question_type === 'true_false' ? c0.replace(BOILER, ' ').replace(/\s+/g, ' ').trim() : c0, c = gist(c1.length >= 12 ? c1 : c0), stem = tight(c);
  const ks = q.question_type === 'true_false' ? q.answers.map(a => tight(canon(a.content)).replace(/^[a-d][.)]/, '')) : optKeys(q.answers.map(a => a.content)), ans = q.answers.map((a, i) => ({ k: ks[i], ok: !!Number(a.is_correct) }));
  const sorted = [...ans].sort((a, b) => a.k < b.k ? -1 : a.k > b.k ? 1 : 0);
  const fig = q.tikz_code && q.tikz_code.trim() ? h(q.tikz_code.replace(/%.*$/gm, '').replace(/\s+/g, '')) : '';
  return { id: q.id, type: q.question_type, source, c, stem, skel: skeleton(c), nums: numbersOf(c).slice().sort().join(' '), marks: marksOf(c), numList: numbersOf(canon(body, false)), numWords: numbersOf(c0), F: figure(q.tikz_code),
    ansKey: sorted.map(a => a.k).join('¦'), okKey: sorted.filter(a => a.ok).map(a => a.k).join('¦'), fig, figLab: figLabels(q.tikz_code), opts: sorted.map(a => a.k), oks: sorted.filter(a => a.ok).map(a => a.k), nAns: ans.length, stm: ans.map(a => a.k), math: mathSet(q.content), stmMath: q.answers.map(a => mathSet(a.content)), optLen: ans.reduce((n, a) => n + a.k.length, 0), stmNum: q.answers.map(a => numbersOf(canon(a.content))), stmMark: q.answers.map(a => marksOf(canon(a.content))), q };
}
const GRAM = 5;
function grams(s) {
  const out = new Set();
  if (s.length <= GRAM) {
    if (s)
      out.add(s);
    return out;
  }
  for (let i = 0; i + GRAM <= s.length; i++)
    out.add(s.slice(i, i + GRAM));
  return out;
}
/** Nối theo độ giống tập hợp, có lọc tiền tố (AllPairs/PPJoin): trả đủ mọi cặp có Jaccard >= t mà không phải so từng đôi. */
export function simJoin(texts, t) {
  const sets = texts.map(grams), df = new Map();
  for (const s of sets)
    for (const g of s)
      df.set(g, (df.get(g) ?? 0) + 1);
  const order = [...df.entries()].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const id = new Map(order.map(([g], i) => [g, i]));
  const recs = sets.map((s, i) => ({ i, v: Int32Array.from([...s].map(g => id.get(g))).sort() })).filter(r => r.v.length).sort((a, b) => a.v.length - b.v.length);
  const index = new Map(), pairs = [];
  let verified = 0;
  const seen = new Int32Array(texts.length).fill(-1);
  recs.forEach((r, rank) => {
    const n = r.v.length, minLen = Math.ceil(t * n - 1e-9), prefix = n - Math.ceil(t * n - 1e-9) + 1;
    for (let p = 0; p < prefix; p++) {
      const bucket = index.get(r.v[p]);
      if (bucket)
        for (const o of bucket) {
          if (o.v.length < minLen || seen[o.i] === rank)
            continue;
          seen[o.i] = rank;
          verified++;
          const need = Math.ceil(t / (1 + t) * (n + o.v.length) - 1e-9);
          let a = 0, b = 0, k = 0;
          while (a < n && b < o.v.length) {
            if (r.v[a] === o.v[b]) {
              k++;
              a++;
              b++;
            }
            else if (r.v[a] < o.v[b]) {
              a++;
            }
            else
              b++;
            if (k + Math.min(n - a, o.v.length - b) < need) {
              k = -1;
              break;
            }
          }
          if (k >= need)
            pairs.push([r.i, o.i, k / (n + o.v.length - k)]);
        }
      const b2 = index.get(r.v[p]);
      if (b2)
        b2.push(r);
      else
        index.set(r.v[p], [r]);
    }
  });
  return { pairs, verified };
}
export const jac = (a, b) => {
  const x = grams(a), y = grams(b);
  if (!x.size && !y.size)
    return 1;
  let k = 0;
  const [s, l] = x.size < y.size ? [x, y] : [y, x];
  for (const g of s)
    if (l.has(g))
      k++;
  return k / (x.size + y.size - k);
};
/** Nhãn trong hình: mọi thứ nằm giữa $...$ của mã TikZ. Hai lần vẽ lại cùng một hình thường khác mã nhưng cùng nhãn. */
export function figLabels(t) {
  if (!t || !t.trim())
    return '';
  const src = t.replace(/%.*$/gm, '');
  return [...src.matchAll(/\$([^$]*)\$/g)].map(m => tight(canon(m[1]))).filter(Boolean).sort().join(' ');
}
/** Tỉ lệ phương án chung (tính cả phần tử lặp). */
export function overlap(a, b) {
  if (!a.length || !b.length)
    return null;
  const m = new Map();
  for (const x of a)
    m.set(x, (m.get(x) ?? 0) + 1);
  let k = 0;
  for (const x of b)
    if (m.get(x) > 0) {
      k++;
      m.set(x, m.get(x) - 1);
    }
  return k / Math.max(a.length, b.length);
}
/** So số trong đề: lấy kết quả tốt hơn giữa bản chỉ đọc chữ số và bản đọc cả số viết bằng chữ. */
export const numsSim = (a, b) => Math.max(numSim(a.numList, b.numList), numSim(a.numWords, b.numWords));
/** Jaccard có lặp của hai bộ số trong đề. */
export function numSim(a, b) {
  if (!a.length && !b.length)
    return 1;
  const m = new Map();
  for (const x of a)
    m.set(x, (m.get(x) ?? 0) + 1);
  let k = 0;
  for (const x of b)
    if (m.get(x) > 0) {
      k++;
      m.set(x, m.get(x) - 1);
    }
  return k / (a.length + b.length - k);
}
export const figCmp = (a, b) => compareFigure(a.F, b.F, a.q.tikz_code ?? '', b.q.tikz_code ?? '');
export const mathSim = (a, b) => setSim(a.math, b.math);
export { setSim };
/** Năm đường tìm cặp ứng viên. from > 0: chỉ lấy cặp có ít nhất một câu mới (chỉ số >= from), dùng khi chặn lúc nhập. */
export function candidates(F, { t = .55, from = 0 } = {}) {
  const out = new Set(), add = (i, j) => { if (i !== j && Math.max(i, j) >= from)
    out.add(i < j ? i * 1e5 + j : j * 1e5 + i); }, n = {};
  for (const [name, texts] of [['lời đề', F.map(f => f.stem)], ['lời đề và phương án', F.map(f => f.stem + '¦' + f.ansKey)]]) {
    const before = out.size;
    for (const [i, j] of simJoin(texts, t).pairs)
      add(i, j);
    n[name] = out.size - before;
  }
  const group = (name, max, keyOf) => {
    const by = new Map(), before = out.size;
    F.forEach((f, i) => { for (const k of keyOf(f))
      (by.get(k) ?? by.set(k, []).get(k)).push(i); });
    for (const l of by.values())
      if (l.length > 1 && l.length <= max)
        for (let a = 0; a < l.length; a++)
          for (let b = a + 1; b < l.length; b++)
            add(l[a], l[b]);
    n[name] = out.size - before;
  };
  group('cùng bộ phương án hoặc cùng ý', 12, f => f.type === 'true_false' ? f.stm.filter(x => x.length >= 25).map(x => 'y' + x) : f.optLen >= 12 && f.nAns > 1 ? ['b' + f.ansKey] : []);
  group('cùng đáp án và cùng bộ số', 12, f => f.okKey && f.type !== 'true_false' && f.numList.length >= 1 ? ['d' + f.okKey + '|' + [...new Set(f.numList)].sort().join(',')] : []);
  group('cùng một đáp án đặc thù', 8, f => f.okKey && f.type !== 'true_false' && f.okKey.length >= 6 ? ['k' + f.okKey] : []);
  return { list: [...out].map(k => [Math.floor(k / 1e5), k % 1e5]), n };
}
export const optionDf = F => {
  const df = new Map();
  for (const f of F)
    if (f.ansKey)
      df.set(f.ansKey, (df.get(f.ansKey) ?? 0) + 1);
  return df;
};
