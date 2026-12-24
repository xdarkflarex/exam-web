-- 20261228_lesson_practice_postflight.sql
--
-- Chạy SAU supabase/migrations/20261228_lesson_practice.sql. Chỉ đọc. `chan_*` phải = 0.

SELECT 'chan_ham_khac_ban_moi' AS check_name, COUNT(*)::text AS gia_tri, 'phải = 0' AS ky_vong
  FROM (VALUES
    ('public.lesson_practice_pool_internal(text)', 'dabeec91395126c13e06e52631a560d1'),
    ('public.get_lesson_practice_summary(text)', 'd1ca410b35adac51c548ef179f87535f'),
    ('public.start_lesson_practice(text)', '0a943ba2304e4c9866b75c5eed7ac60d'),
    ('public.check_lesson_practice(text, jsonb)', '11d698eb8abcce213b044c639236c1cf')
  ) AS t(sig, want)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
  WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want
UNION ALL
SELECT 'chan_quyen_ham', (
    has_function_privilege('anon', 'public.get_lesson_practice_summary(text)', 'EXECUTE')::int
    + (NOT has_function_privilege('authenticated', 'public.get_lesson_practice_summary(text)', 'EXECUTE'))::int
    + has_function_privilege('anon', 'public.start_lesson_practice(text)', 'EXECUTE')::int
    + (NOT has_function_privilege('authenticated', 'public.start_lesson_practice(text)', 'EXECUTE'))::int
    + has_function_privilege('anon', 'public.check_lesson_practice(text, jsonb)', 'EXECUTE')::int
    + (NOT has_function_privilege('authenticated', 'public.check_lesson_practice(text, jsonb)', 'EXECUTE'))::int
    + has_function_privilege('anon', 'public.lesson_practice_pool_internal(text)', 'EXECUTE')::int
    + has_function_privilege('authenticated', 'public.lesson_practice_pool_internal(text)', 'EXECUTE')::int
  )::text, 'phải = 0'
UNION ALL
SELECT 'chan_bang_chua_khoa', (
    (NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.lesson_practice_results'::regclass))::int
    + has_table_privilege('anon', 'public.lesson_practice_results', 'SELECT, INSERT, UPDATE, DELETE')::int
    + has_table_privilege('authenticated', 'public.lesson_practice_results', 'SELECT, INSERT, UPDATE, DELETE')::int
  )::text, 'phải = 0';
