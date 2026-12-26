import { canon, splitSource, tight } from './canon.mjs';
/** Phần toán của một đoạn: từng công thức, từng ô bảng là một "nguyên tử", kèm mọi con số nằm ngoài $...$. Bỏ chữ tiếng Việt. */
export function mathAtoms(raw, keepCase = false) {
  const out = [];
  const body = String(raw ?? '');
  const push = seg => { for (const cell of seg.replace(/\\(?:text|textrm|textbf|textit|mbox|hbox)\s*\{[^{}]*\}/g, ' ').replace(/\\begin\{(array|tabular)\}\s*(\[[^\]]*\])?\s*\{[^}]*\}/g, ' ').replace(/\\hline/g, ' ').split(/&|\\\\|,\s+(?![\d])|,(?=\s*\\?[a-zA-Z])|;\s*(?=\\?[a-zA-Z])/)) {
    const t = tight(canon(cell, true, true)), k = keepCase ? t : t.toLowerCase();
    if (k)
      out.push(k);
  } };
  const re = /\$\$([\s\S]+?)\$\$|\$([^$]+)\$|\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g;
  let last = 0, m;
  const text = t => { for (const n of canon(t, false).match(/-?\d+(?:\.\d+)?/g) ?? [])
    out.push(n.replace(/^-/, '')); };
  while ((m = re.exec(body))) {
    text(body.slice(last, m.index));
    push(m[1] ?? m[2] ?? m[3] ?? m[4]);
    last = re.lastIndex;
  }
  text(body.slice(last));
  return out;
}
const G = 4;
export function mathSet(raw) {
  const s = new Set();
  for (const a of mathAtoms(splitSource(raw).body)) {
    if (/^[a-z]{1,3}'?$/.test(a))
      continue;
    if (a.length <= G)
      s.add(a);
    else {
      s.add('^' + a.slice(0, G - 1));
      s.add(a.slice(1 - G) + '$');
      for (let i = 0; i + G <= a.length; i++)
        s.add(a.slice(i, i + G));
    }
  }
  return s;
}
export function setSim(a, b) {
  if (!a.size && !b.size)
    return 1;
  let k = 0;
  const [s, l] = a.size < b.size ? [a, b] : [b, a];
  for (const g of s)
    if (l.has(g))
      k++;
  return k / (a.size + b.size - k);
}
