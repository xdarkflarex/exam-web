-- 20261225_attempt_mode_preflight.sql
--
-- Chạy TRƯỚC supabase/migrations/20261225_attempt_mode.sql. Chỉ đọc.
-- `chan_*` phải = 0, khác 0 là dừng. Ghi lại các dòng `ghi_lai_*` để so với postflight.

SELECT 'chan_ham_khac_ban_da_doc' AS check_name, COUNT(*)::text AS gia_tri, 'phải = 0' AS ky_vong
  FROM (VALUES
    ('public.start_exam_attempt(text)',                                     '2631f0cbf99c8a2920f12f370eb9e48d'),
    ('public.get_exam_preparation(text)',                                   '7d09e99b561248d3f9823bd15985f0eb'),
    ('public.claim_guest_link(text, text)',                                 'fd8e628c674de7ea2f5ead4bcb3f91f4'),
    ('public.exam_attempt_bundle_internal(text)',                           '2020b0df289380ad05c44b76743d78bf'),
    ('public.submit_exam_attempt_trusted_internal(text, jsonb)',            'bd718adf5a5a9f3c01de53f8c62bbd85'),
    ('public.submit_practice_attempt(text, jsonb)',                         '5fcb6fb28c94f30b39f478ab5fe9968c'),
    ('public.enforce_simulation_submission_deadline()',                     '1c5a7d2c4984ffe8189a4981c87fefdb'),
    ('public.protect_simulation_attempt_grades()',                          'c85bb2ea232730d95e8663214e13db8a'),
    ('public.protect_student_exam_attempt_writes()',                        '0b8d838c0ef113aa1689cf565438d25a'),
    ('public.protect_simulation_answer_grades()',                           '5925bf1c3e469552bc5abc26de77a82b'),
    ('public.protect_student_exam_answer_writes()',                         '7ee1a2e3766b4b1e02a640939d9f18e4'),
    ('public.can_write_practice_draft(text, text)',                         'e49688b5871490de82d531764c7aa212'),
    ('public.essay_upload_attempt_active(text)',                            '25166c5184567ee14e13827769ac3984'),
    ('public.essay_answer_uploads_guard()',                                 '81a5e15cefc8c31815f5451eb6836cde'),
    ('public.get_simulation_leaderboard(text, timestamp with time zone)',   '9c63342a2dcbb4a399fc84c4c410c582')
  ) AS t(sig, want)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
  WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want
UNION ALL
SELECT 'chan_da_chay_roi', COUNT(*)::text, 'phải = 0'
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'exam_attempts' AND column_name = 'attempt_mode'
UNION ALL
SELECT 'chan_luot_loai_de_la', COUNT(*)::text, 'phải = 0'
FROM public.exam_attempts ea JOIN public.exams e ON e.id = ea.exam_id
WHERE e.exam_mode NOT IN ('simulation', 'practice')
UNION ALL
SELECT 'chan_de_on_tap_co_tu_luan', COUNT(DISTINCT e.id)::text, 'phải = 0'
FROM public.exams e JOIN public.exam_questions eq ON eq.exam_id = e.id
WHERE e.exam_mode = 'practice' AND eq.question_type = 'essay'
UNION ALL
SELECT 'ghi_lai_luot_theo_loai_de', string_agg(x.exam_mode || '=' || x.n, ', ' ORDER BY x.exam_mode), 'khớp postflight'
FROM (SELECT e.exam_mode, COUNT(*) AS n FROM public.exam_attempts ea JOIN public.exams e ON e.id = ea.exam_id GROUP BY 1) x
UNION ALL
SELECT 'ghi_lai_dau_van_tay_luot',
  md5(string_agg(concat_ws('|', ea.id, ea.status, ea.score, ea.grading_status, ea.updated_at, ea.is_flagged), ',' ORDER BY ea.id COLLATE "C")),
  'khớp postflight nếu không ai làm bài giữa hai lần chạy'
FROM public.exam_attempts ea
UNION ALL
SELECT 'ghi_lai_luot_dang_mo_2h', COUNT(*)::text, 'nên = 0 khi chạy'
FROM public.exam_attempts WHERE status = 'in_progress' AND created_at > now() - interval '2 hours'
UNION ALL
SELECT 'ghi_lai_cau_tu_luan_thieu_loi_giai', COUNT(*)::text, 'nên = 0: Ôn tập cần lời giải để tự đối chiếu'
FROM public.exams e
JOIN public.exam_questions eq ON eq.exam_id = e.id
JOIN public.questions q ON q.id = eq.question_id
WHERE e.is_published AND e.exam_mode = 'simulation' AND eq.question_type = 'essay'
  AND NULLIF(btrim(COALESCE(q.solution, '')), '') IS NULL
  AND NULLIF(btrim(COALESCE(q.explanation, '')), '') IS NULL;
