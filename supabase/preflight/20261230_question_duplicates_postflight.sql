-- 20261230_question_duplicates_postflight.sql
--
-- Chạy SAU supabase/migrations/20261230_question_duplicates.sql. Chỉ đọc. `chan_*` phải = 0.

SELECT 'chan_ham_khac_ban_moi' AS check_name, COUNT(*)::text AS gia_tri, 'phải = 0' AS ky_vong
  FROM (VALUES
    ('public.lesson_practice_pool_internal(text)', '18e00edaf010811488f64376baf94099'),
    ('public.get_sgk_tree()', '8f30aedcd328081e86d9214dfe82903f'),
    ('public.question_audit_select_scope(text, text, text, text, text, integer, integer, boolean)', 'ccab292378a8b5edfee7b0f4653136ea'),
    ('public.record_question_duplicate_scan(text, text, integer, integer, jsonb)', '5f94c9fb80bb8ca98a3d9dc5fa092659'),
    ('public.get_question_duplicate_queue()', 'dc592b0ea44ce1d9ae378fcb85a87efa'),
    ('public.merge_duplicate_questions(text[], text[])', '248edd264e14b511592c29b9b8445f66'),
    ('public.dismiss_question_duplicate_pairs(text[], text[], boolean)', '89b2480c90e010028cb767541e618ad7')
  ) AS t(sig, want)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
  WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want
UNION ALL
-- Bốn hàm mới và kho tự luyện: chỉ máy chủ gọi được. Hai hàm cũ giữ nguyên quyền cũ.
SELECT 'chan_quyen_ham', (
    (SELECT COUNT(*)
     FROM unnest(ARRAY[
       'public.record_question_duplicate_scan(text, text, integer, integer, jsonb)',
       'public.get_question_duplicate_queue()',
       'public.merge_duplicate_questions(text[], text[])',
       'public.dismiss_question_duplicate_pairs(text[], text[], boolean)'
     ]) AS sig
     WHERE has_function_privilege('anon', sig, 'EXECUTE')
        OR has_function_privilege('authenticated', sig, 'EXECUTE')
        OR NOT has_function_privilege('service_role', sig, 'EXECUTE'))
    + has_function_privilege('anon', 'public.lesson_practice_pool_internal(text)', 'EXECUTE')::int
    + has_function_privilege('authenticated', 'public.lesson_practice_pool_internal(text)', 'EXECUTE')::int
    + has_function_privilege('anon', 'public.get_sgk_tree()', 'EXECUTE')::int
    + (NOT has_function_privilege('authenticated', 'public.get_sgk_tree()', 'EXECUTE'))::int
    + has_function_privilege('authenticated', 'public.question_audit_select_scope(text, text, text, text, text, integer, integer, boolean)', 'EXECUTE')::int
    + (NOT has_function_privilege('service_role', 'public.question_audit_select_scope(text, text, text, text, text, integer, integer, boolean)', 'EXECUTE'))::int
  )::text, 'phải = 0'
UNION ALL
SELECT 'chan_bang_chua_khoa', COUNT(*)::text, 'phải = 0'
  FROM unnest(ARRAY['public.question_duplicate_runs', 'public.question_duplicate_pairs']) AS t(ten)
  WHERE NOT (SELECT relrowsecurity FROM pg_class WHERE oid = t.ten::regclass)
     OR has_table_privilege('anon', t.ten, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
     OR has_table_privilege('authenticated', t.ten, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
     OR has_table_privilege('service_role', t.ten, 'INSERT, UPDATE, DELETE, TRUNCATE')
UNION ALL
SELECT 'chan_view_mat_security_invoker', COUNT(*)::text, 'phải = 0'
  FROM pg_class
  WHERE oid = 'public.v_block_question_coverage'::regclass
    AND NOT COALESCE(reloptions @> ARRAY['security_invoker=true'], false)
UNION ALL
SELECT 'chan_co_cau_bi_gop_san', COUNT(*)::text, 'phải = 0' FROM public.questions WHERE merged_into IS NOT NULL
UNION ALL
SELECT 'ghi_lai_so_cau', COUNT(*)::text, 'bằng số ở preflight' FROM public.questions;
