-- 20261226_lock_archive_tables_rollback.sql
--
-- Trả 5 bảng lưu trữ về như trước 20261226: tắt RLS, cấp lại quyền cũ cho anon và
-- authenticated. CHẠY BẢN NÀY LÀ MỞ LẠI LỖ HỔNG. Chỉ dùng khi có thứ gì thật sự cần các bảng
-- này, và khi đó cấp đúng quyền cần thiết tốt hơn là chạy cả file.

BEGIN;

DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
       'homework_legacy_migration_audit', 'knowledge_block_mastery_archive_20260621',
       'mastery_evidence_archive_20260621', 'theory_mastery_archive_20260621',
       'theory_mastery_by_level_archive_20260621'
  ]
  LOOP
    IF to_regclass('public.' || v_table) IS NULL THEN
      CONTINUE;
    END IF;
    EXECUTE format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY', v_table);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO anon, authenticated', v_table);
  END LOOP;
END
$$;

COMMIT;
