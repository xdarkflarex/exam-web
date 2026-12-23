-- ROLLBACK cho 20261223_admin_otp_lockdown.sql.
--
-- Đưa bảng về đúng trạng thái trước migration, tức là MỞ LẠI cho mọi người đọc và
-- sửa. Chỉ chạy khi buộc phải quay về bản code cũ, và phải tắt công tắc OTP ở
-- /admin/settings, vì với bảng mở thì bước hai không bảo vệ được gì.
--
-- Gửi hay kiểm mã đang lỗi thì ĐỪNG chạy file này: code mới dùng service role,
-- không cần quyền của `authenticated`. Xem log server trước.

BEGIN;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_otp_codes TO anon, authenticated;
ALTER TABLE public.admin_otp_codes DISABLE ROW LEVEL SECURITY;

COMMIT;
