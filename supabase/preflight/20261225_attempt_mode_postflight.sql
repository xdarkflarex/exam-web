-- 20261225_attempt_mode_postflight.sql
--
-- Chạy SAU supabase/migrations/20261225_attempt_mode.sql. Chỉ đọc.
-- `chan_*` phải = 0. So các dòng `so_*` với `ghi_lai_*` của preflight.

SELECT 'chan_ham_khac_ban_moi' AS check_name, COUNT(*)::text AS gia_tri, 'phải = 0' AS ky_vong
  FROM (VALUES
    ('public.start_exam_attempt(text, text)',                               '7106fe1efc27be5059b2b9bfa2c20761'),
    ('public.get_exam_preparation(text)',                                   '9cec436f5f912c20bfcc4bbd07870460'),
    ('public.claim_guest_link(text, text)',                                 '81e887f9f3cd2aeff488535b6e2308e1'),
    ('public.exam_attempt_bundle_internal(text)',                           '731814d68d859b91c04f4b58666691be'),
    ('public.submit_exam_attempt_trusted_internal(text, jsonb)',            '1d5a5d859ea2fc2411935b3c921abc61'),
    ('public.submit_practice_attempt(text, jsonb)',                         '28c258a43ae696f046d60092a2f7fa8b'),
    ('public.enforce_simulation_submission_deadline()',                     '885117650f1eb3b313a282cc5bd84699'),
    ('public.protect_simulation_attempt_grades()',                          'ca9e527b6b83f7708517d5cf97696f11'),
    ('public.protect_student_exam_attempt_writes()',                        '642c5b1f3c703ac8b7f41a4cc7c4181f'),
    ('public.protect_simulation_answer_grades()',                           '61ea6d84331b2b16da0f41e12bc9e421'),
    ('public.protect_student_exam_answer_writes()',                         'b8774bd1f75bf42cb1067c5fbf01e496'),
    ('public.can_write_practice_draft(text, text)',                         '17da09e4eae7ffdf15cb561d18163b9e'),
    ('public.essay_upload_attempt_active(text)',                            'b3551ce4585a6993e7aaedf59864e63c'),
    ('public.essay_answer_uploads_guard()',                                 '4a3562974405ad55c9960d058fc7df7d'),
    ('public.get_simulation_leaderboard(text, timestamp with time zone)',   '58ffff4532317f38a8cc06ca4904aa37'),
    ('public.available_attempt_modes(text)',                                'f2ed6acb6d9e5ed9080117d982c4e25c')
  ) AS t(sig, want)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
  WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want
UNION ALL
SELECT 'chan_con_ham_mot_tham_so', (to_regprocedure('public.start_exam_attempt(text)') IS NOT NULL)::int::text, 'phải = 0'
UNION ALL
-- Lượt cũ phải mang đúng loại đề của nó. Lượt Ôn tập trên đề thi thử chỉ có từ code mới.
SELECT 'chan_luot_sai_che_do', COUNT(*)::text, 'phải = 0'
FROM public.exam_attempts ea JOIN public.exams e ON e.id = ea.exam_id
WHERE e.exam_mode = 'practice' AND ea.attempt_mode <> 'practice'
UNION ALL
SELECT 'chan_cot_con_default_hoac_null', COUNT(*)::text, 'phải = 0'
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'exam_attempts' AND column_name = 'attempt_mode'
  AND (column_default IS NOT NULL OR is_nullable = 'YES')
UNION ALL
SELECT 'chan_trigger_dang_tat', COUNT(*)::text, 'phải = 0'
FROM pg_trigger WHERE tgrelid = 'public.exam_attempts'::regclass AND NOT tgisinternal AND tgenabled = 'D'
UNION ALL
SELECT 'chan_quyen_ham', (
    has_function_privilege('anon', 'public.start_exam_attempt(text, text)', 'EXECUTE')::int
    + (NOT has_function_privilege('authenticated', 'public.start_exam_attempt(text, text)', 'EXECUTE'))::int
    + has_function_privilege('anon', 'public.available_attempt_modes(text)', 'EXECUTE')::int
    + has_function_privilege('authenticated', 'public.available_attempt_modes(text)', 'EXECUTE')::int
    + has_function_privilege('authenticated', 'public.exam_attempt_bundle_internal(text)', 'EXECUTE')::int
    + has_function_privilege('authenticated', 'public.submit_exam_attempt_trusted_internal(text, jsonb)', 'EXECUTE')::int
  )::text, 'phải = 0'
UNION ALL
SELECT 'chan_hoc_sinh_sua_duoc_che_do',
  has_column_privilege('authenticated', 'public.exam_attempts', 'attempt_mode', 'UPDATE')::int::text, 'phải = 0'
UNION ALL
SELECT 'so_luot_theo_che_do', string_agg(x.attempt_mode || '=' || x.n, ', ' ORDER BY x.attempt_mode), 'khớp preflight'
FROM (SELECT attempt_mode, COUNT(*) AS n FROM public.exam_attempts GROUP BY 1) x
UNION ALL
SELECT 'so_dau_van_tay_luot',
  md5(string_agg(concat_ws('|', ea.id, ea.status, ea.score, ea.grading_status, ea.updated_at, ea.is_flagged), ',' ORDER BY ea.id COLLATE "C")),
  'khớp preflight nếu không ai làm bài giữa hai lần chạy'
FROM public.exam_attempts ea
UNION ALL
SELECT 'so_de_chon_duoc_hai_che_do', COUNT(*)::text, '31 lúc soạn: 30 đề Công khai và 1 đề Riêng'
FROM public.exams e
WHERE e.is_published AND e.exam_mode = 'simulation'
  AND COALESCE(e.show_results_immediately, false) AND COALESCE(e.allow_review, false)
  AND e.start_time IS NULL AND e.end_time IS NULL;
