-- 20261031_practice_essay_grading_preflight.sql
--
-- Chạy TRƯỚC migration. Chỉ đọc. SQL Editor chỉ hiện bảng của câu lệnh cuối, nên cả
-- file là một câu lệnh.
--
-- CÁCH ĐỌC. Dòng `chan_*` phải bằng 0; khác 0 thì dừng lại, chưa nạp migration. Dòng
-- `tham_khao_*` chỉ để biết, số nào cũng được.
--
-- `tham_khao_bai_thi_ket_diem` đếm bài đã chấm hết mà điểm vẫn NULL, do lỗi bộ đếm nêu
-- ở đầu migration.

WITH can_co(ham) AS (
  VALUES
    ('public.submit_practice_attempt(text,jsonb)'),
    ('public.can_attach_question_to_exam(text,text)'),
    ('public.review_essay_answer_trusted_internal(text,text,integer,numeric,text,numeric,numeric,text,jsonb,text)'),
    ('public.get_essay_grading_package(text)'),
    ('public.ai_finalize_essay_answer(text,text,integer,numeric,numeric,text,jsonb,text)'),
    ('public.recount_attempt_grading(text)')
),
dinh_nghia AS (
  SELECT ham, COALESCE(pg_get_functiondef(to_regprocedure(ham)), '') AS def
  FROM can_co
),
cong(muc, ham, cu) AS (
  VALUES
    ('chan_khong_thay_cong_gan_cau', 'public.can_attach_question_to_exam(text,text)', $q$AND (exam.exam_mode = 'simulation' OR question.question_type <> 'essay')$q$),
    ('chan_khong_thay_cong_giao_vien_duyet', 'public.review_essay_answer_trusted_internal(text,text,integer,numeric,text,numeric,numeric,text,jsonb,text)', $q$IF v_exam_mode IS DISTINCT FROM 'simulation' OR v_attempt_status <> 'submitted' THEN$q$),
    ('chan_khong_thay_bo_dem_giao_vien_duyet', 'public.review_essay_answer_trusted_internal(text,text,integer,numeric,text,numeric,numeric,text,jsonb,text)', $q$COUNT(*) FILTER (WHERE question_type = 'essay' AND grading_status <> 'approved'),$q$),
    ('chan_khong_thay_cong_goi_cham', 'public.get_essay_grading_package(text)', $q$IF v_row.id IS NULL OR v_row.exam_mode IS DISTINCT FROM 'simulation' THEN$q$),
    ('chan_khong_thay_cong_ai_chot', 'public.ai_finalize_essay_answer(text,text,integer,numeric,numeric,text,jsonb,text)', $q$IF v_exam_mode IS DISTINCT FROM 'simulation' OR v_attempt_status <> 'submitted' THEN$q$)
)
SELECT muc, gia_tri
FROM (
  SELECT 1 AS thu_tu, 'chan_thieu_ham' AS muc,
         COUNT(*) FILTER (WHERE def = '')::bigint AS gia_tri
  FROM dinh_nghia

  UNION ALL
  SELECT 2, 'chan_submit_khong_phai_ban_20260806',
         COUNT(*) FILTER (
           WHERE position('moet_true_false_score' IN def) = 0
              OR position('ESSAY_NOT_ALLOWED_IN_PRACTICE' IN def) = 0
         )::bigint
  FROM dinh_nghia
  WHERE ham = 'public.submit_practice_attempt(text,jsonb)'

  UNION ALL
  SELECT 3, cong.muc,
         (CASE WHEN (length(d.def) - length(replace(d.def, cong.cu, ''))) / length(cong.cu) = 1
           THEN 0 ELSE 1 END)::bigint
  FROM cong
  JOIN dinh_nghia d ON d.ham = cong.ham

  UNION ALL
  SELECT 4, 'chan_constraint_thieu_ai_graded',
         (CASE WHEN EXISTS (
           SELECT 1 FROM pg_constraint
           WHERE conrelid = 'public.student_answers'::regclass
             AND conname = 'student_answers_grading_status_check'
             AND pg_get_constraintdef(oid) LIKE '%ai_graded%'
         ) THEN 0 ELSE 1 END)::bigint

  UNION ALL
  SELECT 5, 'tham_khao_so_de_on_tap', COUNT(*)::bigint
  FROM public.exams WHERE exam_mode = 'practice'

  UNION ALL
  SELECT 6, 'tham_khao_bai_on_tap_dang_lam', COUNT(*)::bigint
  FROM public.exam_attempts ea
  JOIN public.exams e ON e.id = ea.exam_id
  WHERE e.exam_mode = 'practice' AND ea.status = 'in_progress'

  UNION ALL
  SELECT 7, 'tham_khao_bai_thi_ket_diem', COUNT(*)::bigint
  FROM public.exam_attempts ea
  WHERE ea.grading_status = 'pending_review'
    AND NOT EXISTS (
      SELECT 1 FROM public.student_answers sa
      WHERE sa.attempt_id = ea.id
        AND sa.question_type = 'essay'
        AND sa.grading_status NOT IN ('approved', 'ai_graded')
    )
) ket_luan
ORDER BY thu_tu, muc;
