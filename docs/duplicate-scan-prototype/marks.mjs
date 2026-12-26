// Từ đổi nghĩa theo nhóm. "chat": hai bên phải có đúng cùng tập từ. "long": chỉ xung đột khi cả hai bên đều nói mà nói khác nhau.
const W = (...w) => new RegExp(`(?<![\\p{L}])(${w.join('|')})(?![\\p{L}])`, 'gu');
const G = [
  ['chat', W('đồng biến', 'nghịch biến')], ['chat', W('cực đại', 'cực tiểu')],
  ['chat', W('lớn nhất', 'nhỏ nhất', 'tối đa', 'tối thiểu', 'ít nhất', 'nhiều nhất', 'cao nhất', 'thấp nhất'), { 'tối đa': 'lớn nhất', 'nhiều nhất': 'lớn nhất', 'cao nhất': 'lớn nhất', 'tối thiểu': 'nhỏ nhất', 'ít nhất': 'nhỏ nhất', 'thấp nhất': 'nhỏ nhất' }],
  ['chat', W('trung bình', 'trung vị', 'phương sai', 'độ lệch chuẩn', 'mốt', 'khoảng biến thiên', 'khoảng tứ phân vị', 'giá trị đại diện', 'cỡ mẫu', 'tần số')],
  ['chat', /(?<![\p{L}])(không)(?! gian)(?![\p{L}])/gu], ['long', W('đúng', 'sai')],
  ['long', W('đứng', 'ngang', 'xiên')], ['long', W('thứ 1', 'thứ 2', 'thứ 3', 'thứ 4')], ['long', W('song song', 'vuông góc')], ['long', W('diện tích', 'thể tích', 'chu vi')], ['long', /(?<!tập |tổ |trường |phù |kết |tổng )(?<![\p{L}])(giao|hợp|hiệu)(?![\p{L}]| điểm| tuyến)/gu],
];
export const marksOf = c => G.map(([, re, map]) => [...new Set((c.match(re) ?? []).map(w => map?.[w] ?? w))].sort().join('+'));
export const marksOk = (a, b) => G.every(([mode], i) => a[i] === b[i] || mode === 'long' && (!a[i] || !b[i]));
/** Hai bên chỉ lệch vì một bên không có từ nào của nhóm (gõ sai, viết tắt), không phải vì nói ngược nhau. */
export const marksLost = (a, b) => G.every((_, i) => a[i] === b[i] || !a[i] || !b[i]);
/** Mọi từ mang nghĩa trong đoạn, giữ số lần xuất hiện: câu nói cả "diện tích" lẫn "thể tích" mà bị đổi một từ thì tập từ không đổi, số lần thì đổi. */
export const markWords = c => G.flatMap(([, re, map]) => (c.match(re) ?? []).map(w => map?.[w] ?? w)).sort();
