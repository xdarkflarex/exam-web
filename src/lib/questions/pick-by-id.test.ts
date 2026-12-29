import assert from 'node:assert/strict'
import { test } from 'node:test'

import { parseQuestionIds, pickQuestionsByIds } from './pick-by-id.ts'

const bank = (rows: Record<string, string | null>) => {
  const requests: string[][] = []
  const fetchRows = async (ids: string[]) => {
    requests.push(ids)
    // Database trả theo thứ tự của nó, không theo thứ tự hỏi.
    return Object.entries(rows)
      .filter(([id]) => ids.includes(id))
      .map(([id, merged_into]) => ({ id, merged_into }))
  }
  return { requests, fetchRows }
}

test('tách mã theo dòng, dấu phẩy, chấm phẩy hoặc mảng JSON, bỏ mã lặp', () => {
  assert.deepEqual(parseQuestionIds(' Q_1_A\r\nQ_2_B, Q_3_C;Q_1_A\n\n'), ['Q_1_A', 'Q_2_B', 'Q_3_C'])
  assert.deepEqual(parseQuestionIds('["Q_1_A", "Q_2_B"]'), ['Q_1_A', 'Q_2_B'])
  assert.deepEqual(parseQuestionIds(' \n '), [])
})

test('giữ nguyên dấu chấm, chữ có dấu và ngoặc tròn trong mã', () => {
  assert.deepEqual(parseQuestionIds('ĐS.LG(1.GTLG.NB.001\nTK.TKRR.CSĐT.TH.005'), [
    'ĐS.LG(1.GTLG.NB.001',
    'TK.TKRR.CSĐT.TH.005',
  ])
})

test('giữ thứ tự dán, không theo thứ tự database trả về', async () => {
  const { fetchRows } = bank({ a: null, b: null, c: null })
  const { rows, missing, replaced } = await pickQuestionsByIds(['c', 'a', 'b'], fetchRows)
  assert.deepEqual(rows.map((row) => row.id), ['c', 'a', 'b'])
  assert.deepEqual([missing, replaced], [[], 0])
})

test('câu đã gộp thì lấy câu được giữ, đứng đúng chỗ của nó', async () => {
  const { fetchRows } = bank({ a: null, 'gộp vào x': 'x', b: null, x: null })
  const { rows, replaced } = await pickQuestionsByIds(['a', 'gộp vào x', 'b'], fetchRows)
  assert.deepEqual(rows.map((row) => row.id), ['a', 'x', 'b'])
  assert.equal(replaced, 1)
})

test('hai mã trỏ về cùng một câu thì chỉ lấy một lần', async () => {
  const { fetchRows } = bank({ x: null, a: null, 'gộp vào x': 'x' })
  const { rows } = await pickQuestionsByIds(['x', 'a', 'gộp vào x'], fetchRows)
  assert.deepEqual(rows.map((row) => row.id), ['x', 'a'])
})

test('mã không có trong ngân hàng được báo lại, không làm mất các câu khác', async () => {
  const { fetchRows } = bank({ a: null, 'gộp vào câu đã xoá': 'không còn' })
  const { rows, missing } = await pickQuestionsByIds(['gõ sai', 'a', 'gộp vào câu đã xoá'], fetchRows)
  assert.deepEqual(rows.map((row) => row.id), ['a'])
  assert.deepEqual(missing, ['gõ sai', 'gộp vào câu đã xoá'])
})

test('nhiều mã thì chia thành từng lượt gọi nhỏ', async () => {
  const ids = Array.from({ length: 250 }, (_, i) => `câu ${i}`)
  const { requests, fetchRows } = bank(Object.fromEntries(ids.map((id) => [id, null])))
  const { rows } = await pickQuestionsByIds(ids, fetchRows)
  assert.equal(rows.length, 250)
  assert.deepEqual(requests.map((request) => request.length), [100, 100, 50])
})
