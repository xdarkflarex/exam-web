import assert from 'node:assert/strict'
import { test } from 'node:test'
import { exportFileName, toCsv, type ExportColumn } from './table-export.ts'

interface Row {
  name: string
  score: number | null
}
const columns: ExportColumn<Row>[] = [
  { header: 'Họ tên', value: (row) => row.name },
  { header: 'Điểm', value: (row) => row.score },
]

test('dấu phẩy, ngoặc kép và xuống dòng đều được bao ngoặc kép', () => {
  assert.equal(
    toCsv(columns, [{ name: 'An, "Bé"\nLớp 10', score: 7.5 }]),
    'Họ tên,Điểm\r\n"An, ""Bé""\nLớp 10",7.5'
  )
})

test('tên bắt đầu như công thức không chạy trong Excel, số âm thật vẫn là số', () => {
  assert.equal(
    toCsv(columns, [{ name: '=HYPERLINK("x")', score: -1 }]),
    'Họ tên,Điểm\r\n"\'=HYPERLINK(""x"")",-1'
  )
})

test('ô trống khi chưa có điểm, không ghi "null" hay 0', () => {
  assert.equal(toCsv(columns, [{ name: 'An', score: null }]), 'Họ tên,Điểm\r\nAn,')
})

test('ngày trong tên tệp theo giờ Việt Nam', () => {
  // 18:00 UTC ngày 22 đã là 01:00 ngày 23 ở Việt Nam.
  assert.equal(exportFileName('bang-diem', 'csv', new Date('2026-12-22T18:00:00Z')), 'bang-diem_2026-12-23.csv')
})
