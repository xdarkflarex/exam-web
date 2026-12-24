/**
 * Ai được xoá tài khoản nào. Sai ở đây là mất dữ liệu không hoàn lại được, nên
 * từng ca chặn đều có test riêng.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ACCOUNT_DELETE_CONFIRM,
  canSelfDelete,
  chunk,
  hasDeletionConfirm,
  isDeletionFunctionReady,
  mapDeletionRpcError,
  readBearerToken,
  uniquePaths,
} from './deletion.ts'

test('chỉ nhận đúng dạng Bearer <token>', () => {
  assert.equal(readBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi')
  assert.equal(readBearerToken('bearer abc'), 'abc')
  assert.equal(readBearerToken(null), null)
  assert.equal(readBearerToken(''), null)
  assert.equal(readBearerToken('abc'), null)
  assert.equal(readBearerToken('Basic abc'), null)
  assert.equal(readBearerToken('Bearer '), null)
  // Hai token trong một header là rác, không phải "lấy cái đầu".
  assert.equal(readBearerToken('Bearer a b'), null)
})

test('phải gửi đúng giá trị xác nhận — chặn lệnh gọi nhầm', () => {
  assert.equal(hasDeletionConfirm({ confirm: ACCOUNT_DELETE_CONFIRM }), true)
  assert.equal(hasDeletionConfirm({ confirm: 'yes' }), false)
  assert.equal(hasDeletionConfirm({}), false)
  assert.equal(hasDeletionConfirm(null), false)
  assert.equal(hasDeletionConfirm([ACCOUNT_DELETE_CONFIRM]), false)
  assert.equal(hasDeletionConfirm('delete-my-account'), false)
})

test('chỉ học sinh tự xoá được; giáo viên và admin thì không', () => {
  assert.equal(canSelfDelete('student'), true)
  assert.equal(canSelfDelete('teacher'), false)
  assert.equal(canSelfDelete('admin'), false)
  assert.equal(canSelfDelete('something-else'), false)
})

test('không có hồ sơ thì cho xoá (Google chưa khai hồ sơ, hoặc gọi lại sau lỗi)', () => {
  assert.equal(canSelfDelete(null), true)
  assert.equal(canSelfDelete(undefined), true)
})

test('lỗi của hàm SQL thành phản hồi HTTP có nghĩa', () => {
  assert.equal(mapDeletionRpcError('ACCOUNT_DELETE_ONLY_STUDENT').status, 403)
  const blocked = mapDeletionRpcError('ACCOUNT_DELETE_BLOCKED: exam_assignments_student_id_fkey')
  assert.equal(blocked.status, 409)
  // Không lộ tên ràng buộc ra người dùng.
  assert.ok(!blocked.message.includes('fkey'))
  assert.equal(
    mapDeletionRpcError('Could not find the function public.delete_student_account_data').status,
    503
  )
  assert.equal(mapDeletionRpcError('something unexpected').status, 500)
  assert.equal(mapDeletionRpcError(null).status, 500)
})

test('lỗi sau bước xoá ảnh không được nói "không có gì bị xoá"', () => {
  for (const raw of ['ACCOUNT_DELETE_BLOCKED: x', 'boom']) {
    const { message } = mapDeletionRpcError(raw)
    assert.doesNotMatch(message, /Không có gì bị xoá/)
    assert.match(message, /ảnh bài tự luận có thể đã bị xoá/)
  }
})

test('chỉ coi hàm là sẵn sàng khi nó từ chối đúng mã; lỗi lạ thì không', () => {
  assert.equal(isDeletionFunctionReady('ACCOUNT_DELETE_NO_USER'), true)
  assert.equal(isDeletionFunctionReady('Could not find the function public.x'), false)
  assert.equal(isDeletionFunctionReady('permission denied for function x'), false)
  assert.equal(isDeletionFunctionReady(null), false)
})

test('chia lô đường dẫn tệp', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]])
  assert.deepEqual(chunk([], 100), [])
  assert.throws(() => chunk([1], 0), RangeError)
})

test('gộp đường dẫn từ hai bảng, bỏ trùng và rỗng', () => {
  assert.deepEqual(
    uniquePaths(['a/1', 'a/2', null], ['a/2', 'homework/x', '', undefined]),
    ['a/1', 'a/2', 'homework/x']
  )
})
