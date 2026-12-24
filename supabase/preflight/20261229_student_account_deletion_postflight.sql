-- 20261229_student_account_deletion_postflight.sql
--
-- Chạy SAU migration. Chỉ đọc. Mọi dòng `must_be_zero` phải bằng 0.
--
-- File này chỉ đọc catalog nên KHÔNG chứng minh được lệnh xoá chạy đúng — nhất
-- là trường hợp một trigger BEFORE DELETE trả NULL làm lệnh xoá bị bỏ qua lặng
-- lẽ. Phép thử thật: `node --env-file=.env scripts/account-deletion-check.mjs
-- --base-url <url-web> --write`.

SELECT 'thieu_ham' AS check_name, COUNT(*)::bigint AS must_be_zero
FROM (SELECT 1 WHERE to_regprocedure('public.delete_student_account_data(uuid)') IS NULL) t
UNION ALL
SELECT 'ham_khong_phai_security_definer', COUNT(*)::bigint
FROM pg_proc p
WHERE p.oid = to_regprocedure('public.delete_student_account_data(uuid)') AND NOT p.prosecdef
UNION ALL
SELECT 'ham_thieu_search_path', COUNT(*)::bigint
FROM pg_proc p
WHERE p.oid = to_regprocedure('public.delete_student_account_data(uuid)')
  AND NOT EXISTS (
    SELECT 1 FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS cfg
    WHERE cfg LIKE 'search_path=%'
  )
UNION ALL
-- Học sinh gọi thẳng được thì còn lại một tài khoản đăng nhập được mà trống.
SELECT 'anon_goi_duoc', COUNT(*)::bigint
FROM (
  SELECT 1 WHERE to_regprocedure('public.delete_student_account_data(uuid)') IS NOT NULL
    AND has_function_privilege('anon', to_regprocedure('public.delete_student_account_data(uuid)'), 'EXECUTE')
) t
UNION ALL
SELECT 'authenticated_goi_duoc', COUNT(*)::bigint
FROM (
  SELECT 1 WHERE to_regprocedure('public.delete_student_account_data(uuid)') IS NOT NULL
    AND has_function_privilege('authenticated', to_regprocedure('public.delete_student_account_data(uuid)'), 'EXECUTE')
) t
UNION ALL
SELECT 'service_role_khong_goi_duoc', COUNT(*)::bigint
FROM (
  SELECT 1 WHERE to_regprocedure('public.delete_student_account_data(uuid)') IS NOT NULL
    AND NOT has_function_privilege('service_role', to_regprocedure('public.delete_student_account_data(uuid)'), 'EXECUTE')
) t
ORDER BY check_name;
