-- 20261210_exam_public_private_preflight.sql
--
-- Chạy TRƯỚC supabase/migrations/20261210_exam_public_private.sql. Chỉ đọc.
-- Bảng kết luận là câu lệnh CUỐI file.
--
-- CÁCH ĐỌC: `chan_*` phải bằng 0, khác 0 là dừng. `canh_bao_*` không chặn
-- nhưng phải đọc: đó là người mất quyền ngay lúc chạy. `thong_tin_*` để biết.
--
-- ẢNH CHỤP 1 LÀ PHẦN QUAN TRỌNG NHẤT: migration chép lại sáu hàm từ repo.
-- Hàm nào "KHÁC REPO" nghĩa là trên database có bản sửa tay; migration sẽ tự
-- dừng, nhưng nên biết trước bản sửa đó là gì.

-- ---------------------------------------------------------------------------
-- Ảnh chụp 1: sáu hàm trên database có đúng bản repo không
-- ---------------------------------------------------------------------------
SELECT
  'van_tay_ham' AS muc,
  t.chu_ky,
  CASE
    WHEN p.oid IS NULL THEN 'THIẾU HÀM'
    WHEN md5(translate(p.prosrc, E' \t\r\n', '')) = t.md5_cu THEN 'đúng bản repo'
    WHEN md5(translate(p.prosrc, E' \t\r\n', '')) = t.md5_moi THEN 'đã là bản 20261210'
    ELSE 'KHÁC REPO: dừng, đối chiếu trước'
  END AS trang_thai
FROM (VALUES
  ('public.can_read_exam_metadata(text)', '4a5775ebb0d168a21a888bd76c34aa25', '43dd98908bc6b5c27ee1967f43de8ab3'),
  ('public.get_exam_preparation(text)', '1c6c6e64aa8c159be360cf84e15420ec', '7d09e99b561248d3f9823bd15985f0eb'),
  ('public.start_exam_attempt(text)', 'd09c6eb81042b037f69587f6b16becd1', '2631f0cbf99c8a2920f12f370eb9e48d'),
  ('public.get_exam_attempt_questions(text)', '66719cdf441c182d3ddd7eb849e03374', 'a46ed66a2d4ffceb18a5bc5d000039ac'),
  ('public.can_write_practice_draft(text, text)', '7813ea076cb282d456903bb1819b2ac4', 'e49688b5871490de82d531764c7aa212'),
  ('public.protect_student_exam_attempt_writes()', '7b2f27343390bf408b768596e9e178c3', '1637f3597a86b26c4123653a828fe3ed')
) AS t(chu_ky, md5_cu, md5_moi)
LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.chu_ky)
ORDER BY t.chu_ky;

-- ---------------------------------------------------------------------------
-- Ảnh chụp 2: đề đã xuất bản. Sau migration TẤT CẢ thành Riêng.
-- ---------------------------------------------------------------------------
--
-- `goi_y_de_truong` chỉ đoán theo tên đề ("THPT", "Sở", "trường", "chuyên"...).
-- Sau khi push code, thầy tích chọn các đề mang tên trường ở /admin/exams rồi
-- bấm "Mở công khai". Từ lúc chạy migration tới lúc đó, trang chủ không hiện đề
-- nào và học sinh gói basic không làm được đề nào: làm liền hai bước.
SELECT
  'de_da_xuat_ban' AS muc,
  id,
  title,
  exam_mode,
  grade,
  class_id IS NOT NULL AS gan_lop,
  created_at::date AS ngay_tao,
  (title ~* '(thpt|trường|truong|sở gd|so gd|chuyên|chuyen|liên trường|cụm trường)') AS goi_y_de_truong
FROM public.exams
WHERE COALESCE(is_published, false)
  AND exam_mode IN ('simulation', 'practice')
ORDER BY goi_y_de_truong DESC, created_at DESC;

-- ---------------------------------------------------------------------------
-- Ảnh chụp 3: ai mất quyền ngay khi chạy
-- ---------------------------------------------------------------------------
--
-- access_tier trống được tính như basic (giống student_has_feature).
SELECT
  'hoc_sinh_theo_goi' AS muc,
  COALESCE(access_tier, '(trống, tính như basic)') AS goi,
  COUNT(*)::bigint AS so_hoc_sinh
FROM public.profiles
WHERE role = 'student'
GROUP BY access_tier
ORDER BY access_tier NULLS LAST;

-- Bài đang làm dở của học sinh không thuộc gói full: sau migration đề thành
-- Riêng nên bài này KHÔNG tải tiếp và KHÔNG nộp được. Có dòng nào thì đợi các
-- em nộp xong rồi mới chạy, hoặc chấp nhận mất bài đó.
SELECT
  'bai_dang_lam_do_se_khong_nop_duoc' AS muc,
  attempt.id AS attempt_id,
  exam.title,
  exam.exam_mode,
  attempt.start_time,
  COALESCE(profile.access_tier, '(trống)') AS goi
FROM public.exam_attempts attempt
JOIN public.exams exam ON exam.id = attempt.exam_id
JOIN public.profiles profile ON profile.id = attempt.student_id
WHERE attempt.status = 'in_progress'
  AND profile.role = 'student'
  AND profile.access_tier IS DISTINCT FROM 'full'
ORDER BY attempt.start_time DESC;

-- Học sinh không thuộc gói full đã làm đề nào trong 30 ngày qua. Đề nào hiện ở
-- đây mà thầy muốn các em làm tiếp thì phải mở Công khai.
SELECT
  'goi_basic_lam_bai_30_ngay' AS muc,
  exam.exam_mode,
  exam.title,
  COUNT(*)::bigint AS so_luot,
  COUNT(DISTINCT attempt.student_id)::bigint AS so_hoc_sinh
FROM public.exam_attempts attempt
JOIN public.exams exam ON exam.id = attempt.exam_id
JOIN public.profiles profile ON profile.id = attempt.student_id
WHERE profile.role = 'student'
  AND profile.access_tier IS DISTINCT FROM 'full'
  AND attempt.start_time > now() - interval '30 days'
GROUP BY exam.exam_mode, exam.title
ORDER BY so_luot DESC;

-- ---------------------------------------------------------------------------
-- Ảnh chụp 4: công tắc gói basic hiện tại
-- ---------------------------------------------------------------------------
--
-- Sau migration, các công tắc này chỉ còn quyết định mục Ôn tập / Thi thử có
-- hiện trong menu của gói basic không. Không có dòng nào = đang dùng mặc định
-- (Ôn tập bật, Thi thử tắt, Bài tập bật).
SELECT
  'cong_tac_goi_basic' AS muc,
  setting.value AS gia_tri
FROM public.site_settings setting
WHERE setting.key = 'access.feature_flags';

-- ---------------------------------------------------------------------------
-- KẾT LUẬN — phải là câu lệnh cuối cùng
-- ---------------------------------------------------------------------------
SELECT 'chan_thieu_bang_exams' AS check_name, COUNT(*)::bigint AS gia_tri, 'phải = 0' AS ky_vong
FROM (SELECT 1 WHERE to_regclass('public.exams') IS NULL) t
UNION ALL
SELECT 'chan_thieu_bang_exam_questions', COUNT(*)::bigint, 'phải = 0'
FROM (SELECT 1 WHERE to_regclass('public.exam_questions') IS NULL) t
UNION ALL
SELECT 'chan_thieu_cot_access_tier', COUNT(*)::bigint, 'phải = 0'
FROM (
  SELECT 1 WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'access_tier'
  )
) t
UNION ALL
SELECT 'chan_thieu_policy_20261027', (2 - COUNT(*))::bigint, 'phải = 0; khác 0 là chạy 20261027 trước'
FROM pg_policies
WHERE schemaname = 'public'
  AND (tablename, policyname) IN (
    ('exams', 'anon_read_published_exam_catalog'),
    ('exam_questions', 'anon_count_published_exam_questions')
  )
UNION ALL
SELECT 'chan_ham_thieu_hoac_khac_repo', COUNT(*)::bigint, 'phải = 0'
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
   OR md5(translate(p.prosrc, E' \t\r\n', '')) NOT IN (t.md5_cu, t.md5_moi)
UNION ALL
SELECT 'chan_cot_is_public_sai_kieu', COUNT(*)::bigint, 'phải = 0'
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'exams'
  AND column_name = 'is_public'
  AND (data_type <> 'boolean' OR is_nullable <> 'NO')
UNION ALL
-- Trạng thái "chưa chạy". Kỳ vọng 1; bằng 0 là migration đã chạy rồi.
SELECT 'xac_nhan_chua_co_cot_is_public', COUNT(*)::bigint, 'kỳ vọng = 1'
FROM (
  SELECT 1 WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'exams'
      AND column_name = 'is_public'
  )
) t
UNION ALL
SELECT 'canh_bao_bai_dang_lam_do_khong_phai_goi_full', COUNT(*)::bigint, 'nên = 0, xem ảnh chụp 3'
FROM public.exam_attempts attempt
JOIN public.profiles profile ON profile.id = attempt.student_id
WHERE attempt.status = 'in_progress'
  AND profile.role = 'student'
  AND profile.access_tier IS DISTINCT FROM 'full'
UNION ALL
SELECT 'thong_tin_de_da_xuat_ban_se_thanh_rieng', COUNT(*)::bigint, 'để biết'
FROM public.exams
WHERE COALESCE(is_published, false)
  AND exam_mode IN ('simulation', 'practice')
UNION ALL
SELECT 'thong_tin_hoc_sinh_khong_phai_goi_full', COUNT(*)::bigint, 'để biết'
FROM public.profiles
WHERE role = 'student'
  AND access_tier IS DISTINCT FROM 'full';
