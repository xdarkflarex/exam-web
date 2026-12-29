/** Các phép đo độ giống và phép nối tìm cặp giống nhau mà không so từng đôi. */

/** Jaccard của hai tập. Hai tập rỗng coi như giống hệt. */
export function setSimilarity<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): number {
  if (a.size === 0 && b.size === 0) return 1
  const [small, large] = a.size < b.size ? [a, b] : [b, a]
  let common = 0
  for (const item of small) if (large.has(item)) common++
  return common / (a.size + b.size - common)
}

/** Số phần tử chung của hai danh sách, tính cả lần lặp. */
export function commonCount<T>(a: readonly T[], b: readonly T[]): number {
  const left = new Map<T, number>()
  for (const item of a) left.set(item, (left.get(item) ?? 0) + 1)
  let common = 0
  for (const item of b) {
    const count = left.get(item) ?? 0
    if (count === 0) continue
    left.set(item, count - 1)
    common++
  }
  return common
}

/** Các phần tử của `a` không có trong `b` xét theo khoá, tính cả lần lặp. */
export function without<T>(a: readonly T[], b: readonly T[], keyOf: (item: T) => string): T[] {
  const left = new Map<string, number>()
  for (const item of b) left.set(keyOf(item), (left.get(keyOf(item)) ?? 0) + 1)
  return a.filter((item) => {
    const count = left.get(keyOf(item)) ?? 0
    if (count === 0) return true
    left.set(keyOf(item), count - 1)
    return false
  })
}

/** Jaccard có tính lần lặp. Dùng cho bộ số: "2, 2, 3" khác "2, 3". */
export function listSimilarity<T>(a: readonly T[], b: readonly T[]): number {
  if (a.length === 0 && b.length === 0) return 1
  const common = commonCount(a, b)
  return common / (a.length + b.length - common)
}

const GRAM = 5

/** Tập cụm 5 ký tự. Dùng ký tự chứ không dùng từ, vì công thức dính thành một khối. */
export function textGrams(text: string): Set<string> {
  const grams = new Set<string>()
  if (text.length <= GRAM) {
    if (text) grams.add(text)
    return grams
  }
  for (let i = 0; i + GRAM <= text.length; i++) grams.add(text.slice(i, i + GRAM))
  return grams
}

export function textSimilarity(a: string, b: string): number {
  return a === b ? 1 : setSimilarity(textGrams(a), textGrams(b))
}

/** Giao của hai mảng đã xếp tăng dần; trả -1 ngay khi chắc chắn không đạt `need`. */
function sortedOverlap(a: Int32Array, b: Int32Array, need: number): number {
  let i = 0
  let j = 0
  let common = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      common++
      i++
      j++
    } else if (a[i] < b[j]) i++
    else j++
    if (common + Math.min(a.length - i, b.length - j) < need) return -1
  }
  return common
}

/** Sai số dấu phẩy động: 0.55 * 20 ra 11.000000000000002, làm tròn lên sẽ thành 12. */
const EPSILON = 1e-9

/** Số cụm chung ít nhất để hai tập có tổng cỡ `sizes` đạt ngưỡng. */
const overlapNeeded = (threshold: number, sizes: number) =>
  Math.ceil((threshold / (1 + threshold)) * sizes - EPSILON)

/**
 * Mọi cặp `[i, j]` có độ giống từ `threshold` trở lên, theo vị trí trong `texts`.
 *
 * Lọc theo tiền tố (AllPairs/PPJoin): xếp cụm hiếm lên trước thì hai tập đủ giống
 * nhau buộc phải chung ít nhất một cụm trong đoạn đầu, nên chỉ cần tra chỉ mục
 * của đoạn đầu. Đây là phép nối ĐÚNG, không phải xấp xỉ: không bỏ sót cặp nào.
 * So từng đôi với 5.000 câu là 14 triệu lần so.
 */
export function similarPairs(texts: readonly string[], threshold: number): Array<[number, number]> {
  const sets = texts.map(textGrams)

  const frequency = new Map<string, number>()
  for (const set of sets) for (const gram of set) frequency.set(gram, (frequency.get(gram) ?? 0) + 1)
  const rank = new Map<string, number>()
  ;[...frequency.entries()]
    .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
    .forEach(([gram], order) => rank.set(gram, order))

  const records = sets
    .map((set, index) => ({
      index,
      grams: Int32Array.from([...set], (gram) => rank.get(gram) ?? 0).sort(),
    }))
    .filter((record) => record.grams.length > 0)
    .sort((a, b) => a.grams.length - b.grams.length || a.index - b.index)

  type Entry = (typeof records)[number]
  const prefixIndex = new Map<number, Entry[]>()
  const checkedAt = new Int32Array(texts.length).fill(-1)
  const pairs: Array<[number, number]> = []

  records.forEach((record, turn) => {
    const size = record.grams.length
    const shortest = Math.ceil(threshold * size - EPSILON)
    const prefix = size - shortest + 1
    for (let p = 0; p < prefix; p++) {
      const gram = record.grams[p]
      const bucket = prefixIndex.get(gram)
      if (!bucket) {
        prefixIndex.set(gram, [record])
        continue
      }
      for (const other of bucket) {
        if (other.index === record.index || other.grams.length < shortest) continue
        if (checkedAt[other.index] === turn) continue
        checkedAt[other.index] = turn
        const need = overlapNeeded(threshold, size + other.grams.length)
        if (sortedOverlap(record.grams, other.grams, need) >= need) {
          pairs.push(record.index < other.index ? [record.index, other.index] : [other.index, record.index])
        }
      }
      bucket.push(record)
    }
  })
  return pairs
}

/**
 * Như `similarPairs`, nhưng chỉ lấy cặp có ít nhất một chuỗi từ vị trí `from` trở đi.
 *
 * Kiểm một đề sắp nhập thì chỉ vài chục chuỗi là mới. Lập chỉ mục cho riêng chúng
 * rồi cho cả kho đi qua một lượt là đủ: nhanh gấp bảy lần ghép cả kho rồi lọc.
 */
export function similarPairsWithNew(
  texts: readonly string[],
  threshold: number,
  from: number
): Array<[number, number]> {
  const fresh = texts.slice(from).map(textGrams)
  /** Cụm có trong chuỗi mới nào, và đã đếm nó cho chuỗi nào gần nhất. */
  const holders = new Map<string, { foundIn: number[]; countedFor: number }>()
  fresh.forEach((grams, k) => {
    for (const gram of grams) {
      const holder = holders.get(gram)
      if (holder) holder.foundIn.push(k)
      else holders.set(gram, { foundIn: [k], countedFor: -1 })
    }
  })

  const pairs: Array<[number, number]> = []
  const common = new Int32Array(fresh.length)
  texts.forEach((text, i) => {
    common.fill(0)
    for (let at = 0; at === 0 || at + GRAM <= text.length; at++) {
      const holder = holders.get(text.slice(at, at + GRAM))
      if (!holder || holder.countedFor === i) continue
      holder.countedFor = i
      for (const k of holder.foundIn) common[k]++
    }
    // Lập tập cụm của `text` tốn hơn cả lượt đếm trên, mà gần như câu nào trong kho
    // cũng không đạt. Cụm chung không nhiều hơn cụm của `text`, nên riêng cỡ của
    // chuỗi mới đã đủ để loại; chỉ những chuỗi lọt qua mới phải lập tập.
    let size: number | null = null
    // Hai chuỗi đều mới thì chỉ lấy một lần, ở phía chuỗi đứng trước.
    for (let k = Math.max(0, i - from + 1); k < fresh.length; k++) {
      if (common[k] === 0 || common[k] < threshold * fresh[k].size - EPSILON) continue
      size ??= textGrams(text).size
      if (common[k] >= overlapNeeded(threshold, size + fresh[k].size)) pairs.push([i, from + k])
    }
  })
  return pairs
}
