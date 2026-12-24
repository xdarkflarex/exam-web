-- 20261228_lesson_practice_preflight.sql
--
-- Chạy SAU 20261227 và TRƯỚC supabase/migrations/20261228_lesson_practice.sql. Chỉ đọc.
-- `chan_*` phải = 0.

SELECT 'chan_chua_nap_20261227' AS check_name,
  (to_regprocedure('public.student_is_full_internal(uuid)') IS NULL)::int::text AS gia_tri, 'phải = 0' AS ky_vong
UNION ALL
SELECT 'chan_da_nap_roi', (to_regclass('public.lesson_practice_results') IS NOT NULL)::int::text, 'phải = 0'
UNION ALL
SELECT 'ghi_lai_bai_xuat_ban', COUNT(*)::text, 'số bài có thể có phần tự luyện' FROM public.theories WHERE is_published;
