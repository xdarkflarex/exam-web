-- 20261031_practice_essay_grading.sql
--
-- Cho đề ôn tập (`exam_mode = 'practice'`) nhận câu tự luận và chấm bằng đúng đường
-- của đề thi thử: AI chốt qua `ai_finalize_essay_answer`, giáo viên duyệt hoặc chấm
-- đè qua `review_essay_answer`.
--
-- QUYẾT ĐỊNH. Chủ dự án chốt ngày 2026-10-31, thay cho bất biến "pilot tự luận chỉ áp
-- dụng cho simulation" ở AGENTS.md mục 4.
--
-- NẠP TRƯỚC SOURCE ĐƯỢC. Đề ôn tập không có tự luận chạy y như cũ, và trang tạo đề
-- vẫn chặn tự luận ở ôn tập cho tới khi source đổi. Nạp xong chưa có gì thay đổi với
-- học sinh.
--
-- KHÔNG CẦN SỬA `get_exam_attempt_questions`: hàm đó vốn trả mọi loại câu của đề. Nó
-- công bố lời giải ngay khi nộp với đề ôn tập, kể cả câu tự luận đang chờ chấm. Đó là
-- chính sách sẵn có của ôn tập, migration này giữ nguyên.
--
-- KÈM MỘT BẢN SỬA LỖI CÓ SẴN, ảnh hưởng cả đề thi thử. `20260804` ghi là đã vá bộ đếm
-- của `review_essay_answer` nhưng thực ra chỉ tạo hàm `recount_attempt_grading`, còn
-- bộ đếm vẫn là `grading_status <> 'approved'`. Đề có từ hai câu tự luận: AI chốt câu
-- 1, giáo viên duyệt câu 2, câu 1 bị đếm là còn chờ và điểm toàn bài về NULL. Bản này
-- sửa cho về sau. Bài đã kẹt thì xem câu sửa dữ liệu ở đầu file postflight.
--
-- VÌ SAO VÁ BẰNG replace() MÀ KHÔNG CHÉP NGUYÊN THÂN HÀM. Bốn hàm ở mục 2 chỉ đổi một
-- điều kiện, và kho này không có bảng lịch sử migration nên không chứng minh được bản
-- trong file trùng bản đang chạy. Chép nguyên thân có thể âm thầm xoá một bản vá từng
-- dán tay. Vá tại chỗ thì giữ được mọi thứ khác, và nếu không tìm thấy đúng một chỗ
-- cần sửa thì cả migration dừng lại mà không ghi gì.
--
-- CHẠY LẠI AN TOÀN. Chỗ nào đã sửa thì bỏ qua.
--
-- PREFLIGHT:  supabase/preflight/20261031_practice_essay_grading_preflight.sql
-- POSTFLIGHT: supabase/preflight/20261031_practice_essay_grading_postflight.sql
-- ROLLBACK:   supabase/rollback/20261031_practice_essay_grading_rollback.sql

BEGIN;

-- ---------------------------------------------------------------------------
-- 0. Cổng chặn
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_def text;
BEGIN
  IF to_regprocedure('public.submit_practice_attempt(text,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'CHAY_SAI_THU_TU: chưa có submit_practice_attempt';
  END IF;

  v_def := pg_get_functiondef('public.submit_practice_attempt(text,jsonb)'::regprocedure);

  -- Mục 1 thay nguyên thân hàm, nên phải chắc bản đang chạy là bản 20260806 (hoặc
  -- chính bản này, khi chạy lại). Bản khác thì dừng để đọc xem có gì sẽ bị mất.
  IF position('moet_true_false_score' IN v_def) = 0
     OR (position('ESSAY_NOT_ALLOWED_IN_PRACTICE' IN v_def) = 0
         AND position('v_pending_count' IN v_def) = 0) THEN
    RAISE EXCEPTION 'HAM_DANG_CHAY_KHAC_DU_KIEN: submit_practice_attempt không phải bản 20260806';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.student_answers'::regclass
      AND conname = 'student_answers_grading_status_check'
      AND pg_get_constraintdef(oid) LIKE '%ai_graded%'
  ) THEN
    RAISE EXCEPTION 'CHAY_SAI_THU_TU: chưa áp 20260804_essay_ai_auto_grading.sql';
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. Nộp bài ôn tập: thêm nhánh tự luận
-- ---------------------------------------------------------------------------
--
-- Thân hàm lấy từ 20260806 (mục 6). Thay đổi: gỡ ESSAY_NOT_ALLOWED_IN_PRACTICE, thêm
-- nhánh essay chép từ submit_exam_attempt_trusted_internal, và điểm toàn bài chờ tới
-- khi hết câu chờ chấm. Đề không có tự luận cho kết quả y như trước.

CREATE OR REPLACE FUNCTION public.submit_practice_attempt(
  p_attempt_id text,
  p_answers jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_attempt public.exam_attempts%ROWTYPE;
  v_exam_mode text;
  v_question record;
  v_option record;
  v_payload jsonb;
  v_selected_answer text;
  v_selected_answers jsonb;
  v_text_answer text;
  v_is_correct boolean;
  v_answer_valid boolean;
  v_score numeric;
  v_max_score numeric;
  v_objective_points numeric := 0;
  v_essay_points numeric := 0;
  v_earned_points numeric := 0;
  v_max_points numeric := 0;
  v_correct_count integer := 0;
  v_total_count integer := 0;
  v_pending_count integer := 0;
  v_tf_total integer;
  v_tf_correct integer;
  v_tf_value boolean;
  v_rubric_version integer;
  v_rubric_total numeric;
  v_submission_hash text;
  v_final_score numeric;
BEGIN
  PERFORM set_config('app.exam_grading_trusted', 'off', true);
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;
  IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_ANSWERS';
  END IF;
  IF jsonb_array_length(p_answers) > 500 OR octet_length(p_answers::text) > 2000000 THEN
    RAISE EXCEPTION 'ANSWERS_PAYLOAD_TOO_LARGE';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_answers) AS item
    WHERE jsonb_typeof(item) IS DISTINCT FROM 'object'
       OR jsonb_typeof(item -> 'question_id') IS DISTINCT FROM 'string'
       OR char_length(item ->> 'question_id') NOT BETWEEN 1 AND 200
       OR (item - ARRAY['question_id', 'selected_answer', 'selected_answers', 'text_answer']) <> '{}'::jsonb
       OR (item ? 'selected_answer' AND jsonb_typeof(item -> 'selected_answer') NOT IN ('string', 'null'))
       OR (item ? 'selected_answers' AND jsonb_typeof(item -> 'selected_answers') NOT IN ('object', 'null'))
       OR (item ? 'text_answer' AND jsonb_typeof(item -> 'text_answer') NOT IN ('string', 'null'))
  ) OR EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_answers) AS item
    GROUP BY item ->> 'question_id'
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'INVALID_ANSWERS_PAYLOAD';
  END IF;

  v_submission_hash := md5(p_answers::text);
  SELECT ea.*
  INTO v_attempt
  FROM public.exam_attempts ea
  WHERE ea.id = p_attempt_id
  FOR UPDATE OF ea;

  IF v_attempt.id IS NULL THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_FOUND';
  END IF;
  IF v_attempt.student_id <> auth.uid() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT e.exam_mode
  INTO v_exam_mode
  FROM public.exams e
  WHERE e.id = v_attempt.exam_id;

  IF v_exam_mode <> 'practice' THEN
    RAISE EXCEPTION 'UNSUPPORTED_EXAM_MODE';
  END IF;
  IF v_attempt.status IN ('submitted', 'graded') THEN
    IF v_attempt.submission_hash IS NOT NULL
       AND v_attempt.submission_hash IS DISTINCT FROM v_submission_hash THEN
      RAISE EXCEPTION 'SUBMISSION_PAYLOAD_CONFLICT';
    END IF;
    RETURN jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'grading_status', v_attempt.grading_status,
      'score', v_attempt.score,
      'pending_grading_count', v_attempt.pending_grading_count,
      'idempotent', true
    );
  END IF;
  IF v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'INVALID_ATTEMPT_STATUS';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_answers) AS item
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.exam_questions eq
      WHERE eq.exam_id = v_attempt.exam_id
        AND eq.question_id = item ->> 'question_id'
    )
  ) THEN
    RAISE EXCEPTION 'ANSWER_QUESTION_NOT_IN_EXAM';
  END IF;

  PERFORM set_config('app.exam_grading_trusted', 'on', true);

  FOR v_question IN
    SELECT eq.question_id, eq.question_type, eq.score::numeric AS max_score
    FROM public.exam_questions eq
    WHERE eq.exam_id = v_attempt.exam_id
    ORDER BY eq.part_number, eq.order_in_part
  LOOP
    v_total_count := v_total_count + 1;
    IF v_question.max_score IS NULL OR v_question.max_score <= 0 THEN
      RAISE EXCEPTION 'INVALID_EXAM_QUESTION_SCORE';
    END IF;
    v_max_score := v_question.max_score;
    v_max_points := v_max_points + v_max_score;
    v_payload := NULL;
    v_selected_answer := NULL;
    v_selected_answers := '{}'::jsonb;
    v_text_answer := NULL;
    v_is_correct := false;
    v_score := 0;
    v_rubric_version := NULL;
    v_rubric_total := NULL;

    SELECT item INTO v_payload
    FROM jsonb_array_elements(p_answers) AS item
    WHERE item ->> 'question_id' = v_question.question_id
    LIMIT 1;
    v_payload := COALESCE(v_payload, '{}'::jsonb);

    IF v_question.question_type = 'multiple_choice' THEN
      v_selected_answer := NULLIF(v_payload ->> 'selected_answer', '');
      SELECT
        COALESCE(bool_or(a.id = v_selected_answer), false),
        COALESCE(bool_or(a.id = v_selected_answer AND a.is_correct), false)
      INTO v_answer_valid, v_is_correct
      FROM public.answers a
      WHERE a.question_id = v_question.question_id;
      IF NOT v_answer_valid THEN
        v_selected_answer := NULL;
        v_is_correct := false;
      END IF;
      v_score := CASE WHEN v_is_correct THEN v_max_score ELSE 0 END;
    ELSIF v_question.question_type = 'true_false' THEN
      IF jsonb_typeof(v_payload -> 'selected_answers') = 'object' THEN
        v_selected_answers := v_payload -> 'selected_answers';
      END IF;
      v_tf_total := 0;
      v_tf_correct := 0;
      FOR v_option IN
        SELECT order_index, is_correct
        FROM public.answers
        WHERE question_id = v_question.question_id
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
      v_score := public.moet_true_false_score(v_max_score, v_tf_correct, v_tf_total);
    ELSIF v_question.question_type = 'short_answer' THEN
      v_text_answer := NULLIF(btrim(COALESCE(v_payload ->> 'text_answer', '')), '');
      IF char_length(COALESCE(v_text_answer, '')) > 20000 THEN
        RAISE EXCEPTION 'ANSWER_TOO_LONG';
      END IF;
      SELECT EXISTS (
        SELECT 1
        FROM public.answers a
        WHERE a.question_id = v_question.question_id
          AND a.is_correct
          AND regexp_replace(lower(btrim(a.content)), '\s+', '', 'g') =
              regexp_replace(lower(COALESCE(v_text_answer, '')), '\s+', '', 'g')
      ) INTO v_is_correct;
      v_score := CASE WHEN v_is_correct THEN v_max_score ELSE 0 END;
    ELSIF v_question.question_type = 'essay' THEN
      -- Cùng luật với submit_exam_attempt_trusted_internal: bỏ trống là 0 điểm và
      -- chốt luôn, có chữ thì chờ chấm. Hai mã lỗi cấu hình cũng giữ nguyên, vì
      -- chấm một câu thiếu rubric thì AI lẫn giáo viên đều không có căn cứ.
      v_text_answer := NULLIF(btrim(COALESCE(v_payload ->> 'text_answer', '')), '');
      IF char_length(COALESCE(v_text_answer, '')) > 20000 THEN
        RAISE EXCEPTION 'ESSAY_TOO_LONG';
      END IF;
      SELECT
        config.rubric_version,
        COALESCE(SUM((criterion ->> 'max_score')::numeric), 0)
      INTO v_rubric_version, v_rubric_total
      FROM public.question_grading_configs config
      CROSS JOIN LATERAL jsonb_array_elements(config.rubric) AS criterion
      WHERE config.question_id = v_question.question_id
      GROUP BY config.rubric_version;
      IF v_rubric_version IS NULL THEN
        RAISE EXCEPTION 'ESSAY_GRADING_CONFIG_MISSING';
      END IF;
      IF abs(v_rubric_total - v_max_score) > 0.0001 THEN
        RAISE EXCEPTION 'ESSAY_RUBRIC_SCORE_MISMATCH';
      END IF;
      v_is_correct := NULL;
      v_score := CASE WHEN v_text_answer IS NULL THEN 0 ELSE NULL END;
      IF v_text_answer IS NOT NULL THEN
        v_pending_count := v_pending_count + 1;
      END IF;
    ELSE
      RAISE EXCEPTION 'UNSUPPORTED_PRACTICE_QUESTION_TYPE';
    END IF;

    IF v_question.question_type <> 'essay' THEN
      v_objective_points := v_objective_points + COALESCE(v_score, 0);
      IF v_is_correct THEN v_correct_count := v_correct_count + 1; END IF;
    END IF;
    v_earned_points := v_earned_points + COALESCE(v_score, 0);

    INSERT INTO public.student_answers (
      attempt_id, question_id, question_type, selected_answer,
      selected_answers, text_answer, is_correct, score, max_score,
      grading_status, grading_method, grading_rubric_version, answer_hash,
      graded_at, answered_at
    ) VALUES (
      p_attempt_id,
      v_question.question_id,
      v_question.question_type,
      v_selected_answer,
      CASE WHEN v_question.question_type = 'true_false' THEN v_selected_answers ELSE NULL END,
      v_text_answer,
      v_is_correct,
      v_score,
      v_max_score,
      CASE
        WHEN v_question.question_type <> 'essay' THEN 'auto_graded'
        WHEN v_text_answer IS NULL THEN 'approved'
        ELSE 'pending_review'
      END,
      CASE
        WHEN v_question.question_type <> 'essay' THEN 'server_rule'
        WHEN v_text_answer IS NULL THEN 'blank_answer'
        ELSE NULL
      END,
      v_rubric_version,
      -- Câu tự luận băm đúng như đề thi thử. review_essay_answer và
      -- ai_finalize_essay_answer đối chiếu giá trị này để chặn chấm nhầm phiên bản.
      CASE
        WHEN v_question.question_type = 'essay' THEN md5(COALESCE(v_text_answer, ''))
        ELSE md5(COALESCE(v_text_answer, v_selected_answer, v_selected_answers::text, ''))
      END,
      CASE WHEN v_question.question_type <> 'essay' OR v_text_answer IS NULL THEN now() ELSE NULL END,
      now()
    )
    ON CONFLICT (attempt_id, question_id) DO UPDATE SET
      question_type = EXCLUDED.question_type,
      selected_answer = EXCLUDED.selected_answer,
      selected_answers = EXCLUDED.selected_answers,
      text_answer = EXCLUDED.text_answer,
      is_correct = EXCLUDED.is_correct,
      score = EXCLUDED.score,
      max_score = EXCLUDED.max_score,
      grading_status = EXCLUDED.grading_status,
      grading_method = EXCLUDED.grading_method,
      grading_rubric_version = EXCLUDED.grading_rubric_version,
      answer_hash = EXCLUDED.answer_hash,
      graded_at = EXCLUDED.graded_at,
      answered_at = EXCLUDED.answered_at;
  END LOOP;

  -- Còn câu chờ chấm thì điểm toàn bài là NULL, không phải điểm tạm tính: con số
  -- chưa cộng phần tự luận nhìn y như một bài làm kém.
  v_final_score := CASE
    WHEN v_pending_count > 0 THEN NULL
    WHEN v_max_points > 0 THEN round(v_earned_points / v_max_points * 10, 2)
    ELSE 0
  END;

  UPDATE public.exam_attempts
  SET
    status = 'submitted',
    submit_time = now(),
    time_spent = GREATEST(0, EXTRACT(EPOCH FROM (now() - start_time))::integer),
    total_questions = v_total_count,
    correct_answers = v_correct_count,
    score = v_final_score,
    grading_status = CASE WHEN v_pending_count > 0 THEN 'pending_review' ELSE 'completed' END,
    objective_points = v_objective_points,
    essay_points = v_essay_points,
    earned_points = v_earned_points,
    max_points = v_max_points,
    pending_grading_count = v_pending_count,
    submission_hash = v_submission_hash,
    graded_at = CASE WHEN v_pending_count = 0 THEN now() ELSE NULL END,
    updated_at = now()
  WHERE id = p_attempt_id;

  PERFORM set_config('app.exam_grading_trusted', 'off', true);

  RETURN jsonb_build_object(
    'attempt_id', p_attempt_id,
    'status', 'submitted',
    'grading_status', CASE WHEN v_pending_count > 0 THEN 'pending_review' ELSE 'completed' END,
    'score', v_final_score,
    'pending_grading_count', v_pending_count,
    'idempotent', false
  );
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.exam_grading_trusted', 'off', true);
  RAISE;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_practice_attempt(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_practice_attempt(text, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Mở các cổng chỉ nhận simulation
-- ---------------------------------------------------------------------------
--
-- Năm chỗ vá, theo thứ tự: gắn câu tự luận vào đề (RLS của exam_questions), giáo viên
-- duyệt, bộ đếm của giáo viên duyệt (bản sửa lỗi nêu ở đầu file), worker lấy gói chấm,
-- AI chốt điểm.
--
-- CREATE OR REPLACE giữ nguyên owner và quyền, nên ba hàm chỉ dành cho server vẫn
-- không cấp cho authenticated. Postflight kiểm lại điều này.
--
-- COALESCE giữ hành vi fail-closed của IS DISTINCT FROM: mode NULL vẫn bị từ chối,
-- còn NOT IN trần sẽ cho NULL và lọt qua nhánh IF.

DO $patch$
DECLARE
  v_sua record;
  v_def text;
  v_so_lan integer;
BEGIN
  FOR v_sua IN
    SELECT *
    FROM (VALUES
      ('public.can_attach_question_to_exam(text,text)'::regprocedure,
       $q$AND (exam.exam_mode = 'simulation' OR question.question_type <> 'essay')$q$,
       $q$-- Từ 20261031 cả simulation lẫn practice đều nhận essay.$q$),
      ('public.review_essay_answer_trusted_internal(text,text,integer,numeric,text,numeric,numeric,text,jsonb,text)'::regprocedure,
       $q$IF v_exam_mode IS DISTINCT FROM 'simulation' OR v_attempt_status <> 'submitted' THEN$q$,
       $q$IF COALESCE(v_exam_mode, '') NOT IN ('simulation', 'practice') OR v_attempt_status <> 'submitted' THEN$q$),
      ('public.review_essay_answer_trusted_internal(text,text,integer,numeric,text,numeric,numeric,text,jsonb,text)'::regprocedure,
       $q$COUNT(*) FILTER (WHERE question_type = 'essay' AND grading_status <> 'approved'),$q$,
       $q$COUNT(*) FILTER (WHERE question_type = 'essay' AND grading_status NOT IN ('approved', 'ai_graded')),$q$),
      ('public.get_essay_grading_package(text)'::regprocedure,
       $q$IF v_row.id IS NULL OR v_row.exam_mode IS DISTINCT FROM 'simulation' THEN$q$,
       $q$IF v_row.id IS NULL OR COALESCE(v_row.exam_mode, '') NOT IN ('simulation', 'practice') THEN$q$),
      ('public.ai_finalize_essay_answer(text,text,integer,numeric,numeric,text,jsonb,text)'::regprocedure,
       $q$IF v_exam_mode IS DISTINCT FROM 'simulation' OR v_attempt_status <> 'submitted' THEN$q$,
       $q$IF COALESCE(v_exam_mode, '') NOT IN ('simulation', 'practice') OR v_attempt_status <> 'submitted' THEN$q$)
    ) AS t(ham, cu, moi)
  LOOP
    -- Đọc lại mỗi vòng: một hàm có thể được vá hai lần liên tiếp.
    v_def := pg_get_functiondef(v_sua.ham);
    v_so_lan := (length(v_def) - length(replace(v_def, v_sua.cu, ''))) / length(v_sua.cu);

    IF v_so_lan = 1 THEN
      EXECUTE replace(v_def, v_sua.cu, v_sua.moi);
    ELSIF v_so_lan = 0 AND position(v_sua.moi IN v_def) > 0 THEN
      RAISE NOTICE 'Đã sửa từ trước, bỏ qua: %', v_sua.ham;
    ELSE
      RAISE EXCEPTION 'HAM_DANG_CHAY_KHAC_DU_KIEN: %, gặp % lần: %',
        v_sua.ham, v_so_lan, v_sua.cu;
    END IF;
  END LOOP;
END;
$patch$;

COMMIT;
