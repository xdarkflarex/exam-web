-- 20261227_account_gate_and_class_access_postflight.sql
--
-- Chạy SAU supabase/migrations/20261227_account_gate_and_class_access.sql. Chỉ đọc.
-- `chan_*` phải = 0. So `so_*` với `ghi_lai_*` của preflight.
--
-- Rồi thử bằng anon key thật qua PostgREST: `my_access_is_full`, `create_guest_claim_code`,
-- `claim_guest_result` phải bị từ chối; `get_guest_link_result` của một bài khách tự vào
-- không được chứa lời giải hay `is_correct: true` trong `questions`.

SELECT 'chan_ham_khac_ban_moi' AS check_name, COUNT(*)::text AS gia_tri, 'phải = 0' AS ky_vong
  FROM (VALUES
    ('public.exam_attempt_bundle_internal(text)', 'e7add404ea174dac04fb162d58fa7cea'),
    ('public.essay_answer_uploads_guard()', '6df5c0e1268abda3eb8715349044f8a6'),
    ('public.student_can_open_exam(boolean)', 'c6de9635e37662e4928aca9742c55378'),
    ('public.student_has_feature(text)', 'b562d4c2634863b244b7ec397ae9903c'),
    ('public.viewer_has_account_internal()', '82d66a8f0bd69536f026be0ab3786e22'),
    ('public.student_is_full_internal(uuid)', '72a347eea0bd609f572c3d1611ddee62'),
    ('public.create_guest_claim_code(text)', 'd60f7676c734270bd22e9e16d91d32a2'),
    ('public.claim_guest_result(text, text)', '7c830605e977c5e9e7638dcb4aadf283'),
    ('public.my_access_is_full()', 'aca9cc0b2f706aa1ace92e554861ccf4')
  ) AS t(sig, want)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
  WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want
UNION ALL
SELECT 'chan_quyen_ham', (
    has_function_privilege('anon', 'public.create_guest_claim_code(text)', 'EXECUTE')::int
    + (NOT has_function_privilege('authenticated', 'public.create_guest_claim_code(text)', 'EXECUTE'))::int
    + has_function_privilege('anon', 'public.claim_guest_result(text, text)', 'EXECUTE')::int
    + (NOT has_function_privilege('authenticated', 'public.claim_guest_result(text, text)', 'EXECUTE'))::int
    + has_function_privilege('anon', 'public.my_access_is_full()', 'EXECUTE')::int
    + (NOT has_function_privilege('authenticated', 'public.my_access_is_full()', 'EXECUTE'))::int
    + has_function_privilege('anon', 'public.viewer_has_account_internal()', 'EXECUTE')::int
    + has_function_privilege('authenticated', 'public.viewer_has_account_internal()', 'EXECUTE')::int
    + has_function_privilege('anon', 'public.student_is_full_internal(uuid)', 'EXECUTE')::int
    + has_function_privilege('authenticated', 'public.student_is_full_internal(uuid)', 'EXECUTE')::int
    + has_function_privilege('anon', 'public.exam_attempt_bundle_internal(text)', 'EXECUTE')::int
    + has_function_privilege('authenticated', 'public.exam_attempt_bundle_internal(text)', 'EXECUTE')::int
  )::text, 'phải = 0'
UNION ALL
SELECT 'chan_thieu_cot', (3 - COUNT(*))::text, 'phải = 0'
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'guest_exam_links'
  AND column_name IN ('claim_code', 'claim_requested_at', 'account_claimed_at')
UNION ALL
SELECT 'chan_client_sua_duoc_link', (
    has_table_privilege('anon', 'public.guest_exam_links', 'INSERT, UPDATE, DELETE')::int
    + has_table_privilege('authenticated', 'public.guest_exam_links', 'INSERT, UPDATE, DELETE')::int
  )::text, 'phải = 0'
UNION ALL
SELECT 'so_dau_van_tay_luot',
  md5(string_agg(concat_ws('|', ea.id, ea.student_id, ea.status, ea.score, ea.grading_status), ',' ORDER BY ea.id COLLATE "C")),
  'khớp preflight nếu không ai làm bài giữa hai lần chạy'
FROM public.exam_attempts ea;
