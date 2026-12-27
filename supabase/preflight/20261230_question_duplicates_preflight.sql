-- 20261230_question_duplicates_preflight.sql
--
-- Chạy TRƯỚC supabase/migrations/20261230_question_duplicates.sql. Chỉ đọc.
-- `chan_*` phải = 0, khác 0 là dừng.

SELECT 'chan_ham_khac_repo' AS check_name, COUNT(*)::text AS gia_tri, 'phải = 0' AS ky_vong
  FROM (VALUES
    ('public.lesson_practice_pool_internal(text)', 'dabeec91395126c13e06e52631a560d1'),
    ('public.get_sgk_tree()', '6f57bfbab3fe795ac5a2d145ae388b74'),
    ('public.question_audit_select_scope(text, text, text, text, text, integer, integer, boolean)', 'c08050a0fb2afbb5b4b4fda97fad1a78')
  ) AS t(sig, want)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
  WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want
UNION ALL
SELECT 'chan_da_nap_roi', (to_regclass('public.question_duplicate_pairs') IS NOT NULL)::int::text, 'phải = 0'
UNION ALL
SELECT 'chan_cot_da_co', COUNT(*)::text, 'phải = 0'
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'questions' AND column_name IN ('merged_into', 'merged_at')
UNION ALL
SELECT 'chan_thieu_view_dem', (to_regclass('public.v_block_question_coverage') IS NULL)::int::text, 'phải = 0'
UNION ALL
SELECT 'ghi_lai_so_cau', COUNT(*)::text, 'postflight phải ra đúng số này' FROM public.questions;
