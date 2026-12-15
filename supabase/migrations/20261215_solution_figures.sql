-- 20261215_solution_figures.sql
--
-- Hình minh hoạ lời giải trên trang kết quả. Cột questions.solution_tikz_image_url
-- (và _2) đã có từ lâu, app question-bank vẫn đẩy ảnh lên, nhưng trang kết quả
-- chưa bao giờ nhận được: exam_attempt_bundle_internal không trả hai cột này.
--
-- Sửa đúng một chỗ: thêm hai khoá 'solution_tikz_image_url', 'solution_tikz_image_url_2'
-- vào từng câu, cùng điều kiện v_reveal với 'solution' (chưa được xem lời giải thì NULL).
-- Hàm dùng chung cho get_exam_attempt_questions (học sinh có tài khoản) và
-- get_guest_link_result (khách làm qua link), nên cả hai trang cùng có hình.
--
-- Thân hàm chép NGUYÊN VĂN bản 20261213 (md5 91c6c9f5cf4309a6cdb2a9359d070dd1),
-- chỉ thêm ba dòng có chú thích "20261215". CREATE OR REPLACE giữ nguyên quyền
-- (không vai trò client nào được EXECUTE); khối tự kiểm cuối file xác nhận lại.
-- Code cũ bỏ qua khoá lạ, nên chạy file này trước khi gộp code là an toàn.
-- HOÀN TÁC: supabase/rollback/20261215_solution_figures_rollback.sql

DO $$
DECLARE
  v_md5 text;
BEGIN
  SELECT md5(translate(p.prosrc, E' \t\r\n', '')) INTO v_md5
  FROM pg_proc p WHERE p.oid = to_regprocedure('public.exam_attempt_bundle_internal(text)');
  IF v_md5 IS DISTINCT FROM '91c6c9f5cf4309a6cdb2a9359d070dd1' THEN
    RAISE EXCEPTION 'TIEN_KIEM: exam_attempt_bundle_internal không phải bản 20261213 (md5 %), dừng', v_md5;
  END IF;
END $$;

-- exam_attempt_bundle_internal: bản 20261213 + hai khoá hình lời giải.
CREATE OR REPLACE FUNCTION public.exam_attempt_bundle_internal(p_attempt_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_attempt record;
  v_result_released boolean;
  v_reveal boolean;
  v_questions jsonb;
  v_student_answers jsonb;
BEGIN
  SELECT
    ea.id,
    ea.exam_id,
    ea.student_id,
    ea.status,
    ea.grading_status,
    e.title,
    e.duration,
    e.subject,
    e.exam_mode,
    e.is_public,
    e.allow_review,
    e.show_results_immediately,
    ea.total_questions,
    ea.correct_answers,
    ea.score,
    ea.pending_grading_count,
    ea.objective_points,
    ea.essay_points,
    ea.earned_points,
    ea.max_points,
    ea.start_time,
    ea.submit_time
  INTO v_attempt
  FROM public.exam_attempts ea
  JOIN public.exams e ON e.id = ea.exam_id
  WHERE ea.id = p_attempt_id;

  IF v_attempt.id IS NULL THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_FOUND';
  END IF;

  v_result_released := v_attempt.status IN ('submitted', 'graded')
    AND (
      v_attempt.exam_mode = 'practice'
      OR (
        v_attempt.exam_mode = 'simulation'
        AND v_attempt.grading_status = 'completed'
        AND COALESCE(v_attempt.show_results_immediately, false)
      )
    );
  v_reveal := v_result_released
    AND (
      v_attempt.exam_mode = 'practice'
      OR COALESCE(v_attempt.allow_review, false)
    );

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'content', q.content,
        'question_type', q.question_type,
        'part_number', eq.part_number,
        'order_in_part', eq.order_in_part,
        'tikz_image_url', q.tikz_image_url,
        'explanation', CASE WHEN v_reveal THEN q.explanation ELSE NULL END,
        'solution', CASE WHEN v_reveal THEN q.solution ELSE NULL END,
        -- 20261215: hình minh hoạ lời giải, công bố cùng lúc với lời giải.
        'solution_tikz_image_url', CASE WHEN v_reveal THEN q.solution_tikz_image_url ELSE NULL END,
        'solution_tikz_image_url_2', CASE WHEN v_reveal THEN q.solution_tikz_image_url_2 ELSE NULL END,
        'answers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', a.id,
              'question_id', a.question_id,
              'content', a.content,
              'is_correct', CASE WHEN v_reveal THEN a.is_correct ELSE false END,
              'order_index', a.order_index
            )
            ORDER BY a.order_index, a.id
          )
          FROM public.answers a
          WHERE a.question_id = q.id
            AND (
              v_reveal
              OR q.question_type IN ('multiple_choice', 'true_false')
            )
        ), '[]'::jsonb)
      )
      ORDER BY eq.part_number, eq.order_in_part, eq.id
    ),
    '[]'::jsonb
  )
  INTO v_questions
  FROM public.exam_questions eq
  JOIN public.questions q ON q.id = eq.question_id
  WHERE eq.exam_id = v_attempt.exam_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', sa.id,
      'question_id', sa.question_id,
      'selected_answer', sa.selected_answer,
      'selected_answers', sa.selected_answers,
      'text_answer', sa.text_answer,
      'is_correct', CASE WHEN v_reveal THEN sa.is_correct ELSE NULL END,
      'score', CASE WHEN v_reveal THEN sa.score ELSE NULL END,
      'max_score', CASE WHEN v_reveal THEN sa.max_score ELSE NULL END,
      'grading_status', sa.grading_status,
      'grading_feedback', CASE WHEN v_reveal THEN sa.grading_feedback ELSE NULL END,
      'grading_confidence', CASE WHEN v_reveal THEN sa.grading_confidence ELSE NULL END,
      'grading_rubric_version', CASE WHEN v_reveal THEN sa.grading_rubric_version ELSE NULL END,
      'answer_hash', NULL
    ) ORDER BY sa.answered_at, sa.id
  ), '[]'::jsonb)
  INTO v_student_answers
  FROM public.student_answers sa
  WHERE sa.attempt_id = v_attempt.id;

  RETURN jsonb_build_object(
    'exam', jsonb_build_object(
      'id', v_attempt.exam_id,
      'title', v_attempt.title,
      'duration', v_attempt.duration,
      'subject', v_attempt.subject,
      'exam_mode', v_attempt.exam_mode
    ),
    'attempt', jsonb_build_object(
      'id', v_attempt.id,
      'status', v_attempt.status,
      'grading_status', v_attempt.grading_status,
      'total_questions', CASE WHEN v_result_released THEN v_attempt.total_questions ELSE NULL END,
      'correct_answers', CASE WHEN v_result_released THEN v_attempt.correct_answers ELSE NULL END,
      'score', CASE WHEN v_result_released THEN v_attempt.score ELSE NULL END,
      'pending_grading_count', v_attempt.pending_grading_count,
      'objective_points', CASE WHEN v_result_released THEN v_attempt.objective_points ELSE NULL END,
      'essay_points', CASE WHEN v_result_released THEN v_attempt.essay_points ELSE NULL END,
      'earned_points', CASE WHEN v_result_released THEN v_attempt.earned_points ELSE NULL END,
      'max_points', CASE WHEN v_result_released THEN v_attempt.max_points ELSE NULL END,
      'start_time', v_attempt.start_time,
      'submit_time', v_attempt.submit_time,
      'result_released', v_result_released,
      'answer_key_revealed', v_reveal
    ),
    'questions', v_questions,
    'student_answers', v_student_answers
  );
END;
$$;

DO $$
DECLARE
  v_src text;
BEGIN
  SELECT p.prosrc INTO v_src
  FROM pg_proc p WHERE p.oid = to_regprocedure('public.exam_attempt_bundle_internal(text)');
  IF position('solution_tikz_image_url_2' IN v_src) = 0 THEN
    RAISE EXCEPTION 'TU_KIEM: thân hàm chưa có hình lời giải';
  END IF;
  IF has_function_privilege('anon', 'public.exam_attempt_bundle_internal(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.exam_attempt_bundle_internal(text)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.exam_attempt_bundle_internal(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'TU_KIEM: exam_attempt_bundle_internal bị mở quyền EXECUTE cho client';
  END IF;
END $$;
