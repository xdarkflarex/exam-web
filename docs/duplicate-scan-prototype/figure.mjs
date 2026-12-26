import { canon, tight } from './canon.mjs';
const clean = s => tight(canon(String(s).replace(/[{}$]/g, ' '))).replace(/^\+(?=infty)/, '');
const HEAD = /^(x|t|n|y|y'|y''|f|f'|f''|fx|f'x|f''x|gx|g'x|hx|h'x|o|c|d|\(c\)|p|a|b)$/;
/** Đọc \lenh[..]{a}{b}... có cân bằng ngoặc. */
function args(src, at) {
  const out = [];
  let i = at;
  while (i < src.length) {
    while (/\s/.test(src[i] ?? ''))
      i++;
    if (src[i] === '[') {
      const e = src.indexOf(']', i);
      if (e < 0)
        break;
      i = e + 1;
      continue;
    }
    if (src[i] !== '{')
      break;
    let d = 0, j = i;
    for (; j < src.length; j++) {
      if (src[j] === '{')
        d++;
      else if (src[j] === '}' && --d === 0)
        break;
    }
    out.push(src.slice(i + 1, j));
    i = j + 1;
  }
  return out;
}
function splitTop(s, sep) {
  const out = [];
  let d = 0, cur = '', m = false;
  for (const c of s) {
    if (c === '{')
      d++;
    if (c === '}')
      d--;
    if (c === '$')
      m = !m;
    if (c === sep && !d && !m) {
      out.push(cur);
      cur = '';
    }
    else
      cur += c;
  }
  out.push(cur);
  return out;
}
/** kind 'T': bảng biến thiên đọc được thành dữ liệu; 'L': hình tự do, chỉ lấy được nhãn. */
export function figure(tikz) {
  const src = String(tikz ?? '').replace(/(^|[^\\])%.*$/gm, '$1');
  if (!src.trim())
    return null;
  const vals = [];
  let sig = '';
  const init = src.indexOf('\\tkzTabInit');
  if (init >= 0 && !src.includes('\\tkzTabInit', init + 5)) {
    const a = args(src, init + 11), xs = splitTop(a[1] ?? '', ',').map(clean);
    vals.push(...xs);
    const L = [...src.matchAll(/\\tkzTabLine(?![a-z])/gi)].map(m => splitTop(args(src, m.index + m[0].length)[0] ?? '', ',').map(t => clean(t)).map(t => t === 'z' || t === 't' ? '0' : t).join(',').replace(/^,+|,+$/g, ''));
    const V = [...src.matchAll(/\\tkzTabVar(?![a-z])/gi)].map(m => splitTop(args(src, m.index + m[0].length)[0] ?? '', ',').map(t => {
      const g = splitTop(t, '/'), v = g.slice(1).map(clean).filter(Boolean);
      vals.push(...v);
      return [g[0].replace(/\s/g, ''), ...v].join('/');
    }).join(','));
    sig = [xs.join(','), ...L, ...V].join('|');
    var T = { x: xs.join(','), L: L.join('|'), V: V.join('|') };
  }
  else
    for (const m of src.matchAll(/\$([^$]*)\$/g))
      vals.push(clean(m[1]));
  if (init < 0)
    for (const m of src.matchAll(/\\foreach\s*\\\w+(?:\/\\\w+)*\s*in\s*\{([^}]*)\}/g))
      if (!/\.\.\./.test(m[1]))
        for (const t of m[1].split(','))
          vals.push(clean(t.split('/').at(-1)));
  return { kind: sig ? 'T' : 'L', sig, T, vals: vals.filter(v => v && v !== '0' && v !== '+' && v !== '-' && !/^[+-]?$/.test(v) && !HEAD.test(v) && !/^\\?[a-z]$/.test(v)).sort() };
}
/** 'none': không bên nào có hình; 'same'; 'diff': chắc chắn khác; 'one': chỉ một bên có hình; 'look': phải nhìn. */
export function compareFigure(a, b, rawA, rawB) {
  if (!a && !b)
    return 'none';
  if (!a || !b)
    return 'one';
  if (rawA.replace(/\s+/g, '') === rawB.replace(/\s+/g, ''))
    return 'same';
  if (a.kind === 'T' && b.kind === 'T') {
    if (a.sig === b.sig)
      return 'same';
    if (a.T.V && b.T.V)
      return a.T.x === b.T.x && a.T.V === b.T.V ? 'same' : 'diff';
    if (a.T.L && b.T.L)
      return a.T.x === b.T.x && a.T.L === b.T.L ? 'same' : 'diff';
    return 'look';
  }
  if (a.vals.length >= 4 && a.vals.join(' ') === b.vals.join(' '))
    return 'same';
  return 'look';
}
