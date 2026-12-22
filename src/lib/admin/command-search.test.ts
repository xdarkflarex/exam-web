import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { foldText, searchCommands } from './command-search.ts'

const COMMANDS = [
  { label: 'Tổng quan', group: 'Trang' },
  { label: 'Đề thi', group: 'Dạy học', keywords: 'thi thử ôn tập' },
  { label: 'Câu hỏi', group: 'Dạy học' },
  { label: 'Bài tập về nhà', group: 'Dạy học', keywords: 'btvn' },
  { label: 'Tài khoản', group: 'Hệ thống', keywords: 'đặt lại mật khẩu' },
  { label: 'Tạo đề thi', group: 'Làm ngay' },
  { label: 'Chấm AI (tự luận)', group: 'Hệ thống' },
]

const labels = (query: string) => searchCommands(COMMANDS, query).map((command) => command.label)

describe('foldText', () => {
  it('bỏ dấu, chữ đ, chữ hoa và khoảng trắng thừa', () => {
    assert.equal(foldText('  Đề   Thi THỬ '), 'de thi thu')
  })
})

describe('searchCommands', () => {
  it('ô trống thì giữ nguyên cả danh sách và thứ tự', () => {
    assert.deepEqual(labels('   '), COMMANDS.map((command) => command.label))
  })

  it('gõ không dấu và có dấu ra cùng kết quả, khớp nguyên tên đứng đầu', () => {
    assert.deepEqual(labels('de thi'), ['Đề thi', 'Tạo đề thi'])
    assert.deepEqual(labels('đề thi'), labels('de thi'))
  })

  it('không cần đúng thứ tự từ', () => {
    assert.deepEqual(labels('thi tạo'), ['Tạo đề thi'])
  })

  it('tìm được qua từ khoá và tên nhóm', () => {
    assert.deepEqual(labels('mat khau'), ['Tài khoản'])
    assert.deepEqual(labels('btvn'), ['Bài tập về nhà'])
    assert.deepEqual(labels('he thong'), ['Tài khoản', 'Chấm AI (tự luận)'])
  })

  it('tìm được từ nằm trong ngoặc', () => {
    assert.deepEqual(labels('tu luan'), ['Chấm AI (tự luận)'])
  })

  it('không khớp thì trả danh sách rỗng', () => {
    assert.deepEqual(labels('xyz'), [])
  })
})
