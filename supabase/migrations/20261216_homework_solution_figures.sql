-- 20261216_homework_solution_figures.sql
--
-- Hình minh hoạ lời giải ở trang bài tập về nhà (HomeworkRunner). Trang kết quả
-- đề thi đã có từ 20261215_solution_figures; bài tập về nhà đi qua hai hàm riêng
-- nên vẫn chưa nhận được hai cột questions.solution_tikz_image_url(_2).
--
-- Sửa đúng hai hàm, chỉ THÊM khoá, cùng cổng với khoá 'solution' sẵn có:
--   * get_homework_attempt_questions: cổng v_reveal HOẶC (phản hồi ngay, câu
--     đoạn luyện, đã trả lời). Chưa được xem lời giải thì hình cũng NULL.
--   * check_homework_answer: cổng v_feedback (cả nhánh idempotent lẫn nhánh chấm).
--
-- Thân hàm chép NGUYÊN VĂN bản đang chạy (get_… từ 20260904, md5 a8c7ca77…;
-- check_… từ 20260827, md5 c57c6742…), chỉ thêm các dòng có chú thích "20261216".
-- Kèm lại REVOKE/GRANT như bản gốc; khối tự kiểm cuối file xác nhận lại quyền.
-- Code cũ bỏ qua khoá lạ, nên chạy file này trước khi gộp code là an toàn.
-- HOÀN TÁC: supabase/rollback/20261216_homework_solution_figures_rollback.sql

DO $$
DECLARE
  v_get text;
  v_chk text;
BEGIN
  SELECT md5(translate(p.prosrc, E' \t\r\n', '')) INTO v_get
  FROM pg_proc p WHERE p.oid = to_regprocedure('public.get_homework_attempt_questions(text)');
  SELECT md5(translate(p.prosrc, E' \t\r\n', '')) INTO v_chk
  FROM pg_proc p WHERE p.oid = to_regprocedure('public.check_homework_answer(text,text,jsonb)');
  IF v_get IS DISTINCT FROM 'a8c7ca773d7b34a276458970e69f4d3b' THEN
    RAISE EXCEPTION 'TIEN_KIEM: get_homework_attempt_questions không phải bản 20260904 (md5 %), dừng', v_get;
  END IF;
  IF v_chk IS DISTINCT FROM 'c57c674295b45225f8ea555c87c5fcbd' THEN
    RAISE EXCEPTION 'TIEN_KIEM: check_homework_answer không phải bản 20260827 (md5 %), dừng', v_chk;
  END IF;
END $$;

-- get_homework_attempt_questions: bản 20260904 + hai khoá hình lời giải.
CREATE OR REPLACE FUNCTION public.get_homework_attempt_questions(p_attempt_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_attempt record;
  v_reveal boolean;
  v_questions jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT
    hta.id,
    hta.assignment_id,
    hta.student_id,
    hta.status,
    hta.current_session_index,
    hwa.homework_id,
    COALESCE(NULLIF(hwa.title, ''), h.title) AS title,
    h.session_size,
    hwa.show_feedback_immediately,
    hwa.allow_review
  INTO v_attempt
  FROM public.homework_attempts hta
  JOIN public.homework_assignments hwa ON hwa.id = hta.assignment_id
  JOIN public.homeworks h ON h.id = hwa.homework_id
  WHERE hta.id = p_attempt_id;

  IF v_attempt.id IS NULL THEN
    RAISE EXCEPTION 'HOMEWORK_ATTEMPT_NOT_FOUND';
  END IF;
  IF v_attempt.student_id <> auth.uid() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF NOT public.can_access_homework_assignment(v_attempt.assignment_id) THEN
    RAISE EXCEPTION 'HOMEWORK_NOT_ASSIGNED' USING ERRCODE = '42501';
  END IF;
  IF v_attempt.status = 'in_progress'
     AND NOT public.student_has_feature('homework') THEN
    RAISE EXCEPTION 'FEATURE_NOT_AVAILABLE' USING ERRCODE = '42501';
  END IF;

  v_reveal := v_attempt.status IN ('submitted', 'graded')
    AND COALESCE(v_attempt.allow_review, false);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'content', q.content,
        'question_type', q.question_type,
        'order_index', hq.order_index,
        'phase', hq.phase,
        -- Mức nhận thức của câu. Client dùng nó để xếp mỗi đoạn thành một
        -- đường dốc dễ -> khó (`src/lib/homework/session-order.ts`).
        --
        -- KHÔNG PHẢI DỮ LIỆU NHẠY CẢM: độ khó đã hiện thành nhãn NB/TH/VD/VDC
        -- ở khắp giao diện học sinh, và biết một câu ở mức VDC không cho biết
        -- đáp án của nó. Đây là lý do hai trường này nằm ngoài mọi mệnh đề
        -- `CASE WHEN v_reveal` — đừng thêm cổng cho chúng, vì cổng đó sẽ làm
        -- việc xếp đoạn hỏng đúng lúc học sinh đang làm bài dở.
        'cognitive_level', q.cognitive_level,
        'difficulty', q.difficulty,
        'tikz_image_url', q.tikz_image_url,
        -- Lời giải chỉ đi kèm câu ĐÃ TRẢ LỜI của đoạn luyện. Bỏ điều kiện
        -- `saved.id IS NOT NULL` là biến payload mở bài thành đường đọc trước
        -- lời giải của mọi câu.
        'explanation', CASE
          WHEN v_reveal
            OR (
              COALESCE(v_attempt.show_feedback_immediately, false)
              AND hq.phase <> 'test'
              AND saved.id IS NOT NULL
            )
            THEN q.explanation
          ELSE NULL
        END,
        'solution', CASE
          WHEN v_reveal
            OR (
              COALESCE(v_attempt.show_feedback_immediately, false)
              AND hq.phase <> 'test'
              AND saved.id IS NOT NULL
            )
            THEN q.solution
          ELSE NULL
        END,
        -- 20261216: hình minh hoạ lời giải, cùng cổng với 'solution' ngay trên.
        'solution_tikz_image_url', CASE
          WHEN v_reveal
            OR (
              COALESCE(v_attempt.show_feedback_immediately, false)
              AND hq.phase <> 'test'
              AND saved.id IS NOT NULL
            )
            THEN q.solution_tikz_image_url
          ELSE NULL
        END,
        'solution_tikz_image_url_2', CASE
          WHEN v_reveal
            OR (
              COALESCE(v_attempt.show_feedback_immediately, false)
              AND hq.phase <> 'test'
              AND saved.id IS NOT NULL
            )
            THEN q.solution_tikz_image_url_2
          ELSE NULL
        END,
        'answers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', a.id,
              'content', a.content,
              'is_correct', CASE WHEN v_reveal THEN a.is_correct ELSE false END,
              'order_index', a.order_index
            )
            ORDER BY a.order_index, a.id
          )
          FROM public.answers a
          WHERE a.question_id = q.id
            AND (v_reveal OR q.question_type IN ('multiple_choice', 'true_false'))
        ), '[]'::jsonb),
        'saved_answer', CASE WHEN saved.id IS NULL THEN NULL ELSE jsonb_build_object(
          'selected_answer', saved.selected_answer,
          'selected_answers', saved.selected_answers,
          'text_answer', saved.text_answer,
          'is_correct', CASE
            WHEN v_reveal
              OR (COALESCE(v_attempt.show_feedback_immediately, false) AND hq.phase <> 'test')
              THEN saved.is_correct
            ELSE NULL
          END,
          'shown_feedback', saved.shown_feedback
        ) END
      )
      -- Đoạn kiểm tra luôn nằm cuối, không phụ thuộc `order_index` giáo viên
      -- đặt: runner cắt đoạn theo đúng thứ tự của mảng này.
      ORDER BY (hq.phase = 'test'), hq.order_index, hq.id
    ),
    '[]'::jsonb
  )
  INTO v_questions
  FROM public.homework_questions hq
  JOIN public.questions q ON q.id = hq.question_id
  LEFT JOIN public.homework_answers saved
    ON saved.attempt_id = p_attempt_id
   AND saved.question_id = hq.question_id
  WHERE hq.homework_id = v_attempt.homework_id;

  RETURN jsonb_build_object(
    'attempt', jsonb_build_object(
      'id', v_attempt.id,
      'status', v_attempt.status,
      'current_session_index', v_attempt.current_session_index
    ),
    'homework', jsonb_build_object(
      'title', v_attempt.title,
      'session_size', v_attempt.session_size,
      'show_feedback_immediately', v_attempt.show_feedback_immediately,
      'allow_review', v_attempt.allow_review
    ),
    'questions', v_questions
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_homework_attempt_questions(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_homework_attempt_questions(text) TO authenticated;

-- check_homework_answer: bản 20260827 + hai khoá hình lời giải ở cả hai RETURN.
CREATE OR REPLACE FUNCTION public.check_homework_answer(
  p_attempt_id text,
  p_question_id text,
  p_answer jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_attempt record;
  v_question record;
  v_option record;
  v_selected_answer text;
  v_selected_answers jsonb := '{}'::jsonb;
  v_text_answer text;
  v_is_correct boolean := false;
  v_answer_valid boolean;
  v_score numeric := 0;
  v_tf_total integer := 0;
  v_tf_correct integer := 0;
  v_tf_value boolean;
  v_total integer;
  v_answered integer;
  v_correct integer;
  v_answers jsonb;
  v_existing_answer public.homework_answers%ROWTYPE;
  /* Cổng hiển thị của RIÊNG câu này: chính sách của lần giao VÀ câu không thuộc
     đoạn kiểm tra. Mặc định `false` là có chủ ý — thiếu dữ liệu thì giấu, không
     phải lộ. */
  v_feedback boolean := false;
BEGIN
  PERFORM set_config('app.homework_grading_trusted', 'off', true);
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;
  IF p_answer IS NULL OR jsonb_typeof(p_answer) <> 'object'
     OR octet_length(p_answer::text) > 100000 THEN
    RAISE EXCEPTION 'INVALID_HOMEWORK_ANSWER';
  END IF;

  SELECT
    hta.id,
    hta.assignment_id,
    hta.student_id,
    hta.status,
    hwa.homework_id,
    hwa.show_feedback_immediately
  INTO v_attempt
  FROM public.homework_attempts hta
  JOIN public.homework_assignments hwa ON hwa.id = hta.assignment_id
  WHERE hta.id = p_attempt_id
  FOR UPDATE OF hta;

  IF v_attempt.id IS NULL THEN
    RAISE EXCEPTION 'HOMEWORK_ATTEMPT_NOT_FOUND';
  END IF;
  IF v_attempt.student_id <> auth.uid() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  SELECT q.id, q.question_type, q.explanation, q.solution,
         q.solution_tikz_image_url, q.solution_tikz_image_url_2, hq.score, hq.phase -- 20261216
  INTO v_question
  FROM public.homework_questions hq
  JOIN public.questions q ON q.id = hq.question_id
  WHERE hq.homework_id = v_attempt.homework_id
    AND hq.question_id = p_question_id;

  IF v_question.id IS NULL THEN
    RAISE EXCEPTION 'QUESTION_NOT_IN_HOMEWORK';
  END IF;

  v_feedback := COALESCE(v_attempt.show_feedback_immediately, false)
    AND COALESCE(v_question.phase, 'practice') <> 'test';

  SELECT hwa.*
  INTO v_existing_answer
  FROM public.homework_answers hwa
  WHERE hwa.attempt_id = p_attempt_id
    AND hwa.question_id = p_question_id
  FOR UPDATE;

  IF v_existing_answer.id IS NOT NULL THEN
    SELECT
      COUNT(*),
      COUNT(hwa.id) FILTER (WHERE hwa.shown_feedback),
      COUNT(hwa.id) FILTER (WHERE hwa.shown_feedback AND hwa.is_correct)
    INTO v_total, v_answered, v_correct
    FROM public.homework_questions hq
    LEFT JOIN public.homework_answers hwa
      ON hwa.attempt_id = p_attempt_id
     AND hwa.question_id = hq.question_id
    WHERE hq.homework_id = v_attempt.homework_id;

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'content', a.content,
        'is_correct', false,
        'order_index', a.order_index
      ) ORDER BY a.order_index, a.id
    ), '[]'::jsonb)
    INTO v_answers
    FROM public.answers a
    WHERE a.question_id = p_question_id
      AND v_question.question_type IN ('multiple_choice', 'true_false');

    RETURN jsonb_build_object(
      'question_id', p_question_id,
      'is_correct', CASE WHEN v_feedback THEN v_existing_answer.is_correct ELSE NULL END,
      'score', CASE WHEN v_feedback THEN v_existing_answer.score ELSE NULL END,
      'answers', v_answers,
      'explanation', CASE WHEN v_feedback THEN v_question.explanation ELSE NULL END,
      'solution', CASE WHEN v_feedback THEN v_question.solution ELSE NULL END,
      -- 20261216: hình minh hoạ lời giải, cùng cổng v_feedback với 'solution'.
      'solution_tikz_image_url', CASE WHEN v_feedback THEN v_question.solution_tikz_image_url ELSE NULL END,
      'solution_tikz_image_url_2', CASE WHEN v_feedback THEN v_question.solution_tikz_image_url_2 ELSE NULL END,
      'answered_questions', v_answered,
      -- Tổng số câu đúng cũng phải theo `v_feedback`: trả về nó khi học sinh
      -- vừa làm một câu kiểm tra là để lộ đáp án qua độ chênh của bộ đếm.
      'correct_answers', CASE WHEN v_feedback THEN v_correct ELSE NULL END,
      'total_questions', v_total,
      'idempotent', true
    );
  END IF;

  IF NOT public.can_work_on_homework_assignment(v_attempt.assignment_id) THEN
    RAISE EXCEPTION 'HOMEWORK_NOT_ACTIVE' USING ERRCODE = '42501';
  END IF;
  IF v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'INVALID_HOMEWORK_ATTEMPT_STATUS';
  END IF;

  IF v_question.question_type = 'multiple_choice' THEN
    v_selected_answer := NULLIF(p_answer ->> 'selected_answer', '');
    SELECT
      COALESCE(bool_or(a.id = v_selected_answer), false),
      COALESCE(bool_or(a.id = v_selected_answer AND a.is_correct), false)
    INTO v_answer_valid, v_is_correct
    FROM public.answers a
    WHERE a.question_id = p_question_id;
    IF NOT v_answer_valid THEN
      RAISE EXCEPTION 'INVALID_SELECTED_ANSWER';
    END IF;
    v_score := CASE WHEN v_is_correct THEN v_question.score ELSE 0 END;
  ELSIF v_question.question_type = 'true_false' THEN
    IF jsonb_typeof(p_answer -> 'selected_answers') = 'object' THEN
      v_selected_answers := p_answer -> 'selected_answers';
    END IF;
    FOR v_option IN
      SELECT order_index, is_correct
      FROM public.answers
      WHERE question_id = p_question_id
      ORDER BY order_index
    LOOP
      v_tf_total := v_tf_total + 1;
      v_tf_value := NULL;
      IF jsonb_typeof(v_selected_answers -> (v_option.order_index::text)) = 'boolean' THEN
        v_tf_value := (v_selected_answers ->> (v_option.order_index::text))::boolean;
      END IF;
      IF v_tf_value IS NOT NULL AND v_tf_value = v_option.is_correct THEN
        v_tf_correct := v_tf_correct + 1;
      END IF;
    END LOOP;
    v_is_correct := v_tf_total > 0 AND v_tf_correct = v_tf_total;
    -- Trước migration này, 3/4 ý được 0 điểm. Giờ được 0,5·score.
    v_score := public.moet_true_false_score(v_question.score, v_tf_correct, v_tf_total);
  ELSIF v_question.question_type = 'short_answer' THEN
    v_text_answer := NULLIF(btrim(COALESCE(p_answer ->> 'text_answer', '')), '');
    IF v_text_answer IS NULL OR char_length(v_text_answer) > 20000 THEN
      RAISE EXCEPTION 'INVALID_TEXT_ANSWER';
    END IF;
    SELECT EXISTS (
      SELECT 1
      FROM public.answers a
      WHERE a.question_id = p_question_id
        AND a.is_correct
        AND replace(regexp_replace(lower(btrim(a.content)), '\s+', '', 'g'), ',', '.') =
            replace(regexp_replace(lower(v_text_answer), '\s+', '', 'g'), ',', '.')
    ) INTO v_is_correct;
    v_score := CASE WHEN v_is_correct THEN v_question.score ELSE 0 END;
  ELSE
    RAISE EXCEPTION 'UNSUPPORTED_HOMEWORK_QUESTION_TYPE';
  END IF;

  PERFORM set_config('app.homework_grading_trusted', 'on', true);

  INSERT INTO public.homework_answers (
    attempt_id, question_id, question_type, selected_answer,
    selected_answers, text_answer, is_correct, score,
    shown_feedback, answered_at, updated_at
  ) VALUES (
    p_attempt_id,
    p_question_id,
    v_question.question_type,
    v_selected_answer,
    CASE WHEN v_question.question_type = 'true_false' THEN v_selected_answers ELSE NULL END,
    v_text_answer,
    v_is_correct,
    v_score,
    true,
    now(),
    now()
  )
  ON CONFLICT (attempt_id, question_id) DO UPDATE SET
    question_type = EXCLUDED.question_type,
    selected_answer = EXCLUDED.selected_answer,
    selected_answers = EXCLUDED.selected_answers,
    text_answer = EXCLUDED.text_answer,
    is_correct = EXCLUDED.is_correct,
    score = EXCLUDED.score,
    shown_feedback = true,
    answered_at = EXCLUDED.answered_at,
    updated_at = now();

  SELECT
    COUNT(*),
    COUNT(hwa.id) FILTER (WHERE hwa.shown_feedback),
    COUNT(hwa.id) FILTER (WHERE hwa.shown_feedback AND hwa.is_correct)
  INTO v_total, v_answered, v_correct
  FROM public.homework_questions hq
  LEFT JOIN public.homework_answers hwa
    ON hwa.attempt_id = p_attempt_id
   AND hwa.question_id = hq.question_id
  WHERE hq.homework_id = v_attempt.homework_id;

  UPDATE public.homework_attempts
  SET
    total_questions = v_total,
    answered_questions = v_answered,
    correct_answers = CASE
      WHEN COALESCE(v_attempt.show_feedback_immediately, false) THEN v_correct
      ELSE 0
    END,
    updated_at = now()
  WHERE id = p_attempt_id;

  PERFORM set_config('app.homework_grading_trusted', 'off', true);

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'content', a.content,
      'is_correct', false,
      'order_index', a.order_index
    ) ORDER BY a.order_index, a.id
  ), '[]'::jsonb)
  INTO v_answers
  FROM public.answers a
  WHERE a.question_id = p_question_id
    AND v_question.question_type IN ('multiple_choice', 'true_false');

  RETURN jsonb_build_object(
    'question_id', p_question_id,
    'is_correct', CASE WHEN v_feedback THEN v_is_correct ELSE NULL END,
    -- Cùng biến v_score đã ghi vào homework_answers ở trên. Bản gốc tính lại
    -- công thức ở đây, tạo nguy cơ điểm hiện khác điểm lưu.
    'score', CASE WHEN v_feedback THEN v_score ELSE NULL END,
    'answers', v_answers,
    'explanation', CASE WHEN v_feedback THEN v_question.explanation ELSE NULL END,
    'solution', CASE WHEN v_feedback THEN v_question.solution ELSE NULL END,
    -- 20261216: hình minh hoạ lời giải, cùng cổng v_feedback với 'solution'.
    'solution_tikz_image_url', CASE WHEN v_feedback THEN v_question.solution_tikz_image_url ELSE NULL END,
    'solution_tikz_image_url_2', CASE WHEN v_feedback THEN v_question.solution_tikz_image_url_2 ELSE NULL END,
    'answered_questions', v_answered,
    'correct_answers', CASE WHEN v_feedback THEN v_correct ELSE NULL END,
    'total_questions', v_total,
    'idempotent', false
  );
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.homework_grading_trusted', 'off', true);
  RAISE;
END;
$$;

REVOKE ALL ON FUNCTION public.check_homework_answer(text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_homework_answer(text, text, jsonb) TO authenticated;

DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.get_homework_attempt_questions(text)', 'public.check_homework_answer(text,text,jsonb)'] LOOP
    IF position('solution_tikz_image_url_2' IN (SELECT p.prosrc FROM pg_proc p WHERE p.oid = to_regprocedure(f))) = 0 THEN
      RAISE EXCEPTION 'TU_KIEM: % chưa có hình lời giải', f;
    END IF;
    IF has_function_privilege('anon', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'TU_KIEM: % bị mở quyền EXECUTE cho anon', f;
    END IF;
    IF NOT has_function_privilege('authenticated', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'TU_KIEM: % mất quyền EXECUTE của authenticated', f;
    END IF;
  END LOOP;
END $$;
