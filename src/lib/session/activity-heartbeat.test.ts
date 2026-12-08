/**
 * Nhịp hoạt động ở trang làm bài. Ca quan trọng nhất là ca cuối: làm bài 90 phút
 * rồi nộp — trước bản sửa, mốc hoạt động dừng ở lúc vào đề và trang kết quả coi
 * em là treo máy.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { IDLE_TIMEOUT } from './constants.ts'
import {
  LAST_ACTIVE_COOKIE,
  LAST_ACTIVE_COOKIE_MAX_AGE_SECONDS,
  createActivityRecorder,
  isAssessmentEntryPath,
  isIdleExpiredAt,
  lastActiveCookieString,
  readLastActiveAt,
} from './activity-heartbeat.ts'

const MINUTE = 60 * 1000

test('cookie mang đúng tên middleware đọc, đọc lại ra đúng mốc', () => {
  // Tên này gõ tay trong `src/middleware.ts` (SESSION_COOKIE_KEYS.LAST_ACTIVE_AT).
  assert.equal(LAST_ACTIVE_COOKIE, 'session_last_active_at')
  const cookie = lastActiveCookieString(1_765_000_000_000)
  assert.equal(
    cookie,
    `session_last_active_at=1765000000000; path=/; max-age=${LAST_ACTIVE_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`,
  )
  assert.equal(LAST_ACTIVE_COOKIE_MAX_AGE_SECONDS, 24 * 60 * 60)
  assert.equal(readLastActiveAt(cookie.split(';')[0]), 1_765_000_000_000)
})

test('readLastActiveAt: giữa nhiều cookie, thiếu, hỏng, hay tên gần giống', () => {
  assert.equal(readLastActiveAt('a=1; session_last_active_at=42; b=2'), 42)
  assert.equal(readLastActiveAt('session_last_active_at=42'), 42)
  assert.equal(readLastActiveAt(''), null)
  assert.equal(readLastActiveAt('a=1; b=2'), null)
  assert.equal(readLastActiveAt('session_last_active_at=abc'), null)
  assert.equal(readLastActiveAt('session_last_active_at='), null)
  assert.equal(readLastActiveAt('xsession_last_active_at=42'), null)
  assert.equal(readLastActiveAt('session_last_active_at_old=42'), null)
})

test('isIdleExpiredAt khớp ngưỡng của middleware', () => {
  const now = 10_000 * MINUTE
  assert.equal(isIdleExpiredAt(null, now), false, 'không có mốc thì không chặn')
  assert.equal(isIdleExpiredAt(now - 29 * MINUTE, now), false)
  assert.equal(isIdleExpiredAt(now - IDLE_TIMEOUT.student, now), false, 'đúng bằng ngưỡng chưa quá')
  assert.equal(isIdleExpiredAt(now - 31 * MINUTE, now), true)
  assert.equal(isIdleExpiredAt(now - 16 * MINUTE, now, 'admin'), true)
  assert.equal(isIdleExpiredAt(now - 14 * MINUTE, now, 'admin'), false)
})

test('isAssessmentEntryPath: chỉ trang vào bài, không phải trang đang làm bài', () => {
  assert.equal(isAssessmentEntryPath('/exam/prepare/abc'), true)
  assert.equal(isAssessmentEntryPath('/homework/prepare/abc'), true)
  // Đang làm bài: tuyệt đối không bị chặn vì treo máy.
  assert.equal(isAssessmentEntryPath('/exam/abc'), false)
  assert.equal(isAssessmentEntryPath('/exam/abc/result'), false)
  assert.equal(isAssessmentEntryPath('/practice/abc'), false)
  assert.equal(isAssessmentEntryPath('/homework/abc'), false)
  assert.equal(isAssessmentEntryPath('/exam/preparex/abc'), false)
  assert.equal(isAssessmentEntryPath('/student/exams'), false)
})

test('createActivityRecorder giới hạn tần suất ghi', () => {
  let clock = 0
  const written: number[] = []
  const record = createActivityRecorder(timestamp => written.push(timestamp), () => clock, 1000)

  assert.equal(record(), true)
  clock = 500
  assert.equal(record(), false)
  clock = 1000
  assert.equal(record(), true)
  clock = 1999
  assert.equal(record(), false)
  clock = 5000
  assert.equal(record(), true)
  assert.deepEqual(written, [0, 1000, 5000])
})

test('làm bài 90 phút, có quãng 40 phút giải trên giấy, nộp xong không bị coi là treo máy', () => {
  const start = 1_000 * MINUTE
  let clock = start
  let cookieLastActive: number | null = start - 2 * MINUTE // vừa rời danh sách đề
  const record = createActivityRecorder(timestamp => {
    cookieLastActive = timestamp
  }, () => clock)

  // Vào trang làm bài: phiên còn hạn nên nhịp chạy.
  assert.equal(isIdleExpiredAt(cookieLastActive, clock), false)
  record()
  clock = start + 2 * MINUTE
  record() // trả lời vài câu đầu
  clock = start + 42 * MINUTE
  record() // 40 phút giải trên giấy rồi quay lại máy
  clock = start + 90 * MINUTE
  record() // bấm "Nộp bài"

  // Trình duyệt chuyển sang /result: middleware so mốc với ngưỡng treo máy.
  const atResultPage = clock + 2_000
  assert.equal(isIdleExpiredAt(cookieLastActive, atResultPage), false)

  // Đối chứng — trước bản sửa không ai ghi mốc trong lúc làm bài.
  assert.equal(isIdleExpiredAt(start - 2 * MINUTE, atResultPage), true)
})
