-- 20261223_admin_otp_lockdown.sql
--
-- Khoá bảng `admin_otp_codes` lại cho riêng server.
--
-- ---------------------------------------------------------------------------
-- VÌ SAO
-- ---------------------------------------------------------------------------
--
-- Đọc trực tiếp trên production ngày 2026-12-23: bảng này RLS TẮT, và cả `anon`
-- lẫn `authenticated` đều có SELECT, INSERT, UPDATE, DELETE. Anon key nằm sẵn
-- trong trình duyệt của mọi người mở trang, nên bất cứ ai cũng đọc được mã bước
-- hai vừa gửi cho admin. Mã tới nay lại lưu ở dạng đọc được.
--
-- Từ bản code đi kèm, database chỉ giữ HMAC của mã, nên đọc bảng không còn ra
-- mã. Nhưng quyền GHI vẫn là lỗ: sửa cột `otp_code` về lại 5 lượt thử là đoán
-- được không giới hạn. Migration này bịt nốt phần đó.
--
-- ---------------------------------------------------------------------------
-- THỨ TỰ BẮT BUỘC: DEPLOY CODE TRƯỚC, ÁP MIGRATION SAU
-- ---------------------------------------------------------------------------
--
-- Code cũ đọc và ghi bảng này bằng phiên của người dùng (vai trò
-- `authenticated`). Áp migration khi code cũ còn chạy VÀ công tắc OTP đang bật
-- thì không admin nào nhận được mã, tức là khoá cửa chính mình. Code mới dùng
-- service role nên chạy được cả trước lẫn sau migration.
--
-- ---------------------------------------------------------------------------
-- PHẠM VI
-- ---------------------------------------------------------------------------
--
-- Bật RLS (không policy nào: chỉ service_role đi qua) và thu quyền của `anon`,
-- `authenticated` trên MỘT bảng. KHÔNG đổi cấu trúc, KHÔNG xoá dòng nào. Các mã
-- cũ lưu dạng đọc được đã hết hạn từ lâu và code mới không nhận dạng đó nữa.
--
-- PREFLIGHT:  supabase/preflight/20261223_admin_otp_lockdown_preflight.sql
-- POSTFLIGHT: supabase/preflight/20261223_admin_otp_lockdown_postflight.sql
-- ROLLBACK:   supabase/rollback/20261223_admin_otp_lockdown_rollback.sql

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.admin_otp_codes') IS NULL THEN
    RAISE EXCEPTION 'THIEU_BANG: public.admin_otp_codes không tồn tại';
  END IF;

  -- Thiếu quyền này thì chính server cũng không gửi được mã sau khi khoá.
  -- Hỏi từng quyền: gộp chung một chuỗi thì có MỘT quyền là hàm đã trả true.
  IF NOT (
    has_table_privilege('service_role', 'public.admin_otp_codes', 'SELECT')
    AND has_table_privilege('service_role', 'public.admin_otp_codes', 'INSERT')
    AND has_table_privilege('service_role', 'public.admin_otp_codes', 'UPDATE')
    AND has_table_privilege('service_role', 'public.admin_otp_codes', 'DELETE')
  ) THEN
    RAISE EXCEPTION 'THIEU_QUYEN: service_role chưa đủ quyền trên public.admin_otp_codes';
  END IF;
END;
$$;

ALTER TABLE public.admin_otp_codes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.admin_otp_codes FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.admin_otp_codes IS
  'Mã bước hai của admin. Chỉ server (service_role) đọc ghi. otp_code = v1:<số lượt còn>:<hmac>, xem src/lib/auth/admin-2fa.ts.';

COMMIT;
