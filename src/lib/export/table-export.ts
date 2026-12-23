/**
 * Xuất một bảng ra CSV hoặc Excel.
 *
 * Họ tên và tên đề do người dùng nhập, nên hai điều sau là bắt buộc:
 *   - Bao ngoặc kép cho ô có dấu phẩy, ngoặc kép HOẶC xuống dòng. Bản cũ quên
 *     xuống dòng nên một tên đề hai dòng làm lệch cả bảng.
 *   - Ô bắt đầu bằng `= + - @` bị Excel hiểu là CÔNG THỨC khi mở CSV. Thêm dấu
 *     nháy đơn ở đầu để nó là chữ. Chỉ áp cho chữ, không áp cho số âm thật.
 */

export type CellValue = string | number | null

export interface ExportColumn<T> {
  header: string
  value: (row: T) => CellValue
  /** Độ rộng cột trong Excel, tính theo số ký tự. */
  width?: number
}

export type ExportFormat = 'xlsx' | 'csv'

function csvCell(value: CellValue): string {
  if (value === null) return ''
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv<T>(columns: readonly ExportColumn<T>[], rows: readonly T[]): string {
  const lines = [columns.map((column) => csvCell(column.header)).join(',')]
  for (const row of rows) lines.push(columns.map((column) => csvCell(column.value(row))).join(','))
  return lines.join('\r\n')
}

/** `bang-diem_2026-12-23.xlsx`, ngày theo giờ Việt Nam. */
export function exportFileName(base: string, format: ExportFormat, now: Date = new Date()): string {
  const day = new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10)
  return `${base}_${day}.${format}`
}

export async function downloadTable<T>(options: {
  format: ExportFormat
  baseName: string
  sheetName: string
  columns: readonly ExportColumn<T>[]
  rows: readonly T[]
}): Promise<string> {
  const { format, baseName, sheetName, columns, rows } = options
  const fileName = exportFileName(baseName, format)

  if (format === 'csv') {
    // BOM để Excel nhận đúng tiếng Việt có dấu.
    const blob = new Blob(['\ufeff' + toCsv(columns, rows)], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    link.click()
    URL.revokeObjectURL(url)
    return fileName
  }

  // `xlsx` nặng, chỉ tải khi thật sự bấm xuất.
  const XLSX = await import('xlsx')
  const sheet = XLSX.utils.aoa_to_sheet([
    columns.map((column) => column.header),
    ...rows.map((row) => columns.map((column) => column.value(row))),
  ])
  sheet['!cols'] = columns.map((column) => ({ wch: column.width ?? 16 }))
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, sheetName.slice(0, 31))
  XLSX.writeFile(book, fileName)
  return fileName
}
