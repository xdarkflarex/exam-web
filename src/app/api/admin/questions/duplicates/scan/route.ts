import type { NextRequest } from 'next/server'
import { checkCronSecret } from '@/lib/auth/cron-secret'
import { createAdminClient } from '@/lib/essay-ai/uploads'
import { json, requireAdmin } from '@/lib/questions/audit-server'
import { runDuplicateScan } from '@/lib/questions/duplicate-scan-server'

/**
 * POST /api/admin/questions/duplicates/scan
 *
 * Quét cả ngân hàng tìm câu trùng. Không gọi AI, không sửa câu hỏi nào: chỉ ghi các
 * cặp nghi trùng để duyệt ở `/admin/questions/duplicates`.
 *
 * HAI NGƯỜI GỌI: lịch chạy đêm mang `Authorization: Bearer <CRON_SECRET>`, và nút
 * "Quét ngay" mang phiên đăng nhập của admin. Có header `Authorization` thì chỉ xét
 * secret, sai là dừng, không lùi về phiên đăng nhập.
 */

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(request: NextRequest) {
  const authorization = request.headers.get('authorization')
  let admin
  if (authorization) {
    const secret = checkCronSecret(authorization, process.env.CRON_SECRET)
    if (secret === 'mismatch') return json({ error: 'Không có quyền.', code: 'UNAUTHORIZED' }, 401)
    admin = secret === 'ok' ? createAdminClient() : null
    if (!admin) return json({ error: 'Hệ thống chưa sẵn sàng.', code: 'SERVER_CONFIG_ERROR' }, 503)
  } else {
    const guard = await requireAdmin()
    if (!guard.ok) return guard.response
    admin = guard.ctx.admin
  }

  try {
    const summary = await runDuplicateScan(admin, authorization ? 'dinh_ky' : 'tay')
    return json({ code: 'OK', ...summary })
  } catch (error) {
    console.error('[duplicates scan]', error instanceof Error ? error.message : 'unknown')
    return json({ error: 'Không quét được. Danh sách cũ còn nguyên.', code: 'SCAN_FAILED' }, 500)
  }
}
