-- 20261228_lesson_practice.sql
--
-- Tự luyện theo bài (thầy chốt 2026-12-24). Học sinh đọc xong một bài lý thuyết thì làm
-- khoảng 10 câu của đúng bài đó, máy chấm ngay.
--   - Tài khoản thường: câu nằm trong đề Công khai.
--   - Gói Đầy đủ hoặc thuộc một lớp: thêm câu trong ngân hàng.
--   - Không ai nhận câu đang nằm trong đề Riêng hay bài tập về nhà, kể cả bản nháp.
--   - Khách không dùng được.
-- Chỉ giữ kết quả lần gần nhất của mỗi bài: một dòng cho mỗi học sinh và mỗi bài, làm lại
-- bao nhiêu lần dữ liệu cũng không phình ra. Không vào bảng điểm, thống kê hay xếp hạng.
-- Trả đáp án sau khi chấm, KHÔNG trả lời giải.
--
-- CHẠY SAU 20261227 (dùng student_is_full_internal).
-- HOÀN TÁC: supabase/rollback/20261228_lesson_practice_rollback.sql.

BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regprocedure('public.student_is_full_internal(uuid)') IS NULL THEN
    RAISE EXCEPTION 'TIEN_KIEM: chưa nạp 20261227_account_gate_and_class_access';
  END IF;
END;
$$;

-- ── 1. Kết quả lần gần nhất ────────────────────────────────────────────────────────
CREATE TABLE public.lesson_practice_results (
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  theory_id text NOT NULL REFERENCES public.theories(id) ON DELETE CASCADE,
  correct_count integer NOT NULL,
  total_count integer NOT NULL,
  finished_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, theory_id),
  CHECK (total_count BETWEEN 1 AND 10 AND correct_count BETWEEN 0 AND total_count)
);

COMMENT ON TABLE public.lesson_practice_results IS
  'Tự luyện theo bài: chỉ kết quả lần gần nhất. Ghi và đọc qua RPC, không mở cho client. 20261228.';

-- Không policy nào: client chỉ đi qua các RPC bên dưới.
ALTER TABLE public.lesson_practice_results ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_practice_results FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.lesson_practice_results TO service_role;

-- ── 2. Câu nào được đưa ra cho người đang gọi ──────────────────────────────────────
-- Một nguồn cho cả bốc câu lẫn chấm: chấm chỉ nhận câu mà chính người đó bốc được, nên
-- không dùng RPC chấm để dò đáp án của đề Riêng.
CREATE FUNCTION public.lesson_practice_pool_internal(p_theory_id text)
RETURNS TABLE (question_id text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT DISTINCT question.id
  FROM (
    SELECT profile.role IN ('teacher', 'admin')
           OR public.student_is_full_internal(profile.id) AS whole_bank
    FROM public.profiles profile
    WHERE profile.id = auth.uid()
      AND NOT profile.is_guest
  ) viewer
  JOIN public.theories theory ON theory.id = p_theory_id AND theory.is_published
  JOIN public.question_knowledge_links link
    ON link.theory_id = theory.id AND link.link_type = 'primary'
  JOIN public.questions question ON question.id = link.question_id
  WHERE CASE question.question_type
      WHEN 'multiple_choice' THEN (
        SELECT COUNT(*) >= 2 AND COUNT(*) FILTER (WHERE answer.is_correct) = 1
        FROM public.answers answer WHERE answer.question_id = question.id)
      WHEN 'true_false' THEN (
        SELECT COUNT(*) = 4
        FROM public.answers answer WHERE answer.question_id = question.id)
      WHEN 'short_answer' THEN EXISTS (
        SELECT 1 FROM public.answers answer
        WHERE answer.question_id = question.id AND answer.is_correct)
      ELSE false
    END
    AND NOT EXISTS (
      SELECT 1
      FROM public.exam_questions used
      JOIN public.exams exam ON exam.id = used.exam_id
      WHERE used.question_id = question.id
        AND NOT exam.is_public
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.homework_questions used WHERE used.question_id = question.id
    )
    AND (
      viewer.whole_bank
      OR EXISTS (
        SELECT 1
        FROM public.exam_questions used
        JOIN public.exams exam ON exam.id = used.exam_id
        WHERE used.question_id = question.id
          AND exam.is_public
          AND exam.is_published
          AND exam.exam_mode = 'simulation'
      )
    );
$$;
REVOKE ALL ON FUNCTION public.lesson_practice_pool_internal(text) FROM PUBLIC, anon, authenticated, service_role;

-- ── 3. RPC ─────────────────────────────────────────────────────────────────────────
CREATE FUNCTION public.get_lesson_practice_summary(p_theory_id text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'available', (SELECT COUNT(*) FROM public.lesson_practice_pool_internal(p_theory_id)),
    'last', (
      SELECT jsonb_build_object(
        'correct', result.correct_count,
        'total', result.total_count,
        'finished_at', result.finished_at
      )
      FROM public.lesson_practice_results result
      WHERE result.student_id = auth.uid()
        AND result.theory_id = p_theory_id
    )
  );
$$;

-- Bốc tối đa 10 câu. Không trả đáp án; câu trả lời ngắn không trả cả danh sách `answers`,
-- vì nội dung của nó chính là đáp án.
CREATE FUNCTION public.start_lesson_practice(p_theory_id text)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH picked AS (
    SELECT pool.question_id
    FROM public.lesson_practice_pool_internal(p_theory_id) pool
    ORDER BY random()
    LIMIT 10
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', question.id,
      'content', question.content,
      'question_type', question.question_type,
      'tikz_image_url', question.tikz_image_url,
      'answers', CASE WHEN question.question_type = 'short_answer' THEN '[]'::jsonb ELSE (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'id', answer.id,
          'content', answer.content,
          'order_index', answer.order_index
        ) ORDER BY answer.order_index), '[]'::jsonb)
        FROM public.answers answer
        WHERE answer.question_id = question.id
      ) END
    ) ORDER BY array_position(
        ARRAY['multiple_choice', 'true_false', 'short_answer'], question.question_type::text
      ), question.id), '[]'::jsonb)
  FROM picked
  JOIN public.questions question ON question.id = picked.question_id;
$$;

-- Chấm một bộ và ghi đè kết quả lần trước. Luật chấm từng loại câu giống
-- submit_exam_attempt_trusted_internal. Đúng/Sai tính đúng khi đúng cả bốn ý.
CREATE FUNCTION public.check_lesson_practice(p_theory_id text, p_answers jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_results jsonb;
  v_total integer;
  v_correct integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;
  IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'array'
     OR octet_length(p_answers::text) > 20000 THEN
    RAISE EXCEPTION 'INVALID_ANSWERS';
  END IF;
  v_total := jsonb_array_length(p_answers);
  IF v_total NOT BETWEEN 1 AND 10 OR EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_answers) AS item
    WHERE jsonb_typeof(item) IS DISTINCT FROM 'object'
       OR jsonb_typeof(item -> 'question_id') IS DISTINCT FROM 'string'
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
    RAISE EXCEPTION 'INVALID_ANSWERS';
  END IF;

  -- Câu vừa bị đưa vào đề Riêng hay bài tập trong lúc học sinh đang làm cũng rơi vào đây.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_answers) AS item
    WHERE item ->> 'question_id' NOT IN (
      SELECT pool.question_id FROM public.lesson_practice_pool_internal(p_theory_id) pool
    )
  ) THEN
    RAISE EXCEPTION 'PRACTICE_SET_CHANGED';
  END IF;

  WITH graded AS (
    SELECT
      question.id,
      question.question_type,
      CASE question.question_type
        WHEN 'multiple_choice' THEN EXISTS (
          SELECT 1 FROM public.answers answer
          WHERE answer.question_id = question.id
            AND answer.is_correct
            AND answer.id = item ->> 'selected_answer')
        WHEN 'true_false' THEN (
          SELECT bool_and(
            jsonb_typeof(item -> 'selected_answers' -> (answer.order_index::text)) IS NOT DISTINCT FROM 'boolean'
            AND (item -> 'selected_answers' -> (answer.order_index::text)) IS NOT DISTINCT FROM to_jsonb(answer.is_correct))
          FROM public.answers answer
          WHERE answer.question_id = question.id)
        ELSE btrim(COALESCE(item ->> 'text_answer', '')) <> '' AND EXISTS (
          SELECT 1 FROM public.answers answer
          WHERE answer.question_id = question.id
            AND answer.is_correct
            AND regexp_replace(lower(btrim(answer.content)), '\s+', '', 'g') =
                regexp_replace(lower(item ->> 'text_answer'), '\s+', '', 'g'))
      END AS is_correct
    FROM jsonb_array_elements(p_answers) AS item
    JOIN public.questions question ON question.id = item ->> 'question_id'
  )
  SELECT
    COUNT(*) FILTER (WHERE graded.is_correct),
    jsonb_agg(jsonb_build_object(
      'question_id', graded.id,
      'is_correct', COALESCE(graded.is_correct, false),
      'key', (
        SELECT jsonb_agg(jsonb_build_object(
          'id', answer.id,
          'content', answer.content,
          'order_index', answer.order_index,
          'is_correct', answer.is_correct
        ) ORDER BY answer.order_index)
        FROM public.answers answer
        WHERE answer.question_id = graded.id
          AND (graded.question_type = 'true_false' OR answer.is_correct)
      )
    ))
  INTO v_correct, v_results
  FROM graded;

  -- Giáo viên và quản trị dùng thử được nhưng không để lại kết quả.
  INSERT INTO public.lesson_practice_results AS result
    (student_id, theory_id, correct_count, total_count, finished_at)
  SELECT profile.id, p_theory_id, v_correct, v_total, now()
  FROM public.profiles profile
  WHERE profile.id = auth.uid() AND profile.role = 'student'
  ON CONFLICT (student_id, theory_id) DO UPDATE
  SET correct_count = EXCLUDED.correct_count,
      total_count = EXCLUDED.total_count,
      finished_at = EXCLUDED.finished_at;

  RETURN jsonb_build_object('correct', v_correct, 'total', v_total, 'results', v_results);
END;
$$;

REVOKE ALL ON FUNCTION public.get_lesson_practice_summary(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_lesson_practice_summary(text) TO authenticated;
REVOKE ALL ON FUNCTION public.start_lesson_practice(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.start_lesson_practice(text) TO authenticated;
REVOKE ALL ON FUNCTION public.check_lesson_practice(text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.check_lesson_practice(text, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
