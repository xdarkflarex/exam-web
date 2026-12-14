-- 20261213_guest_exam_links_preflight.sql
--
-- Chạy TRƯỚC supabase/migrations/20261213_guest_exam_links.sql. Chỉ đọc.
-- Bảng kết luận là câu lệnh CUỐI file.
--
-- CÁCH ĐỌC: `chan_*` phải bằng 0, khác 0 là dừng. `thong_tin_*` để biết.
--
-- Bài học 2026-12-13: ràng buộc `exam_questions_part_number_check` có trên
-- database nhưng không nằm trong migration nào. Ảnh chụp 2 và 3 liệt kê ràng
-- buộc và trigger THẬT trên ba bảng khách sẽ chạm, để đối chiếu trước khi chạy.

-- ---------------------------------------------------------------------------
-- Ảnh chụp 1: bốn hàm trên database có đúng bản repo không
-- ---------------------------------------------------------------------------
SELECT
  'van_tay_ham' AS muc,
  t.chu_ky,
  CASE
    WHEN p.oid IS NULL THEN 'THIẾU HÀM'
    WHEN md5(translate(p.prosrc, E' \t\r\n', '')) = t.md5_cu THEN 'đúng bản repo'
    WHEN md5(translate(p.prosrc, E' \t\r\n', '')) = t.md5_moi THEN 'đã là bản 20261213'
    ELSE 'KHÁC REPO: dừng, đối chiếu trước'
  END AS trang_thai
FROM (VALUES
  ('public.protect_profile_security_fields()', '41b72d6e66573c03f6209bfb5330120b', '004a2448b74d34cd26e7e9910abeedf4'),
  ('public.get_simulation_leaderboard(text, timestamp with time zone)', 'e0bd7529bd63019268723881640c2d8c', '9c63342a2dcbb4a399fc84c4c410c582'),
  ('public.get_exam_attempt_questions(text)', 'a46ed66a2d4ffceb18a5bc5d000039ac', '7df3e40024bb43f3a61d083589ad0f3c'),
  ('public.protect_student_exam_attempt_writes()', '1637f3597a86b26c4123653a828fe3ed', '0b8d838c0ef113aa1689cf565438d25a')
) AS t(chu_ky, md5_cu, md5_moi)
LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.chu_ky)
ORDER BY t.chu_ky;

-- ---------------------------------------------------------------------------
-- Ảnh chụp 2: ràng buộc thật trên profiles, exam_attempts
-- ---------------------------------------------------------------------------
-- Khách được tạo với: role 'student', access_tier 'basic', email NULL,
-- class_id NULL, full_name 2–80 ký tự. Ràng buộc nào chặn tổ hợp đó là phải
-- dừng (ví dụ email NOT NULL, CHECK độ dài tên khác).
SELECT
  'rang_buoc' AS muc,
  c.conrelid::regclass AS bang,
  c.conname,
  c.contype,
  pg_get_constraintdef(c.oid) AS dinh_nghia
FROM pg_constraint c
WHERE c.conrelid IN ('public.profiles'::regclass, 'public.exam_attempts'::regclass)
  AND c.contype IN ('c', 'u', 'x')
ORDER BY bang, c.conname;

-- ---------------------------------------------------------------------------
-- Ảnh chụp 3: trigger thật trên profiles, exam_attempts, student_answers
-- ---------------------------------------------------------------------------
-- Repo có: trg_protect_profile_security_fields, trg_protect_student_exam_attempt_writes,
-- trg_enforce_simulation_submission_deadline, trg_protect_student_exam_answer_writes.
-- Trigger lạ (nhất là trên auth.users tự tạo hồ sơ) phải đọc trước khi chạy.
SELECT
  'trigger' AS muc,
  t.tgrelid::regclass AS bang,
  t.tgname,
  p.proname AS ham
FROM pg_trigger t
JOIN pg_proc p ON p.oid = t.tgfoid
WHERE NOT t.tgisinternal
  AND t.tgrelid IN (
    'public.profiles'::regclass,
    'public.exam_attempts'::regclass,
    'public.student_answers'::regclass,
    'auth.users'::regclass
  )
ORDER BY bang, t.tgname;

-- ---------------------------------------------------------------------------
-- KẾT LUẬN — phải là câu lệnh cuối cùng
-- ---------------------------------------------------------------------------
SELECT 'chan_ham_khac_repo' AS check_name, COUNT(*)::bigint AS gia_tri, 'phải = 0' AS ky_vong
FROM (VALUES
  ('public.protect_profile_security_fields()', '41b72d6e66573c03f6209bfb5330120b', '004a2448b74d34cd26e7e9910abeedf4'),
  ('public.get_simulation_leaderboard(text, timestamp with time zone)', 'e0bd7529bd63019268723881640c2d8c', '9c63342a2dcbb4a399fc84c4c410c582'),
  ('public.get_exam_attempt_questions(text)', 'a46ed66a2d4ffceb18a5bc5d000039ac', '7df3e40024bb43f3a61d083589ad0f3c'),
  ('public.protect_student_exam_attempt_writes()', '1637f3597a86b26c4123653a828fe3ed', '0b8d838c0ef113aa1689cf565438d25a')
) AS t(chu_ky, md5_cu, md5_moi)
LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.chu_ky)
WHERE p.oid IS NULL
   OR md5(translate(p.prosrc, E' \t\r\n', '')) NOT IN (t.md5_cu, t.md5_moi)
UNION ALL
SELECT 'chan_email_not_null', COUNT(*)::bigint, 'phải = 0'
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'profiles'
  AND column_name = 'email' AND is_nullable = 'NO'
UNION ALL
SELECT 'chan_thieu_student_can_open_exam', COUNT(*)::bigint, 'phải = 0'
FROM (SELECT 1 WHERE to_regprocedure('public.student_can_open_exam(boolean)') IS NULL) t
UNION ALL
SELECT 'chan_cot_is_guest_sai_kieu', COUNT(*)::bigint, 'phải = 0'
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'profiles'
  AND column_name = 'is_guest'
  AND (data_type <> 'boolean' OR is_nullable <> 'NO')
UNION ALL
SELECT 'thong_tin_user_an_danh_hien_co', COUNT(*)::bigint, 'trước khi bật Anonymous Sign-ins là 0'
FROM auth.users
WHERE is_anonymous;
