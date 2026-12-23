/**
 * Đọc HẾT mọi dòng của một truy vấn PostgREST.
 *
 * PostgREST của Supabase trả tối đa 1000 dòng mỗi câu truy vấn và CẮT IM LẶNG
 * phần còn lại: không lỗi, không cảnh báo. Trang Thống kê từng tính trên 1000
 * câu trả lời đầu tiên trong tổng số 1389 mà không ai biết. Mọi truy vấn có số
 * dòng tăng theo thời gian phải đi qua đây.
 */

export const PAGE_SIZE = 1000

export type PageResult<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>

/** `build(from, to)` phải có `.order(...)` theo khoá duy nhất để các trang không chồng nhau. */
export async function fetchAll<T>(build: (from: number, to: number) => PageResult<T>): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(error.message)
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE_SIZE) return rows
  }
}

/** Chạy `task` cho từng phần tử, nhiều nhất `limit` việc cùng lúc. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next
        next += 1
        results[index] = await task(items[index])
      }
    })
  )
  return results
}

/** Cắt danh sách id thành từng khúc: `.in(...)` đi trong URL nên không dài vô hạn được. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size))
  }
  return chunks
}
