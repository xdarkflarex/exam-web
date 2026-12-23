-- 20261226_lock_archive_tables_preflight.sql
-- Chạy TRƯỚC supabase/migrations/20261226_lock_archive_tables.sql. Chỉ đọc.
-- `chan_*` phải = 0: có view hoặc hàm đang dựa vào bảng thì khoá lại sẽ làm hỏng nó.

WITH t AS (
  SELECT c.oid, c.relname::text AS ten, c.relrowsecurity
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace
    AND c.relname IN (
       'homework_legacy_migration_audit', 'knowledge_block_mastery_archive_20260621',
       'mastery_evidence_archive_20260621', 'theory_mastery_archive_20260621',
       'theory_mastery_by_level_archive_20260621')
)
SELECT 'chan_view_dang_dung' AS check_name, COUNT(DISTINCT r.ev_class)::text AS gia_tri, 'phải = 0' AS ky_vong
FROM t JOIN pg_depend d ON d.refobjid = t.oid JOIN pg_rewrite r ON r.oid = d.objid AND r.ev_class <> t.oid
UNION ALL
SELECT 'chan_ham_dang_dung', COUNT(DISTINCT p.oid)::text, 'phải = 0'
FROM t JOIN pg_proc p ON p.pronamespace = 'public'::regnamespace AND p.prosrc ILIKE '%' || t.ten || '%'
UNION ALL
SELECT 'ghi_lai_so_bang', COUNT(*)::text, '5' FROM t
UNION ALL
SELECT 'ghi_lai_dang_ho', COUNT(*)::text, '5 khi chưa nạp, 0 khi đã nạp'
FROM t WHERE NOT relrowsecurity OR has_table_privilege('anon', oid, 'SELECT')
ORDER BY 1;
