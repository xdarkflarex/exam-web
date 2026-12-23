-- 20261226_lock_archive_tables_postflight.sql
-- Chạy SAU supabase/migrations/20261226_lock_archive_tables.sql. Chỉ đọc. `chan_*` phải = 0.

WITH t AS (
  SELECT c.oid, c.relname::text AS ten, c.relrowsecurity
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace
    AND c.relname IN (
       'homework_legacy_migration_audit', 'knowledge_block_mastery_archive_20260621',
       'mastery_evidence_archive_20260621', 'theory_mastery_archive_20260621',
       'theory_mastery_by_level_archive_20260621')
)
SELECT 'chan_chua_bat_rls' AS check_name, COUNT(*)::text AS gia_tri, 'phải = 0' AS ky_vong
FROM t WHERE NOT relrowsecurity
UNION ALL
SELECT 'chan_con_quyen', COUNT(*)::text, 'phải = 0'
FROM t
CROSS JOIN unnest(ARRAY['anon', 'authenticated']) AS vai(ten_vai)
CROSS JOIN unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) AS q(quyen)
WHERE has_table_privilege(vai.ten_vai, t.oid, q.quyen)
UNION ALL
SELECT 'chan_service_role_mat_quyen', COUNT(*)::text, 'phải = 0'
FROM t WHERE NOT has_table_privilege('service_role', t.oid, 'SELECT')
UNION ALL
SELECT 'ghi_lai_bang_public_chua_rls', COUNT(*)::text, '0 = không còn bảng public nào hở'
FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
ORDER BY 1;
