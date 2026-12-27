import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findTheoryForLesson, lessonTitleKey, plainLessonTitle, sgkCategoryOfDir, sgkLessonLabels, type SgkTreeRow } from './sgk-tree.ts'

const row = (theory_id: string, section_id: string, section_name: string, title: string) =>
  ({ theory_id, section_id, section_name, title }) as SgkTreeRow

test('mục một bài dùng tên trong sách, mục nhiều bài giữ số bài và tên riêng', () => {
  const labels = sgkLessonLabels([
    row('a', 's1', 'Bài 1. Tính đơn điệu và cực trị của hàm số', 'TÍNH ĐƠN ĐIỆU CỦA HÀM SỐ'),
    row('b', 's1', 'Bài 1. Tính đơn điệu và cực trị của hàm số', 'CỰC TRỊ CỦA HÀM SỐ'),
    row('c', 's2', 'Bài 2. Giá trị lớn nhất và giá trị nhỏ nhất của hàm số', 'GIÁ TRỊ LỚN NHẤT'),
  ])
  assert.equal(labels.get('a'), 'Bài 1. Tính đơn điệu của hàm số')
  assert.equal(labels.get('b'), 'Bài 1. Cực trị của hàm số')
  assert.equal(labels.get('c'), 'Bài 2. Giá trị lớn nhất và giá trị nhỏ nhất của hàm số')
})

test('khoá tên bỏ qua số bài, hoa thường và kiểu đặt dấu', () => {
  assert.equal(lessonTitleKey('Bài 7. Hệ trục toạ độ  trong không gian'), lessonTitleKey('HỆ TRỤC TỌA ĐỘ TRONG KHÔNG GIAN'))
  assert.notEqual(lessonTitleKey('Hàm số bậc hai'), lessonTitleKey('Hàm số'))
})

test('tên bài từ LaTeX thành văn bản thuần và khớp được khung trong sách', () => {
  const title = plainLessonTitle('GIÁ TRỊ LƯỢNG GIÁC CỦA MỘT GÓC TỪ $0^\\circ$ ĐẾN $180^\\circ$')
  assert.equal(title, 'GIÁ TRỊ LƯỢNG GIÁC CỦA MỘT GÓC TỪ 0° ĐẾN 180°')
  assert.equal(lessonTitleKey(title), lessonTitleKey('Bài 5. Giá trị lượng giác của một góc từ 0° đến 180°'))
  assert.equal(plainLessonTitle('THỐNG KÊ LỚP 10--11'), 'THỐNG KÊ LỚP 10–11')
})

test('tìm bài: đúng chương trước, rồi tới bài duy nhất trong lớp', () => {
  const positions = new Map([
    ['s-c3', { category_id: 'c3', topic_id: 'l12' }],
    ['s-c4', { category_id: 'c4', topic_id: 'l12' }],
    ['s-pl', { category_id: 'pl', topic_id: 'l12' }],
    ['s-l11', { category_id: 'l11-c2', topic_id: 'l11' }],
  ])
  const theories = [
    { id: 'on-tap', section_id: 's-pl', title: 'ÔN TẬP ĐẠO HÀM' },
    { id: 'cuoi-3', section_id: 's-c3', title: 'HỆ THỐNG HÓA VÀ BÀI TẬP CUỐI CHƯƠNG' },
    { id: 'cuoi-4', section_id: 's-c4', title: 'HỆ THỐNG HÓA VÀ BÀI TẬP CUỐI CHƯƠNG' },
    { id: 'l11', section_id: 's-l11', title: 'Dãy số' },
  ]
  const find = (categoryId: string, title: string) =>
    findTheoryForLesson(theories, positions, { categoryId, topicId: 'l12', title })?.id
  assert.equal(find('c1', 'ÔN TẬP ĐẠO HÀM'), 'on-tap')
  assert.equal(find('c4', 'Hệ thống hoá và bài tập cuối chương'), 'cuoi-4')
  assert.equal(find('c1', 'HỆ THỐNG HÓA VÀ BÀI TẬP CUỐI CHƯƠNG'), undefined)
  assert.equal(find('c1', 'DÃY SỐ'), undefined)
})

test('thư mục chương trong kho LaTeX suy ra id chương', () => {
  assert.equal(sgkCategoryOfDir('lop10/chuong01-menh-de-va-tap-hop'), 'sgk-l10-c01')
  assert.equal(sgkCategoryOfDir('lop12/chuong03-thong-ke'), 'sgk-l12-c03')
  assert.equal(sgkCategoryOfDir('lop12/chuong04-nguyen-ham-va-tich-phan'), 'sgk-l12-c04')
  assert.equal(sgkCategoryOfDir('lop12/phu-luc-kien-thuc-nen'), 'sgk-l12-pl')
  assert.equal(sgkCategoryOfDir('lop12/chuyen-de-hoc-tap'), 'sgk-l12-cd')
  assert.equal(sgkCategoryOfDir('lop12/nhap'), null)
  assert.equal(sgkCategoryOfDir('chuong04-nguyen-ham'), null)
})
