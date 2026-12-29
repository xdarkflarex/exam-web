/**
 * Chọn câu bằng cách dán mã.
 *
 * Mã thường chép từ app question-bank (nút "Chép mã" sau khi import một đề), đúng
 * thứ tự câu trong đề và gồm cả những câu dùng lại câu có sẵn. Vì vậy kết quả giữ
 * nguyên thứ tự dán.
 */

/** Nhiều hơn mức này thường là dán nhầm cả một văn bản. */
export const MAX_PASTED_IDS = 300

const IDS_PER_REQUEST = 100

/** Mỗi dòng một mã, hoặc cách nhau bằng dấu phẩy, chấm phẩy; dán cả mảng JSON cũng được. */
export function parseQuestionIds(text: string): string[] {
  return [...new Set(text.split(/[\s,;"'[\]]+/).filter(Boolean))]
}

export interface PickedByIds<Row> {
  /** Theo thứ tự dán, mỗi câu một lần. */
  rows: Row[]
  /** Mã không có trong ngân hàng. */
  missing: string[]
  /** Số mã đã gộp vào câu khác, được thay bằng câu giữ lại. */
  replaced: number
}

/** `ids` là kết quả của `parseQuestionIds`; `fetchRows` đọc từng nhóm mã từ database. */
export async function pickQuestionsByIds<Row extends { id: string; merged_into: string | null }>(
  ids: readonly string[],
  fetchRows: (ids: string[]) => Promise<Row[]>
): Promise<PickedByIds<Row>> {
  const read = async (wanted: readonly string[]) => {
    const found = new Map<string, Row>()
    for (let from = 0; from < wanted.length; from += IDS_PER_REQUEST) {
      for (const row of await fetchRows(wanted.slice(from, from + IDS_PER_REQUEST))) found.set(row.id, row)
    }
    return found
  }

  const pasted = await read(ids)
  // Một bước là tới: lúc gộp, database dời luôn các lần gộp cũ về câu được giữ.
  const keepers = await read([
    ...new Set([...pasted.values()].flatMap((row) => row.merged_into ?? [])),
  ])

  const rows = new Map<string, Row>()
  const missing: string[] = []
  let replaced = 0
  for (const id of ids) {
    const row = pasted.get(id)
    const kept = row?.merged_into ? keepers.get(row.merged_into) : row
    if (!kept) {
      missing.push(id)
      continue
    }
    if (kept !== row) replaced += 1
    rows.set(kept.id, kept)
  }
  return { rows: [...rows.values()], missing, replaced }
}
