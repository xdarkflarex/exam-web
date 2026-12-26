// Chuẩn hoá đề và phương án mà không đổi nghĩa toán. Mỗi bước ứng với một nguyên nhân bỏ sót đã đo trên kho thật.
const KEYWORD = /(sở|thpt|thcs|chuyên|cụm|liên trường|trường|đề|mã|hsg|hsa|tsa|đgnl|đgtd|đhsp|đh |ck1|ck2|gk1|gk2|kscl|khảo sát|minh họa|tham khảo|tn |tốt nghiệp|bộ gd|bgd|nbv|năm|điểm|20\d\d|câu|mức độ)/i;
export function splitSource(raw) {
  let s = String(raw ?? '').normalize('NFC').replace(/^[\s*_#>-]+/, '');
  const src = [];
  for (let i = 0; i < 4; i++) {
    const m = s.match(/^\s*(?:câu|bài|question)\s*\d+\s*[:.)\-–]?\s*/i);
    if (m) {
      s = s.slice(m[0].length).replace(/^[\s*_]+/, '');
      continue;
    }
    const p = s.match(/^\s*[\(\[]((?:[^()\[\]]|\([^()]*\))*)[\)\]]\s*[.:\-–]?\s*/);
    if (p && !/\$/.test(p[1]) && KEYWORD.test(p[1])) {
      src.push(p[1].trim());
      s = s.slice(p[0].length).replace(/^[\s*_]+/, '');
      continue;
    }
    break;
  }
  return { source: src, body: s };
}
const WORDNUM = { hai: '2', ba: '3', bốn: '4', năm: '5', sáu: '6', bảy: '7', tám: '8', chín: '9', mười: '10' };
const TONE = { 'oà': 'òa', 'oá': 'óa', 'oả': 'ỏa', 'oã': 'õa', 'oạ': 'ọa', 'oè': 'òe', 'oé': 'óe', 'oẻ': 'ỏe', 'oẽ': 'õe', 'oẹ': 'ọe', 'uỳ': 'ùy', 'uý': 'úy', 'uỷ': 'ủy', 'uỹ': 'ũy', 'uỵ': 'ụy' };
const UNI = { '−': '-', '–': '-', '—': '-', '≤': '\\leq ', '≥': '\\geq ', '≠': '\\neq ', '∞': '\\infty ', 'π': '\\pi ', 'α': '\\alpha ', 'β': '\\beta ', '∈': '\\in ', '⊥': '\\perp ', '∩': '\\cap ', '∪': '\\cup ', '⊂': '\\subset ', '∅': '\\varnothing ', '×': '*', '·': '*', '°': '\\deg ', '√': '\\sqrt ', '∫': '\\int ', '“': '"', '”': '"', '’': "'", '‘': "'", '…': '...', '⇔': '\\leftrightarrow ', '⇒': '\\rightarrow ', '→': '\\rightarrow ', '′': "'" };
/** Trong công thức, ngoặc vuông, ngoặc nhọn và dấu giá trị tuyệt đối mang nghĩa: đổi sang ký hiệu riêng để các bước sau không xoá mất. */
const inMathMarks = m => m.replace(/\\begin\{(array|tabular)\}\s*(\[[^\]]*\])?\s*\{[^}]*\}/g, '\\begin{$1}').replace(/\\\\\s*\[[^\]]*(?:pt|em|ex|cm|mm)\s*\]/g, '\\\\ ')
  .replace(/\\(?:text|textrm|textbf|textit|mbox|hbox)\s*\{[^{}]*\}/g, t => t.toLowerCase())
  .replace(/\\[lr]brack(?![a-zA-Z])/g, x => x[1] === 'l' ? '[' : ']').replace(/\[/g, '⟦').replace(/\]/g, '⟧').replace(/\\(?:\{|lbrace(?![a-zA-Z]))/g, '⦃').replace(/\\(?:\}|rbrace(?![a-zA-Z]))/g, '⦄').replace(/\\(?:mid|vert|lvert|rvert)(?![a-zA-Z])|\|/g, 'ǀ');
const MATH = /\$\$[\s\S]+?\$\$|\$[^$]+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]/g;
/** Khoảng số viết ngoài $...$, như [2 ; 3,5) */
const TEXT_INTERVAL = /([\[(])\s*(-?[\d.,{}]+)\s*;\s*(-?[\d.,{}]+)\s*([\])])/g;
const inText = t => t.toLowerCase().replace(TEXT_INTERVAL, (m, a, x, y, b) => `${a === '[' ? '⟦' : '('}${x} ; ${y}${b === ']' ? '⟧' : ')'}`);
const memo = new Map();
/** Có bộ nhớ đệm: một phương án được chuẩn hoá 3-4 lần trong features(). */
export function canon(raw, words = true, inMath = false) {
  const t = String(raw ?? ''), key = (words ? 'w' : '-') + (inMath ? 'm' : '-') + t;
  let v = memo.get(key);
  if (v === undefined) {
    v = canon0(t, words, inMath);
    if (memo.size > 2e5)
      memo.clear();
    memo.set(key, v);
  }
  return v;
}
function canon0(raw, words, inMath) {
  let s = String(raw ?? '').normalize('NFC').replace(/<br\s*\/?>/gi, ' ').replace(/<\/?[a-z][^>]*>/gi, ' ').replace(/&nbsp;/g, ' ');
  if (inMath)
    s = inMathMarks(s);
  else {
    let out = '', last = 0;
    for (const m of s.matchAll(MATH)) {
      out += inText(s.slice(last, m.index)) + (m[0].startsWith('\\[') ? ' ' + inMathMarks(m[0].slice(2, -2)) + ' ' : inMathMarks(m[0]));
      last = m.index + m[0].length;
    }
    s = out + inText(s.slice(last));
  }
  s = s.replace(/O(?=xyz?(?![a-zA-Z]))/g, 'o').replace(/\\(?:Delta|triangle)(?![a-zA-Z])/g, '\\tamgiac').replace(/\\(?:L|Longl)eftrightarrow/g, '\\leftrightarrow').replace(/\\(?:R|Longr)ightarrow/g, '\\rightarrow').replace(/\\B(ig[lr]?|igg[lr]?)(?![a-zA-Z])/g, '\\b$1');
  s = s.replace(/[−–—≤≥≠∞πα β∈⊥∩∪⊂∅×·°√∫“”’‘…⇔⇒→′]/g, c => UNI[c] ?? c);
  s = s.replace(/(?:o[àáảãạèéẻẽẹ]|u[ỳýỷỹỵ])(?![\p{L}])/gu, (c, i, t) => (c[0] === 'u' && t[i - 1] === 'q') ? c : (TONE[c] ?? c));
  s = s.replace(/v[eé]c\s*-?\s*t[oơ]r?(?![a-zà-ỹ])/g, 'vecto');
  // Bảng: bỏ khung, giữ số liệu.
  s = s.replace(/\\begin\{(array|tabular)\}\s*(\[[^\]]*\])?\s*\{[^}]*\}/g, ' ').replace(/\\(begin|end)\{[^}]*\}/g, ' ').replace(/\\hline|\\cline\{[^}]*\}|\\multicolumn\{[^}]*\}\{[^}]*\}/g, ' ').replace(/:?-{3,}:?/g, ' ');
  s = s.replace(/\\\\(\[[^\]]*\])?/g, ' ').replace(/[&|]/g, ' ');
  // Khoảng cách, kích thước ngoặc, kiểu chữ.
  s = s.replace(/(?<![\d.,])([1-9]\d{0,2})((?:(?:\\[,;: ]| |\{\s*\.\s*\}|\.|~)\d{3})+)(?![\d])/g, (m, a, b) => a + b.replace(/\D/g, ''));
  s = s.replace(/\\[,;:! ]/g, ' ').replace(/\\(quad|qquad|enspace|thinspace|displaystyle|textstyle|limits|nolimits|left|right|bigl|bigr|biggl|biggr|big|bigg|middle|hfill|noindent|allowbreak)(?![a-zA-Z])/g, ' ');
  s = s.replace(/\\[hv]space\*?\{[^}]*\}|\\label\{[^}]*\}/g, ' ');
  s = s.replace(/\\(text|textrm|textbf|textit|mathrm|mathbf|mathit|mathsf|mathcal|mathbb|operatorname|rm|bf|it|boldsymbol|mbox|hbox|underline|emph)(?![a-zA-Z])\*?/g, ' ');
  // Từ đồng nghĩa LaTeX.
  s = s.replace(/\\[dtc]?frac\s*(\d)\s*(\d)/g, '\\frac{$1}{$2}').replace(/\\sqrt\s*(\d)/g, '\\sqrt{$1}');
  s = s.replace(/\\[dtc]frac(?![a-zA-Z])/g, '\\frac').replace(/\\frac\s*\{\s*(\d+)\s*\}\s*\{\s*(\d+)\s*\}\s*(\\pi(?![a-zA-Z])|\\(?:sin|cos|tan|cot|ln)\s*\d*[a-z](?![a-zA-Z^])|[a-z](?:\^(?:\{[^{}]*\}|\d))?)/g, (m, n, d, x) => `\\frac{${n === '1' ? '' : n}${x}}{${d}}`).replace(/\\over(rightarrow|line)?(?![a-zA-Z])/g, (m, k) => k === 'rightarrow' ? '\\vec' : m).replace(/\\(leqslant|le|leq)(?![a-zA-Z])/g, '\\leq').replace(/\\(geqslant|ge|geq)(?![a-zA-Z])/g, '\\geq').replace(/\\(ne|neq)(?![a-zA-Z])/g, '\\neq').replace(/\\(to|rightarrow|longrightarrow|implies)(?![a-zA-Z])/g, '\\rightarrow').replace(/\\(iff|leftrightarrow|longleftrightarrow)(?![a-zA-Z])/g, '\\leftrightarrow').replace(/\\(cdot|times)(?![a-zA-Z])/g, '*').replace(/\\(bot|perp)(?![a-zA-Z])/g, '\\perp').replace(/\\(widehat|hat|angle)(?![a-zA-Z])/g, '\\goc').replace(/\\(ldots|dots|cdots|dotsc|dotsb)(?![a-zA-Z])/g, '...').replace(/\\(backslash|setminus)(?![a-zA-Z])/g, '\\setminus').replace(/\\(emptyset|varnothing)(?![a-zA-Z])/g, '\\varnothing');
  s = s.replace(/\^\s*\{?\s*\\(circ|deg)\s*\}?|\\deg(?![a-zA-Z])/g, ' độ ');
  s = s.replace(/(?<![\d.,])-?\d+(?:,-?\d+){2,}(?![\d])/g, m => m.replace(/,/g, ' ; '));
  s = s.replace(/(\d)\s*,\s+(?=-?\d)/g, '$1 ; ');
  s = s.replace(/(\d)\s*\{\s*,\s*\}\s*(\d)/g, '$1.$2').replace(/(\d),(\d)/g, '$1.$2');
  s = s.replace(/\\%/g, '%').replace(/\$\$?|\\\(|\\\)|\\\[|\\\]/g, ' ').replace(/[{}*_#`~]/g, m => m === '_' ? '_' : ' ');
  s = s.replace(/\\([a-zA-Z]+)/g, ' $1 ');
  s = s.replace(/["'“”!?:;,()\[\]]/g, m => m === "'" ? "'" : m === ';' ? ';' : ' ').replace(/\.(?!\d)/g, ' ');
  if (words)
    s = s.replace(/(?<![\p{L}])(hai|ba|bốn|năm|sáu|bảy|tám|chín) mươi(?![\p{L}])/gu, (m, w) => WORDNUM[w] + '0').replace(/(?<![\p{L}])(hai|ba|bốn|sáu|bảy|tám|chín|mười)(?![\p{L}])/gu, m => WORDNUM[m]).replace(/thứ nhất/g, 'thứ 1').replace(/thứ tư(?![\p{L}])/gu, 'thứ 4');
  return s.replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}\-(⟦⦃ǀ]+/u, '').trim();
}
export const tight = s => s.replace(/\s*;\s*/g, ';').replace(/(\d)\s+(?=\d)/g, '$1;').replace(/\s+/g, '');
export const numbersOf = s => (s.match(/(?:-\s?)?\d+(?:\.\d+)?/g) ?? []).map(x => x.replace(/\s/, ''));
export const skeleton = s => tight(s).replace(/-?\d+(?:\.\d+)?/g, '#');
/** Khoá của một phương án: bỏ nhãn A./B., bỏ môi trường cases/array, bỏ "k thuộc Z", nối nhiều nghiệm bằng ";". */
const optRaw = raw => tight(canon(String(raw ?? '').replace(/\\begin\{(cases|array|aligned|matrix)\}(\s*\{[^}]*\})?|\\end\{(cases|array|aligned|matrix)\}/g, ' ').replace(/\\\\/g, ' ; ').replace(/(?<![\p{L}])(hoặc|và)(?![\p{L}])/giu, ' ; ').replace(/;(\s*;)+/g, ';'))).replace(/^[a-d][.)]/, '').replace(/^;|;$/g, '').replace(/(?:với|,|;|ǀ)*k(?:in|thuộc)[zZ](⦄?)$/, '$1').replace(/(?:với|,|;)*[cC](?:in|thuộc)[rR]$/, '').replace(/;$/, '');
/** Khoá cả bộ phương án: khi mọi phương án mở đầu bằng cùng một vế trái ngắn ("S=", "x=", "F(x)=") thì bỏ vế trái đó. */
export function optKeys(list) {
  let k = list.map(optRaw);
  const pre = k.map(x => /^([^=<>]{1,12}=)(?!=)/.exec(x)?.[1]);
  if (k.length && pre.every(p => p && p === pre[0])) {
    const v = pre[0];
    k = k.map(x => x.slice(v.length).split(';' + v).join(';'));
  }
  if (k.length > 1 && k.every(x => /^vec[a-z](?:_\d)?=?(?=-?[\d⟦])/.test(x)))
    k = k.map(x => x.replace(/^vec[a-z](?:_\d)?=?/, ''));
  else if (k.length > 1 && k.every(x => /^[A-Z](?:_\d)?=?-?[^;=]{1,14}(;[^;=]{1,14}){1,2}$/.test(x)))
    k = k.map(x => x.replace(/^[A-Z](?:_\d)?=?/, ''));
  if (k.length && k.every(x => /^⦃.*⦄$/.test(x) && !x.slice(1, -1).includes('⦃')))
    k = k.map(x => x.slice(1, -1).replace(/;$/, ''));
  return k;
}
/** Các cách nói tương đương: không đổi nội dung câu hỏi, chỉ đổi lời. */
const SAME = [[/(?<![\p{L}])(?:họ|tập) nghiệm(?: s(?![\p{L}]))?/gu, 'nghiệm'], [/trong không gian (?:với )?(?:hệ )?(?:trục )?(?:tọa độ )?(?:đề các )?(?:vuông góc )?oxyz/g, 'trong không gian oxyz'], [/trong mặt phẳng (?:với )?(?:hệ )?(?:trục )?(?:tọa độ )?oxy(?!z)/g, 'trong mặt phẳng oxy'], [/khẳng định|phát biểu/g, 'mệnh đề'], [/(?:đường cong|đồ thị) (?:như |trong |ở )*(?:hình vẽ|hình)/g, 'đồ thị hình'], [/(?:như |trong |ở |là )*(?:hình vẽ|hình) (?:bên dưới|dưới đây|sau đây|bên|sau|dưới)(?![\p{L}])/gu, 'hình'], [/(nào|như|mệnh đề|khoảng|hàm số|bảng) (?:trong các [\p{L} ]{3,20} )?(?:sau đây|dưới đây|bên dưới|sau|dưới)(?![\p{L}])/gu, '$1'], [/đường tiệm cận/g, 'tiệm cận'], [/họ (?:tất cả )?(?:các )?nguyên hàm/g, 'nguyên hàm'], [/(?<![\p{L}])(?:đã cho|nói trên|tương ứng)(?![\p{L}])/gu, ''], [/^(?:hãy )?(?:tìm|tính|hỏi|xác định)(?![\p{L}])/u, ''], [/(?:có phương trình|có giá trị|đường thẳng|được|là|bằng|bao nhiêu|gì|nào|:|\s)+$/u, '']];
export const gist = c => {
  let s = c;
  for (const [re, to] of SAME)
    s = s.replace(re, to);
  s = s.replace(/\s+/g, ' ').trim();
  return s.length >= 10 ? s : c;
};
