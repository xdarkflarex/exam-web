/**
 * Từ mang nghĩa hay gặp: đổi một từ là thành câu khác, dù chữ giống nhau tới 98 %.
 *
 * "tứ phân vị thứ nhất" và "tứ phân vị thứ ba", "đồng biến" và "nghịch biến",
 * "lớn nhất" và "nhỏ nhất". Độ giống của chuỗi không thấy được những chỗ này nên
 * phải dò riêng. Danh sách này chỉ để LOẠI bớt cặp chắc chắn khác nhau; nó không
 * đủ để kết luận hai câu như nhau, việc đó là của `words.ts`.
 */

interface WordGroup {
  /**
   * `strict`: hai câu phải nhắc tới đúng cùng tập từ của nhóm.
   * `loose`: chỉ xung đột khi cả hai câu đều nhắc mà nhắc khác nhau. Dùng cho từ
   * hay bị lược ở một bản, như "tiệm cận (đứng)".
   */
  mode: 'strict' | 'loose'
  pattern: RegExp
  /** Từ cùng nghĩa quy về một từ. */
  aliases?: Readonly<Record<string, string>>
}

const words = (...list: string[]) => new RegExp(`(?<![\\p{L}])(${list.join('|')})(?![\\p{L}])`, 'gu')

const GROUPS: readonly WordGroup[] = [
  { mode: 'strict', pattern: words('đồng biến', 'nghịch biến') },
  { mode: 'strict', pattern: words('cực đại', 'cực tiểu') },
  {
    mode: 'strict',
    pattern: words(
      'lớn nhất', 'nhỏ nhất', 'tối đa', 'tối thiểu',
      'ít nhất', 'nhiều nhất', 'cao nhất', 'thấp nhất'
    ),
    aliases: {
      'tối đa': 'lớn nhất', 'nhiều nhất': 'lớn nhất', 'cao nhất': 'lớn nhất',
      'tối thiểu': 'nhỏ nhất', 'ít nhất': 'nhỏ nhất', 'thấp nhất': 'nhỏ nhất',
    },
  },
  {
    mode: 'strict',
    pattern: words(
      'trung bình', 'trung vị', 'phương sai', 'độ lệch chuẩn', 'mốt', 'khoảng biến thiên',
      'khoảng tứ phân vị', 'giá trị đại diện', 'cỡ mẫu', 'tần số'
    ),
  },
  // "không" trong "không gian" không phải phủ định.
  { mode: 'strict', pattern: /(?<![\p{L}])(không)(?! gian)(?![\p{L}])/gu },
  { mode: 'loose', pattern: words('đúng', 'sai') },
  { mode: 'loose', pattern: words('đứng', 'ngang', 'xiên') },
  { mode: 'loose', pattern: words('thứ 1', 'thứ 2', 'thứ 3', 'thứ 4') },
  { mode: 'loose', pattern: words('song song', 'vuông góc') },
  { mode: 'loose', pattern: words('diện tích', 'thể tích', 'chu vi') },
  // Phép toán tập hợp. "giao điểm", "tập hợp", "tổ hợp" là chuyện khác.
  {
    mode: 'loose',
    pattern: /(?<!tập |tổ |trường |phù |kết |tổng )(?<![\p{L}])(giao|hợp|hiệu)(?![\p{L}]| điểm| tuyến)/gu,
  },
]

/** Với mỗi nhóm, tập từ mà câu nhắc tới. Nhận chuỗi đã qua `canon` và hạ chữ thường. */
export function marksOf(text: string): string[] {
  return GROUPS.map(({ pattern, aliases }) => {
    const words = (text.match(pattern) ?? []).map((word) => aliases?.[word] ?? word)
    return [...new Set(words)].sort().join('+')
  })
}

/** Hai câu không nói ngược nhau ở nhóm từ nào. */
export function marksAgree(a: readonly string[], b: readonly string[]): boolean {
  return GROUPS.every((group, i) => a[i] === b[i] || (group.mode === 'loose' && (!a[i] || !b[i])))
}

/** Chỗ khác nhau chỉ là một bên thiếu hẳn từ của nhóm (gõ sai, viết tắt), không phải nói ngược. */
export function marksOnlyMissing(a: readonly string[], b: readonly string[]): boolean {
  return GROUPS.every((_group, i) => a[i] === b[i] || !a[i] || !b[i])
}
