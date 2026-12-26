import { marksOk, marksLost, markWords } from './marks.mjs';
import { mathAtoms } from './math.mjs';
import { splitSource } from './canon.mjs';
import { jac, overlap, numSim, numsSim, figCmp, mathSim, setSim } from './engine.mjs';
/** Độ đặc trưng của bộ phương án: 1|2|3|4, 30|45|60|90 độ, x=1|y=1 là chung chung; toạ độ, công thức, số thập phân là đặc trưng. */
export const optionInfo = o => o.reduce((sum, k) => {
  const nums = k.match(/\d+(?:\.\d+)?/g) ?? [], rest = k.replace(/frac|infty|độ/g, '').replace(/sqrt|sin|cos|tan|cot|ln|log|int|pi/g, 'F').replace(/^[xy]=/, '').replace(/[^\p{L}]/gu, '');
  return sum + Math.max(0, nums.length - 1) + nums.reduce((n, x) => n + Math.max(0, x.replace('.', '').length - 1), 0) + rest.length;
}, 0);
export const weakOptions = o => o.length > 0 && optionInfo(o) < 5;
/** Phương án chép lại từ đề (các khoảng của bảng số liệu) thì không đặc trưng cho câu. */
export const fromStem = f => f.opts.filter(o => f.stem.includes(o.toLowerCase())).length >= f.opts.length - 1;
const val = k => {
  const m = /^(-?\d+(?:\.\d+)?)/.exec(k);
  return m ? Number(m[1]) : null;
};
/** Đáp số bằng nhau, kể cả khi một bên làm tròn thô hơn (4.47 và 4.5). */
export function sameShort(a, b) {
  const x = a.oks[0], y = b.oks[0];
  if (x == null || y == null)
    return false;
  if (x === y)
    return true;
  const u = val(x), v = val(y);
  if (u == null || v == null)
    return false;
  const d = k => (/\.(\d+)/.exec(k)?.[1].length ?? 0), p = Math.min(d(x), d(y));
  return d(x) !== d(y) && p >= 1 && Math.abs(Number(u.toFixed(p)) - Number(v.toFixed(p))) < 1e-9;
}
/** Ghép từng ý của câu Đúng/Sai; đếm ý chung và ý chung mà chấm khác nhau. */
export function matchStatements(a, b) {
  const c = [], A = a.q.answers, B = b.q.answers;
  A.forEach((x, i) => B.forEach((y, j) => {
    const exact = a.stm[i] === b.stm[j], s = exact ? 1 : jac(a.stm[i], b.stm[j]), m = exact ? 1 : setSim(a.stmMath[i], b.stmMath[j]);
    if (exact || (s >= .6 && m >= .75 && numSim(a.stmNum[i], b.stmNum[j]) === 1 && marksOk(a.stmMark[i], b.stmMark[j])))
      c.push([s, i, j, m]);
  }));
  c.sort((p, q) => q[0] - p[0]);
  const ui = new Set(), uj = new Set();
  let common = 0, conflict = 0, strong = 0;
  for (const [s, i, j, m] of c) {
    if (ui.has(i) || uj.has(j))
      continue;
    ui.add(i);
    uj.add(j);
    common++;
    if (!!Number(A[i].is_correct) !== !!Number(B[j].is_correct)) {
      conflict++;
      if (s >= .85 && m >= .95)
        strong++;
    }
  }
  return { common, conflict, strong, total: Math.max(A.length, B.length) };
}
/** Cùng bài nhưng khác dạng (trắc nghiệm, trả lời ngắn, đúng/sai, tự luận). */
function crossType(a, b) {
  if (!marksOk(a.marks, b.marks))
    return null;
  const fig = figCmp(a, b);
  if (fig === 'diff')
    return null;
  const s = jac(a.stem, b.stem), math = mathSim(a, b), num = numsSim(a, b);
  if (s < .5)
    return null;
  if (a.type === 'essay' || b.type === 'essay')
    return math >= .9 && num >= .9 && s >= .6 && Math.min(a.math.size, b.math.size) >= 8 ? { tier: 'KHAC_DANG', why: 'cùng bài, một bên là tự luận', s, num, math, fig } : null;
  const one = x => x.type === 'true_false' ? null : x.oks[0]?.match(/^[a-z]?=?(-?\d+(?:\.\d+)?)/)?.[1], u = one(a), v = one(b), tf = a.type === 'true_false' || b.type === 'true_false';
  if (!tf && u != null && u === v && math >= .8 && num >= .8 || tf && s >= .7 && num >= .85 && Math.min(a.numList.length, b.numList.length) >= 3)
    return { tier: 'KHAC_DANG', why: 'cùng bài, khác dạng câu hỏi', s, num, math, fig };
  return null;
}
/** Xếp loại một cặp: TRUNG | VIET_KHAC | NHIN_HINH | LECH_DA | MOT_PHAN | KHAC_DANG | null (không phải trùng). */
export function classify(a, b, o = {}) {
  if (a.type !== b.type)
    return crossType(a, b);
  const sameStem = a.stem === b.stem, s = o.s ?? (sameStem ? 1 : jac(a.stem, b.stem)), num = numsSim(a, b), math = mathSim(a, b), mark = marksOk(a.marks, b.marks), fig = figCmp(a, b), figOk = fig === 'none' || fig === 'same';
  const rich = math >= .95 && num >= .95 && Math.min(a.math.size, b.math.size) >= 12;
  const out = (tier, why, x = {}) => ({ tier, why, s, num, math, fig, ...x }), rare = Math.max(o.dfA ?? 1, o.dfB ?? 1) <= 6;
  if (fig === 'diff')
    return null;
  if (a.type === 'multiple_choice') {
    const ov = overlap(a.opts, b.opts) ?? 0, ok = a.okKey === b.okKey && !!a.okKey, weak = weakOptions(a.opts) || weakOptions(b.opts);
    const exactMath = ok && ov === 1 && math >= .98 && num === 1 && figOk && Math.min(a.math.size, b.math.size) >= 5;
    if (!mark)
      return exactMath && s >= .6 && marksLost(a.marks, b.marks) ? out('VIET_KHAC', 'giống hệt trừ một từ bị mất ở một bên') : null;
    if (exactMath && s >= .4)
      return out(sameStem ? 'TRUNG' : 'VIET_KHAC', 'chung phương án, đáp án, công thức và số');
    if (ok && ov === 1) {
      if (sameStem && figOk)
        return out('TRUNG', 'đề, phương án, đáp án giống hệt');
      const same = math >= .9 || num >= .9, half = num >= .6 && s >= .5;
      if (figOk && (same && s >= (weak ? .6 : .25) && (math >= .5 || !weak && a.optLen >= 15) || rich && s >= .3 || s >= .8 && num === 1 || fig === 'same' && s >= (weak ? .4 : .3) || !weak && (half || s >= .8 || a.optLen >= 40 && rare && (math >= .3 || !a.math.size || !b.math.size) || a.optLen >= 20 && rare && math >= .4 && s >= .15 && !fromStem(a))))
        return out('VIET_KHAC', 'chung cả phương án lẫn đáp án');
      if (!figOk && (s >= (weak ? .85 : .45) || !weak && a.optLen >= 40 && rare && s >= .25))
        return out('NHIN_HINH', 'chữ giống, hình phải nhìn');
      return null;
    }
    if (ok && ov < 1 && !weak && (fig === 'same' && math >= .9 && s >= .3 || figOk && ov >= .75 && num === 1 && (s >= .5 && math >= .25 || s >= .25 && math >= .7)))
      return out('VIET_KHAC', 'cùng đáp án, đổi phương án nhiễu');
    if (ok && ov >= .75 && ov < 1 && !weak && math >= .9 && s >= .3 && !figOk)
      return out('NHIN_HINH', 'cùng đáp án, hình phải nhìn');
    if (ok && ov < 1 && math >= .9 && num >= .9 && s >= .35 && (rich || !weak && (s >= .45 || ov >= .5) && a.math.size >= 4 || ov >= .5 && math >= .95 && num === 1 && a.numList.length >= 3))
      return figOk ? out('VIET_KHAC', 'cùng công thức, cùng số, cùng đáp án') : out('NHIN_HINH', 'cùng công thức, cùng đáp án, hình phải nhìn');
    if (ok && ov < 1 && figOk && num === 1 && a.numList.length >= 4 && math >= .8 && s >= .3 && optionInfo([a.okKey]) >= 1)
      return out('VIET_KHAC', 'cùng dữ kiện, cùng đáp án');
    if (ok && ov < 1 && math >= .9 && num >= .8 && s >= .6) {
      if (figOk)
        return out('VIET_KHAC', 'cùng đáp án, đổi phương án nhiễu');
      if (!weak && s >= .8)
        return out('NHIN_HINH', 'cùng đáp án, hình phải nhìn');
    }
    if (!ok && ov === 1 && math >= .9 && num >= .9 && s >= .8 && figOk)
      return out('LECH_DA', 'cùng đề, cùng phương án, đáp án khác');
    if (!ok && ov < 1 && s >= .98 && math >= .95 && num === 1 && fig === 'none' && Math.min(a.math.size, b.math.size) >= 5 && !/(?<![\p{L}])nào(?![\p{L}])|mệnh đề|(?<![\p{L}])(?:đúng|sai)(?![\p{L}])/u.test(a.c + ' ' + b.c))
      return out('LECH_DA', 'cùng đề, đáp án ghi khác: khác cách viết hoặc một bên sai');
    if (!ok && ov === 1 && !weak && rare && a.optLen >= 14 && fig === 'one' && s >= .5)
      return out('LECH_DA', 'cùng phương án, đáp án khác, một bên để dữ liệu trong hình');
    return null;
  }
  if (a.type === 'short_answer') {
    const same = sameShort(a, b);
    if (!mark && !(same && num >= .9 && a.numList.length >= 3))
      return null;
    if (same && (num >= .7 && s >= .55 || num >= .85 && a.numList.length >= 4 && s >= .3 || rich && s >= .1))
      return out(sameStem && figOk ? 'TRUNG' : 'VIET_KHAC', 'cùng dữ kiện, cùng đáp số');
    if (!same && s >= .8 && num >= .95 && math >= .9)
      return out('LECH_DA', 'cùng đề, đáp số khác');
    return null;
  }
  if (a.type === 'true_false') {
    const m = matchStatements(a, b), long = a.optLen / Math.max(1, a.nAns) >= 25;
    if (!m.common || s < .3 && !(long && m.common === m.total))
      return null;
    if (m.strong && math >= .8)
      return out('LECH_DA', `${m.common}/${m.total} ý chung, ${m.strong} ý chấm khác nhau`, { m });
    if (m.common === m.total && !m.conflict && (num >= .7 || long && m.total >= 3))
      return out(sameStem && figOk ? 'TRUNG' : 'VIET_KHAC', `${m.common}/${m.total} ý chung`, { m });
    if (m.common / m.total >= .5 && num >= .7 && s >= .5)
      return out('MOT_PHAN', `${m.common}/${m.total} ý chung`, { m });
    return null;
  }
  if (!mark)
    return null;
  if (sameStem && figOk)
    return out('TRUNG', 'đề tự luận giống hệt');
  if (math >= .9 && num >= .9 && s >= .5)
    return out('VIET_KHAC', 'đề tự luận cùng dữ kiện');
  return null;
}
const minus = (a, b) => {
  const m = new Map();
  for (const x of b)
    m.set(x, (m.get(x) ?? 0) + 1);
  return a.filter(x => {
    if (m.get(x) > 0) {
      m.set(x, m.get(x) - 1);
      return false;
    }
    return true;
  });
};
/** Chỗ lệch giữa hai câu đã được báo là cùng bài. [] nghĩa là con số, công thức, từ mang nghĩa và phương án đều như nhau, chỉ khác lời văn. */
export function differences(a, b) {
  const out = [], A = mathAtoms(splitSource(a.q.content).body, true), B = mathAtoms(splitSource(b.q.content).body, true), x = minus(A, B), y = minus(B, A), num = l => (l.join(' ').match(/\d+(?:\.\d+)?/g) ?? []).sort().join(' ');
  if (x.length || y.length)
    out.push({ loai: num(x) === num(y) ? 'cong_thuc' : 'con_so', a: x, b: y });
  const u = markWords(a.c), v = markWords(b.c), p1 = minus(u, v), p2 = minus(v, u);
  if (p1.length || p2.length)
    out.push({ loai: 'tu_mang_nghia', a: p1, b: p2 });
  const o = minus(a.type === 'true_false' ? a.stm : a.opts, b.type === 'true_false' ? b.stm : b.opts), p = minus(b.type === 'true_false' ? b.stm : b.opts, a.type === 'true_false' ? a.stm : a.opts);
  if (o.length || p.length)
    out.push({ loai: 'phuong_an', a: o, b: p });
  return out;
}
