-- 20261226_lock_archive_tables.sql
--
-- KHOÁ 5 BẢNG LƯU TRỮ CŨ.
--
-- Năm bảng dưới đây do các đợt chuyển dữ liệu 2026-06 để lại. Chúng chưa bật RLS và còn
-- quyền mặc định của Supabase, nên người có khoá công khai của web (tức là bất kỳ ai) đọc,
-- thêm, sửa, xoá được. Đọc trên database thật ngày 2026-12-23: 4 bảng trống, bảng
-- homework_legacy_migration_audit có 2 dòng (mã bài và số đếm); không view, không hàm và
-- không dòng code nào dùng chúng.
--
-- Bản này KHÔNG xoá bảng, không xoá dòng nào: chỉ bật RLS và thu quyền của anon,
-- authenticated. service_role giữ nguyên.
--
-- Độc lập với 20261225: nạp trước hay sau đều được. Chạy lại không sao.

BEGIN;
SET LOCAL lock_timeout = '5s';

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
      RAISE NOTICE 'Bỏ qua %: không có bảng này', v_table;
      CONTINUE;
    END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', v_table);
  END LOOP;
END
$$;

COMMIT;
