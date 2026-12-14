-- 20261213_guest_exam_links_postflight.sql
--
-- Chạy SAU supabase/migrations/20261213_guest_exam_links.sql. Chỉ đọc.
-- Bảng kết luận là câu lệnh CUỐI file. Mọi `chan_*` phải = 0.
--
-- Postflight đọc catalog, KHÔNG chứng minh được quyền chạy đúng. Sau file này
-- còn scripts/guest-link-permission-check.mjs (anon key + JWT thật): xem
-- docs/RUNBOOK.md, mục "Link làm bài cho khách (20261213)".

-- ---------------------------------------------------------------------------
-- Ảnh chụp: link và khách
-- ---------------------------------------------------------------------------
SELECT 'link_theo_loai' AS muc, kind, COUNT(*)::bigint AS so_link
FROM public.guest_exam_links
GROUP BY kind
ORDER BY kind;

SELECT 'ho_so_khach' AS muc, COUNT(*)::bigint AS so_ho_so
FROM public.profiles
WHERE is_guest;

-- ---------------------------------------------------------------------------
-- KẾT LUẬN — phải là câu lệnh cuối cùng
-- ---------------------------------------------------------------------------
SELECT 'chan_cot_is_guest_sai' AS check_name, COUNT(*)::bigint AS gia_tri, 'phải = 0' AS ky_vong
FROM (
  SELECT 1 WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'is_guest' AND data_type = 'boolean'
      AND is_nullable = 'NO' AND column_default = 'false'
  )
) t
UNION ALL
SELECT 'chan_ham_chua_phai_ban_20261213', COUNT(*)::bigint, 'phải = 0'
FROM (VALUES
  ('public.protect_profile_security_fields()', '41b72d6e66573c03f6209bfb5330120b', '004a2448b74d34cd26e7e9910abeedf4'),
  ('public.get_simulation_leaderboard(text, timestamp with time zone)', 'e0bd7529bd63019268723881640c2d8c', '9c63342a2dcbb4a399fc84c4c410c582'),
  ('public.get_exam_attempt_questions(text)', 'a46ed66a2d4ffceb18a5bc5d000039ac', '7df3e40024bb43f3a61d083589ad0f3c'),
  ('public.protect_student_exam_attempt_writes()', '1637f3597a86b26c4123653a828fe3ed', '0b8d838c0ef113aa1689cf565438d25a'),
  ('public.exam_attempt_bundle_internal(text)', '', '91c6c9f5cf4309a6cdb2a9359d070dd1')
) AS t(chu_ky, md5_cu, md5_moi)
LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.chu_ky)
WHERE p.oid IS NULL
   OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.md5_moi
UNION ALL
SELECT 'chan_bang_khach_chua_bat_rls', COUNT(*)::bigint, 'phải = 0'
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('guest_exam_links', 'guest_ai_usage')
  AND NOT c.relrowsecurity
UNION ALL
SELECT 'chan_quyen_ham_sai', COUNT(*)::bigint, 'phải = 0'
FROM (VALUES
  ('public.current_session_is_anonymous()', false, false, false),
  ('public.ensure_guest_profile_internal(text)', false, false, false),
  ('public.exam_attempt_bundle_internal(text)', false, false, false),
  ('public.guest_link_grants_attempt(text)', false, true, false),
  ('public.create_guest_exam_link(text, text, integer)', false, true, false),
  ('public.revoke_guest_exam_link(uuid)', false, true, false),
  ('public.get_guest_link_state(text)', true, true, false),
  ('public.claim_guest_link(text, text)', false, true, false),
  ('public.start_self_guest_attempt(text, text)', false, true, false),
  ('public.get_guest_link_result(text)', true, true, false),
  ('public.guest_ai_claim_slot(text, text, integer, integer, integer)', false, false, true),
  ('public.guest_uploads_due_for_purge(integer)', false, false, true)
) AS t(chu_ky, anon_ok, auth_ok, service_ok)
WHERE to_regprocedure(t.chu_ky) IS NULL
   OR has_function_privilege('anon', t.chu_ky, 'EXECUTE') <> t.anon_ok
   OR has_function_privilege('authenticated', t.chu_ky, 'EXECUTE') <> t.auth_ok
   OR has_function_privilege('service_role', t.chu_ky, 'EXECUTE') <> t.service_ok
UNION ALL
SELECT 'chan_quyen_bang_sai', COUNT(*)::bigint, 'phải = 0'
FROM (VALUES
  ('public.guest_exam_links', 'anon', 'SELECT', false),
  ('public.guest_exam_links', 'authenticated', 'SELECT', true),
  ('public.guest_exam_links', 'authenticated', 'INSERT', false),
  ('public.guest_exam_links', 'authenticated', 'UPDATE', false),
  ('public.guest_exam_links', 'authenticated', 'DELETE', false),
  ('public.guest_exam_links', 'service_role', 'SELECT', false),
  ('public.guest_ai_usage', 'anon', 'SELECT', false),
  ('public.guest_ai_usage', 'authenticated', 'SELECT', false),
  ('public.guest_ai_usage', 'authenticated', 'INSERT', false),
  ('public.guest_ai_usage', 'service_role', 'SELECT', false),
  ('public.guest_ai_usage', 'service_role', 'INSERT', false)
) AS t(bang, vai_tro, quyen, ky_vong)
WHERE has_table_privilege(t.vai_tro, t.bang, t.quyen) <> t.ky_vong
UNION ALL
SELECT 'chan_khach_khong_phai_hoc_sinh_basic', COUNT(*)::bigint, 'phải = 0'
FROM public.profiles
WHERE is_guest
  AND (role IS DISTINCT FROM 'student' OR access_tier IS DISTINCT FROM 'basic' OR class_id IS NOT NULL)
UNION ALL
SELECT 'chan_link_gan_nguoi_khong_phai_khach', COUNT(*)::bigint, 'phải = 0'
FROM public.guest_exam_links link
JOIN public.profiles profile ON profile.id = link.bound_user_id
WHERE NOT profile.is_guest
UNION ALL
SELECT 'chan_tai_khoan_that_bi_danh_dau_khach', COUNT(*)::bigint, 'phải = 0'
FROM public.profiles profile
JOIN auth.users auth_user ON auth_user.id = profile.id
WHERE profile.is_guest AND NOT COALESCE(auth_user.is_anonymous, false);
