-- 20261222_homework_essay_preflight.sql
--
-- Chạy TRƯỚC supabase/migrations/20261222_homework_essay.sql. Chỉ đọc.
-- Bảng kết luận là câu lệnh CUỐI file. `chan_*` phải = 0, khác 0 là dừng.

-- ---------------------------------------------------------------------------
-- Ảnh chụp: ràng buộc và trigger thật trên hai bảng sẽ chạm
-- ---------------------------------------------------------------------------
SELECT c.conrelid::regclass AS bang, c.conname, pg_get_constraintdef(c.oid) AS dinh_nghia
FROM pg_constraint c
WHERE c.conrelid IN ('public.homework_answers'::regclass, 'public.homework_attempts'::regclass)
ORDER BY 1, 2;

SELECT t.tgrelid::regclass AS bang, t.tgname, p.proname AS ham
FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
WHERE NOT t.tgisinternal
  AND t.tgrelid IN ('public.homework_answers'::regclass, 'public.homework_attempts'::regclass)
ORDER BY 1, 2;

-- ---------------------------------------------------------------------------
-- KẾT LUẬN — phải là câu lệnh cuối cùng
-- ---------------------------------------------------------------------------
SELECT 'chan_ham_khac_repo' AS check_name, COUNT(*)::bigint AS gia_tri, 'phải = 0' AS ky_vong
FROM (VALUES
  ('public.get_homework_attempt_questions(text)',       '8204e4e429ef6ba4668c7f9d87b3cec4'),
  ('public.submit_homework_attempt(text)',              'daa004aff82c94397096ca1952477a8a'),
  ('public.can_attach_question_to_homework(text,text)', '5c9cdede1f75b36356def5a95748e34d')
) AS t(sig, want)
LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want
UNION ALL
SELECT 'chan_thieu_ham_phu_thuoc', COUNT(*)::bigint, 'phải = 0'
FROM (VALUES
  ('public.is_homework_admin()'),
  ('public.can_work_on_homework_assignment(text)'),
  ('public.can_access_homework_assignment(text)')
) AS t(sig)
WHERE to_regprocedure(t.sig) IS NULL
UNION ALL
SELECT 'chan_thieu_bucket_private', (1 - COUNT(*))::bigint, 'phải = 0'
FROM storage.buckets WHERE id = 'essay-uploads' AND NOT public
UNION ALL
SELECT 'chan_bang_anh_da_co', COUNT(*)::bigint, 'phải = 0'
FROM pg_class WHERE oid = to_regclass('public.homework_answer_uploads')
UNION ALL
-- "Đã nộp mà chưa có điểm" từ nay nghĩa là CHỜ CHẤM. Dòng cũ rơi vào dạng này sẽ
-- hiện sai thành chờ chấm ở trang học sinh.
SELECT 'chan_bai_cu_da_nop_thieu_diem', COUNT(*)::bigint, 'phải = 0'
FROM public.homework_attempts
WHERE status IN ('submitted', 'graded') AND score IS NULL
UNION ALL
SELECT 'thong_tin_cau_tu_luan_trong_ngan_hang', COUNT(*)::bigint, 'để biết'
FROM public.questions WHERE question_type = 'essay'
UNION ALL
-- Ghi lại số này để so với dòng cùng tên ở postflight.
SELECT 'thong_tin_diem_bai_cu_khac_cong_thuc', COUNT(*)::bigint, 'ghi lại để so'
FROM (
  SELECT hta.id
  FROM public.homework_attempts hta
  JOIN public.homework_assignments hasg ON hasg.id = hta.assignment_id
  JOIN public.homework_questions hq ON hq.homework_id = hasg.homework_id
  LEFT JOIN public.homework_answers hwa
    ON hwa.attempt_id = hta.id AND hwa.question_id = hq.question_id
  CROSS JOIN LATERAL (
    SELECT hq.phase = 'test' OR NOT EXISTS (
      SELECT 1 FROM public.homework_questions t
      WHERE t.homework_id = hasg.homework_id AND t.phase = 'test'
    ) AS scored
  ) f
  WHERE hta.status = 'submitted' AND hta.score IS NOT NULL
  GROUP BY hta.id, hta.score
  HAVING hta.score <> round(
    COALESCE(SUM(hwa.score) FILTER (WHERE hwa.shown_feedback AND f.scored), 0)
    / NULLIF(SUM(hq.score) FILTER (WHERE f.scored), 0) * 10, 2)
) lech;
