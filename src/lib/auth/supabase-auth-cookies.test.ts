/**
 * Cookie mà middleware xoá khi phiên hết hạn. Xoá thiếu thì phiên treo sống lại
 * không cần mật khẩu; xoá thừa thì đụng cookie không phải của Supabase.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { supabaseAuthCookieNames } from './supabase-auth-cookies.ts'

test('lấy đủ cookie phiên: bản gốc, các khúc và code verifier', () => {
  assert.deepEqual(
    supabaseAuthCookieNames([
      'sb-ibhqgjxnkgqqezjtgqej-auth-token',
      'sb-ibhqgjxnkgqqezjtgqej-auth-token.0',
      'sb-ibhqgjxnkgqqezjtgqej-auth-token.1',
      'sb-ibhqgjxnkgqqezjtgqej-auth-token-code-verifier',
    ]),
    [
      'sb-ibhqgjxnkgqqezjtgqej-auth-token',
      'sb-ibhqgjxnkgqqezjtgqej-auth-token.0',
      'sb-ibhqgjxnkgqqezjtgqej-auth-token.1',
      'sb-ibhqgjxnkgqqezjtgqej-auth-token-code-verifier',
    ]
  )
})

test('không đụng cookie khác của app', () => {
  assert.deepEqual(
    supabaseAuthCookieNames([
      'session_last_active_at',
      'session_start_at',
      'admin_2fa_verified',
      'auth_next',
      'theme',
    ]),
    []
  )
})

test('không nhận tên chỉ na ná', () => {
  assert.deepEqual(
    supabaseAuthCookieNames([
      'sb-ref-auth-token.abc',
      'sb-ref-auth-token-extra',
      'my-sb-ref-auth-token',
      'sb--auth-token',
      'sb-ref-auth-tokens',
    ]),
    []
  )
})

test('trộn lẫn và trùng tên thì chỉ trả mỗi cookie phiên một lần', () => {
  assert.deepEqual(
    supabaseAuthCookieNames([
      'theme',
      'sb-ref-auth-token.0',
      'session_last_active_at',
      'sb-ref-auth-token.0',
    ]),
    ['sb-ref-auth-token.0']
  )
})
