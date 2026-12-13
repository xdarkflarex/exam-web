-- 20261031_practice_essay_grading_postflight.sql
--
-- Chạy SAU migration. Chỉ đọc. Mọi dòng phải bằng 0, trừ dòng `tham_khao_*` ở cuối.
--
-- GIỚI HẠN. File này đọc catalog, nên chứng minh được hàm đã đổi và quyền còn nguyên,
-- KHÔNG chứng minh được học sinh làm và được chấm trọn một bài. Phép thử đó phải chạy
-- bằng tài khoản học sinh thật sau khi source đổi xong.
--
-- SỬA DỮ LIỆU, CHỈ KHI CẦN. Nếu `tham_khao_bai_thi_ket_diem` khác 0, đó là bài đã chấm
-- hết mà điểm vẫn NULL. Muốn tính lại thì chạy riêng câu dưới; nó công bố điểm cho đúng
-- những bài đó:
--
--   SELECT public.recount_attempt_grading(ea.id)
--   FROM public.exam_attempts ea
--   WHERE ea.grading_status = 'pending_review'
--     AND NOT EXISTS (
--       SELECT 1 FROM public.student_answers sa
--       WHERE sa.attempt_id = ea.id
--         AND sa.question_type = 'essay'
--         AND sa.grading_status NOT IN ('approved', 'ai_graded')
--     );

WITH ham(ten, chu_ky) AS (
  VALUES
    ('submit_practice_attempt', 'public.submit_practice_attempt(text,jsonb)'),
    ('can_attach_question_to_exam', 'public.can_attach_question_to_exam(text,text)'),
    ('review_essay_answer_trusted_internal', 'public.review_essay_answer_trusted_internal(text,text,integer,numeric,text,numeric,numeric,text,jsonb,text)'),
    ('review_essay_answer', 'public.review_essay_answer(text,text,integer,numeric,text,numeric,numeric,text,jsonb,text)'),
    ('get_essay_grading_package', 'public.get_essay_grading_package(text)'),
    ('ai_finalize_essay_answer', 'public.ai_finalize_essay_answer(text,text,integer,numeric,numeric,text,jsonb,text)')
),
dinh_nghia AS (
  SELECT ten, to_regprocedure(chu_ky)::oid AS oid_ham,
         COALESCE(pg_get_functiondef(to_regprocedure(chu_ky)), '') AS def
  FROM ham
)
SELECT muc, must_be_zero
FROM (
  SELECT 1 AS thu_tu, 'thieu_ham' AS muc,
         COUNT(*) FILTER (WHERE def = '') AS must_be_zero
  FROM dinh_nghia

  UNION ALL
  SELECT 2, 'submit_con_chan_tu_luan',
         COUNT(*) FILTER (WHERE position('ESSAY_NOT_ALLOWED_IN_PRACTICE' IN def) > 0)
  FROM dinh_nghia WHERE ten = 'submit_practice_attempt'

  UNION ALL
  SELECT 3, 'submit_thieu_nhanh_tu_luan',
         COUNT(*) FILTER (WHERE position('v_pending_count' IN def) = 0
                             OR position('ESSAY_GRADING_CONFIG_MISSING' IN def) = 0)
  FROM dinh_nghia WHERE ten = 'submit_practice_attempt'

  UNION ALL
  SELECT 4, 'submit_mat_bac_thang_dung_sai',
         COUNT(*) FILTER (WHERE position('moet_true_false_score' IN def) = 0)
  FROM dinh_nghia WHERE ten = 'submit_practice_attempt'

  UNION ALL
  SELECT 5, 'con_cong_chi_nhan_simulation',
         COUNT(*) FILTER (WHERE position($q$IS DISTINCT FROM 'simulation'$q$ IN def) > 0)
  FROM dinh_nghia
  WHERE ten IN ('review_essay_answer_trusted_internal', 'get_essay_grading_package', 'ai_finalize_essay_answer')

  UNION ALL
  SELECT 6, 'gan_cau_con_chan_tu_luan',
         COUNT(*) FILTER (WHERE position($q$question.question_type <> 'essay'$q$ IN def) > 0)
  FROM dinh_nghia WHERE ten = 'can_attach_question_to_exam'

  UNION ALL
  SELECT 7, 'bo_dem_con_loi',
         COUNT(*) FILTER (WHERE position($q$grading_status <> 'approved'$q$ IN def) > 0)
  FROM dinh_nghia WHERE ten = 'review_essay_answer_trusted_internal'

  UNION ALL
  SELECT 8, 'ham_mat_security_definer',
         COUNT(*) FILTER (WHERE NOT p.prosecdef)
  FROM dinh_nghia dn
  JOIN pg_proc p ON p.oid = dn.oid_ham

  UNION ALL
  SELECT 9, 'hoc_sinh_goi_duoc_ham_chi_danh_cho_server',
         COUNT(*) FILTER (WHERE has_function_privilege('authenticated', oid_ham, 'EXECUTE')
                             OR has_function_privilege('anon', oid_ham, 'EXECUTE'))
  FROM dinh_nghia
  WHERE ten IN ('review_essay_answer_trusted_internal', 'get_essay_grading_package', 'ai_finalize_essay_answer')

  UNION ALL
  SELECT 10, 'worker_khong_goi_duoc_ham_cham',
         COUNT(*) FILTER (WHERE NOT has_function_privilege('service_role', oid_ham, 'EXECUTE'))
  FROM dinh_nghia
  WHERE ten IN ('get_essay_grading_package', 'ai_finalize_essay_answer')

  UNION ALL
  SELECT 11, 'khach_goi_duoc_ham_nop_bai_hoac_duyet',
         COUNT(*) FILTER (WHERE has_function_privilege('anon', oid_ham, 'EXECUTE'))
  FROM dinh_nghia
  WHERE ten IN ('submit_practice_attempt', 'review_essay_answer')

  UNION ALL
  SELECT 12, 'dang_nhap_khong_goi_duoc_ham_nop_bai_hoac_duyet',
         COUNT(*) FILTER (WHERE NOT has_function_privilege('authenticated', oid_ham, 'EXECUTE'))
  FROM dinh_nghia
  WHERE ten IN ('submit_practice_attempt', 'review_essay_answer')

  UNION ALL
  SELECT 100, 'tham_khao_bai_thi_ket_diem', COUNT(*)
  FROM public.exam_attempts ea
  WHERE ea.grading_status = 'pending_review'
    AND NOT EXISTS (
      SELECT 1 FROM public.student_answers sa
      WHERE sa.attempt_id = ea.id
        AND sa.question_type = 'essay'
        AND sa.grading_status NOT IN ('approved', 'ai_graded')
    )
) ket_luan
ORDER BY thu_tu;
