-- 20261222_homework_essay_postflight.sql
--
-- Chạy SAU supabase/migrations/20261222_homework_essay.sql. Chỉ đọc.
-- Bảng kết luận là câu lệnh CUỐI file. Mọi `chan_*` phải = 0.
--
-- Postflight đọc catalog, KHÔNG chứng minh được quyền chạy đúng: còn phép thử bằng
-- tài khoản học sinh thật ở docs/RUNBOOK.md, mục "Tự luận trong bài tập (20261222)".

SELECT 'chan_ham_chua_phai_ban_20261222' AS check_name, COUNT(*)::bigint AS gia_tri, 'phải = 0' AS ky_vong
FROM (VALUES
  ('public.get_homework_attempt_questions(text)',       '2788f349d906e05ea0499f6121e4e1fb'),
  ('public.submit_homework_attempt(text)',              'ed916939c32631d41c6dacefbad4c674'),
  ('public.can_attach_question_to_homework(text,text)', 'd0f1642bd028f0b75d8580788f6cbd6b')
) AS t(sig, want)
LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want
UNION ALL
SELECT 'chan_quyen_ham_sai', COUNT(*)::bigint, 'phải = 0'
FROM (VALUES
  ('public.homework_upload_is_owner(text)', true),
  ('public.get_my_homework_essay_progress()', true),
  ('public.save_homework_essay_answer(text,text,text)', true),
  ('public.create_homework_essay_upload(text,text,text,integer)', true),
  ('public.confirm_homework_essay_upload(uuid)', true),
  ('public.delete_homework_essay_upload(uuid)', true),
  ('public.grade_homework_essay(text,text,numeric,text)', true),
  ('public.homework_essay_gate_internal(text,text)', false),
  ('public.homework_essay_has_content_internal(text,text,text)', false),
  ('public.homework_attempt_totals_internal(text)', false),
  ('public.homework_essay_sync_internal(text,text,boolean,text)', false)
) AS t(sig, for_authenticated)
LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
WHERE p.oid IS NULL
   OR NOT p.prosecdef
   OR has_function_privilege('anon', p.oid, 'EXECUTE')
   OR has_function_privilege('authenticated', p.oid, 'EXECUTE') <> t.for_authenticated
UNION ALL
SELECT 'chan_bang_anh_chua_bat_rls', (1 - COUNT(*))::bigint, 'phải = 0'
FROM pg_class
WHERE oid = to_regclass('public.homework_answer_uploads') AND relrowsecurity
UNION ALL
SELECT 'chan_quyen_bang_anh_sai', COUNT(*)::bigint, 'phải = 0'
FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS r(role)
CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) AS pr(priv)
WHERE has_table_privilege(r.role, 'public.homework_answer_uploads', pr.priv)
      <> (pr.priv = 'SELECT' AND r.role <> 'anon')
UNION ALL
SELECT 'chan_policy_thieu_to', COUNT(*)::bigint, 'phải = 0'
FROM pg_policies
WHERE policyname IN ('homework_answer_uploads_student_read', 'homework_answer_uploads_admin_read', 'homework_uploads_student_read')
  AND roles <> ARRAY['authenticated']::name[]
UNION ALL
SELECT 'chan_policy_doc_tep_thieu', (1 - COUNT(*))::bigint, 'phải = 0'
FROM pg_policies
WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'homework_uploads_student_read'
UNION ALL
SELECT 'chan_cot_moi_tren_homework_attempts', COUNT(*)::bigint, 'phải = 0'
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'homework_attempts'
  AND column_name IN ('grading_status', 'teacher_feedback', 'graded_by', 'graded_at')
UNION ALL
-- Công thức cộng điểm không đổi với bài không có tự luận: số này phải bằng dòng
-- cùng tên ở preflight. Khác 0 không phải lỗi của migration này (bài nộp trước khi
-- đổi thang điểm 20260806 giữ điểm cũ; ngày 2026-12-22 con số là 1).
SELECT 'thong_tin_diem_bai_cu_khac_cong_thuc', COUNT(*)::bigint, 'bằng số ở preflight'
FROM public.homework_attempts hta
CROSS JOIN LATERAL public.homework_attempt_totals_internal(hta.id) s
WHERE hta.status = 'submitted' AND hta.score IS NOT NULL AND s.pending_all = 0
  AND s.max_points > 0
  AND hta.score <> round(s.earned_points / s.max_points * 10, 2);
