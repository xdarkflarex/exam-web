-- 20261229_student_account_deletion_rollback.sql
--
-- Gỡ hàm `delete_student_account_data`.
--
-- ĐỌC TRƯỚC KHI CHẠY: gỡ hàm thì `POST /api/account/delete` trả lỗi cho mọi
-- người, tức là nút "Xoá tài khoản" trong app và trên web không còn làm được gì.
-- App đang trên Google Play / App Store mà mất tính năng này là vi phạm chính
-- sách của cả hai cửa hàng — chỉ gỡ khi đã gỡ nút ở cả hai phía, hoặc đang sửa
-- gấp một lỗi xoá sai dữ liệu.
--
-- Rollback KHÔNG khôi phục được tài khoản đã xoá. Không có thùng rác: dữ liệu đã
-- xoá là mất.

BEGIN;

DROP FUNCTION IF EXISTS public.delete_student_account_data(uuid);

COMMIT;
