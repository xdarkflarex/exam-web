-- PREFLIGHT cho 20261223_admin_otp_lockdown.sql. CHỈ ĐỌC, không in mã nào ra.
--
-- Trước khi áp, phải đúng cả ba:
--   1. Code gửi/kiểm mã bằng service role ĐÃ deploy lên production.
--   2. `service_role_du_quyen` = true.
--   3. `policy_dang_co` = 0. Khác 0 là có người vừa thêm policy: dừng lại đọc nó.

SELECT
  c.relrowsecurity                                                                   AS rls_dang_bat,
  has_table_privilege('anon', c.oid, 'SELECT')                                       AS anon_doc_duoc,
  has_table_privilege('anon', c.oid, 'UPDATE')                                       AS anon_sua_duoc,
  has_table_privilege('authenticated', c.oid, 'SELECT')                              AS hoc_sinh_doc_duoc,
  has_table_privilege('service_role', c.oid, 'SELECT')
    AND has_table_privilege('service_role', c.oid, 'INSERT')
    AND has_table_privilege('service_role', c.oid, 'UPDATE')
    AND has_table_privilege('service_role', c.oid, 'DELETE')                         AS service_role_du_quyen,
  (SELECT count(*) FROM pg_policies p
    WHERE p.schemaname = 'public' AND p.tablename = 'admin_otp_codes')               AS policy_dang_co,
  (SELECT count(*) FROM public.admin_otp_codes)                                      AS tong_so_dong,
  (SELECT count(*) FROM public.admin_otp_codes WHERE NOT is_used AND expires_at > now()) AS ma_con_song
FROM pg_class c
WHERE c.oid = 'public.admin_otp_codes'::regclass;
