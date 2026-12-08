'use client'

/**
 * Ghi mốc hoạt động khi học sinh thao tác ở trang chuẩn bị / trang làm bài —
 * những trang nằm ngoài layout có `SessionTimeoutProvider`. CHỈ ghi: không kiểm
 * hết hạn, không đăng xuất, không render gì. Lý do và giới hạn ở
 * `src/lib/session/activity-heartbeat.ts`.
 */

import { useEffect } from 'react'
import { ACTIVITY_EVENTS, STORAGE_KEYS } from '@/lib/session/constants'
import {
  createActivityRecorder,
  isIdleExpiredAt,
  lastActiveCookieString,
  readLastActiveAt,
} from '@/lib/session/activity-heartbeat'

function readStoredRole(): 'admin' | 'student' {
  try {
    // Do `SessionTimeoutProvider` ghi lúc mount ở layout của từng vai trò.
    return localStorage.getItem(STORAGE_KEYS.USER_ROLE) === 'admin' ? 'admin' : 'student'
  } catch {
    return 'student'
  }
}

function writeLastActive(timestamp: number) {
  // Cookie là thứ middleware đọc; localStorage là thứ provider đọc khi em quay
  // lại trang học sinh. Ghi cả hai như provider vẫn làm.
  document.cookie = lastActiveCookieString(timestamp)
  try {
    localStorage.setItem(STORAGE_KEYS.LAST_ACTIVE_AT, String(timestamp))
  } catch {
    // localStorage có thể bị chặn (chế độ riêng tư); cookie vẫn đủ cho middleware.
  }
}

export default function SessionActivityHeartbeat() {
  useEffect(() => {
    // Phiên đã quá hạn lúc vào trang thì đứng im: hồi sinh nó ở đây là mở cửa
    // sau cho cổng hết phiên. Middleware sẽ xử lý ở trang học sinh kế tiếp.
    if (isIdleExpiredAt(readLastActiveAt(document.cookie), Date.now(), readStoredRole())) {
      return
    }

    const record = createActivityRecorder(writeLastActive)
    const onActivity = () => {
      record()
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') record()
    }

    // Mở trang là một thao tác, như `SessionTimeoutProvider` vẫn tính lúc mount.
    record()
    ACTIVITY_EVENTS.forEach(event => {
      window.addEventListener(event, onActivity, { passive: true })
    })
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      ACTIVITY_EVENTS.forEach(event => {
        window.removeEventListener(event, onActivity)
      })
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  return null
}
