-- 20261210_exam_public_private_postflight.sql
--
-- Chạy SAU supabase/migrations/20261210_exam_public_private.sql. Chỉ đọc.
-- Bảng kết luận là câu lệnh CUỐI file. Mọi `chan_*` phải = 0.
--
-- Postflight đọc catalog, KHÔNG chứng minh được RLS chạy đúng. Sau file này
-- còn phép thử bằng anon key và bằng tài khoản học sinh thật: xem
-- docs/RUNBOOK.md, mục "Đề Công khai / Riêng (20261210)".

-- ---------------------------------------------------------------------------
-- Ảnh chụp: đề đã xuất bản theo chế độ
-- ---------------------------------------------------------------------------
--
-- Ngay sau migration mọi đề là Riêng. Số Công khai tăng khi thầy mở ở
-- /admin/exams.
SELECT
  'de_da_xuat_ban_theo_che_do' AS muc,
  CASE WHEN is_public THEN 'Công khai' ELSE 'Riêng' END AS che_do,
  exam_mode,
  COUNT(*)::bigint AS so_de
FROM public.exams
WHERE COALESCE(is_published, false)
GROUP BY is_public, exam_mode
ORDER BY che_do, exam_mode;

-- ---------------------------------------------------------------------------
-- KẾT LUẬN — phải là câu lệnh cuối cùng
-- ---------------------------------------------------------------------------
SELECT 'chan_cot_is_public_sai' AS check_name, COUNT(*)::bigint AS gia_tri, 'phải = 0' AS ky_vong
FROM (
  SELECT 1 WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'exams'
      AND column_name = 'is_public' AND data_type = 'boolean'
      AND is_nullable = 'NO' AND column_default = 'false'
  )
) t
UNION ALL
SELECT 'chan_ham_chua_phai_ban_20261210', COUNT(*)::bigint, 'phải = 0'
FROM (VALUES
  ('public.can_read_exam_metadata(text)', '4a5775ebb0d168a21a888bd76c34aa25', '43dd98908bc6b5c27ee1967f43de8ab3'),
  ('public.get_exam_preparation(text)', '1c6c6e64aa8c159be360cf84e15420ec', '7d09e99b561248d3f9823bd15985f0eb'),
  ('public.start_exam_attempt(text)', 'd09c6eb81042b037f69587f6b16becd1', '2631f0cbf99c8a2920f12f370eb9e48d'),
  ('public.get_exam_attempt_questions(text)', '66719cdf441c182d3ddd7eb849e03374', 'a46ed66a2d4ffceb18a5bc5d000039ac'),
  ('public.can_write_practice_draft(text, text)', '7813ea076cb282d456903bb1819b2ac4', 'e49688b5871490de82d531764c7aa212'),
  ('public.protect_student_exam_attempt_writes()', '7b2f27343390bf408b768596e9e178c3', '1637f3597a86b26c4123653a828fe3ed')
) AS t(chu_ky, md5_cu, md5_moi)
LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.chu_ky)
WHERE p.oid IS NULL
   OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.md5_moi
UNION ALL
SELECT 'chan_ham_moi_thieu_security_definer', (2 - COUNT(*))::bigint, 'phải = 0'
FROM pg_proc p
WHERE p.oid IN (
    to_regprocedure('public.student_can_open_exam(boolean)'),
    to_regprocedure('public.exam_in_public_catalog(text)')
  )
  AND p.prosecdef
  AND COALESCE(p.proconfig, '{}') @> ARRAY['search_path=public, pg_temp']
UNION ALL
SELECT 'chan_anon_goi_duoc_student_can_open_exam', COUNT(*)::bigint, 'phải = 0'
FROM (
  SELECT 1
  WHERE to_regprocedure('public.student_can_open_exam(boolean)') IS NOT NULL
    AND has_function_privilege('anon', 'public.student_can_open_exam(boolean)', 'EXECUTE')
) t
UNION ALL
SELECT 'chan_hoc_sinh_khong_goi_duoc_student_can_open_exam', COUNT(*)::bigint, 'phải = 0'
FROM (
  SELECT 1
  WHERE to_regprocedure('public.student_can_open_exam(boolean)') IS NULL
     OR NOT has_function_privilege('authenticated', 'public.student_can_open_exam(boolean)', 'EXECUTE')
) t
UNION ALL
SELECT 'chan_khach_khong_goi_duoc_exam_in_public_catalog', COUNT(*)::bigint, 'phải = 0'
FROM (
  SELECT 1
  WHERE to_regprocedure('public.exam_in_public_catalog(text)') IS NULL
     OR NOT has_function_privilege('anon', 'public.exam_in_public_catalog(text)', 'EXECUTE')
) t
UNION ALL
-- Mất vế is_published là lộ đề nháp cho cả Internet; mất vế is_public là lộ
-- đề Riêng.
SELECT 'chan_policy_danh_muc_thieu_rang_buoc', (1 - COUNT(*))::bigint, 'phải = 0'
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'exams'
  AND policyname = 'anon_read_published_exam_catalog'
  AND cmd = 'SELECT' AND roles = '{anon}'::name[]
  AND qual LIKE '%is_published%' AND qual LIKE '%is_public%'
UNION ALL
SELECT 'chan_policy_dem_cau_khong_dung_ham_danh_muc', (1 - COUNT(*))::bigint, 'phải = 0'
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'exam_questions'
  AND policyname = 'anon_count_published_exam_questions'
  AND cmd = 'SELECT' AND roles = '{anon}'::name[]
  AND qual LIKE '%exam_in_public_catalog%'
UNION ALL
SELECT 'chan_policy_to_public', COUNT(*)::bigint, 'phải = 0'
FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('exams', 'exam_questions')
  AND roles = '{public}'::name[]
UNION ALL
SELECT 'chan_hoc_sinh_va_admin_khong_update_duoc_is_public', COUNT(*)::bigint, 'phải = 0'
FROM (
  SELECT 1 WHERE NOT has_column_privilege('authenticated', 'public.exams', 'is_public', 'UPDATE')
) t
UNION ALL
SELECT 'chan_anon_update_duoc_is_public', COUNT(*)::bigint, 'phải = 0'
FROM (
  SELECT 1 WHERE has_column_privilege('anon', 'public.exams', 'is_public', 'UPDATE')
) t
UNION ALL
-- Chốt ngược của 20261027: migration này không đụng quyền đọc của anon, kiểm
-- lại cho chắc.
SELECT 'chan_anon_doc_duoc_cot_khong_nen_doc', COUNT(*)::bigint, 'phải = 0'
FROM information_schema.columns c
WHERE c.table_schema = 'public' AND c.table_name = 'exams'
  AND c.column_name IN (
    'created_by', 'class_id', 'max_attempts', 'passing_score', 'total_score',
    'start_time', 'end_time', 'scoring_profile'
  )
  AND has_column_privilege('anon', 'public.exams', c.column_name, 'SELECT')
UNION ALL
SELECT 'thong_tin_de_cong_khai_da_xuat_ban', COUNT(*)::bigint, 'ngay sau migration = 0'
FROM public.exams
WHERE COALESCE(is_published, false) AND is_public;
