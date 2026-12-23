'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export interface AdminIdentity {
  name: string
  roleLabel: string
}

/**
 * Ai đang đăng nhập, để đầu trang hiện đúng tên thay cho chữ "Admin" viết cứng.
 *
 * Nhớ ở cấp module: đầu trang nằm trong từng trang nên cứ chuyển trang là gắn
 * lại, không nên hỏi server mỗi lần. An toàn vì đăng xuất hay đổi tài khoản đều
 * tải lại cả trang (`navigateWithFullReload`), bản nhớ này mất theo.
 */
let cached: Promise<AdminIdentity | null> | null = null

async function load(): Promise<AdminIdentity | null> {
  const supabase = createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return null
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('full_name, email, role')
    .eq('id', data.user.id)
    .single()
  if (error || !profile) return null
  return {
    name: profile.full_name?.trim() || profile.email || 'Tài khoản quản trị',
    roleLabel: profile.role === 'admin' ? 'Quản trị viên' : 'Giáo viên',
  }
}

export function useAdminIdentity(): AdminIdentity | null {
  const [identity, setIdentity] = useState<AdminIdentity | null>(null)
  useEffect(() => {
    let cancelled = false
    cached ??= load().catch(() => null)
    void cached.then((value) => {
      if (value === null) cached = null
      if (!cancelled) setIdentity(value)
    })
    return () => {
      cancelled = true
    }
  }, [])
  return identity
}
