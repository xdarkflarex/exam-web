-- 20261222_homework_essay_rollback.sql
--
-- Gỡ tự luận khỏi bài tập về nhà.
--
-- FILE NÀY TỪ CHỐI CHẠY KHI ĐÃ CÓ BÀI LÀM TỰ LUẬN hoặc đã có câu tự luận gắn vào
-- bài tập: hoàn tác lúc đó là xoá bài làm và lời phê của học sinh. Muốn ngừng dùng
-- mà giữ dữ liệu thì chỉ cần thôi tạo bài tập tự luận mới; không cần hoàn tác.
-- Tệp ảnh trên Storage (thư mục `homework/`) không bị đụng tới.
--
-- Gộp lại code cũ TRƯỚC rồi mới chạy file này.

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.homework_answers WHERE question_type = 'essay')
     OR EXISTS (SELECT 1 FROM public.homework_answer_uploads) THEN
    RAISE EXCEPTION 'HOAN_TAC: đã có bài làm tự luận, dừng để không mất dữ liệu học sinh';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.homework_questions hq
    JOIN public.questions q ON q.id = hq.question_id
    WHERE q.question_type = 'essay'
  ) THEN
    RAISE EXCEPTION 'HOAN_TAC: còn bài tập chứa câu tự luận, xoá các bài tập đó trước';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.can_attach_question_to_homework(
  p_homework_id text,
  p_question_id text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.can_edit_homework_question_links(p_homework_id)
    AND EXISTS (
      SELECT 1
      FROM public.profiles actor
      JOIN public.questions question ON question.id = p_question_id
      WHERE actor.id = auth.uid()
        AND question.question_type IN ('multiple_choice', 'true_false', 'short_answer')
        AND (
          actor.role = 'admin'
          OR (
            actor.role = 'teacher'
            AND question.created_by = actor.id
          )
        )
    );
$$;
REVOKE ALL ON FUNCTION public.can_attach_question_to_homework(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_attach_question_to_homework(text, text) TO authenticated;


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


CREATE OR REPLACE FUNCTION public.submit_homework_attempt(p_attempt_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_attempt record;
  v_total integer;
  v_answered integer;
  v_correct integer;
  v_earned_points numeric;
  v_max_points numeric;
  v_score numeric;
  /* Bài có đoạn kiểm tra hay không. Đây là công tắc giữ tương thích ngược: bài
     cũ (toàn 'practice') cho `false` và công thức điểm chạy y như trước. */
  v_has_test boolean;
BEGIN
  PERFORM set_config('app.homework_grading_trusted', 'off', true);
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT hta.id, hta.assignment_id, hta.student_id, hta.status, hwa.homework_id, hta.score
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
  IF v_attempt.status IN ('submitted', 'graded') THEN
    RETURN jsonb_build_object(
      'attempt_id', p_attempt_id,
      'status', v_attempt.status,
      'score', v_attempt.score,
      'idempotent', true
    );
  END IF;
  IF v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'INVALID_HOMEWORK_ATTEMPT_STATUS';
  END IF;
  IF NOT public.can_work_on_homework_assignment(v_attempt.assignment_id) THEN
    RAISE EXCEPTION 'HOMEWORK_NOT_ACTIVE' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.homework_questions hq
    WHERE hq.homework_id = v_attempt.homework_id
      AND hq.phase = 'test'
  ) INTO v_has_test;

  /* v_total/v_answered/v_correct đếm TOÀN BỘ câu — đó là phép kiểm "đã làm hết"
     và là số liệu tiến độ hiện cho giáo viên.
     v_earned_points/v_max_points thì chỉ lấy đoạn kiểm tra khi bài có đoạn đó:
     điểm là điểm của bài kiểm tra, không phải điểm của phần luyện. */
  SELECT
    COUNT(*),
    COUNT(hwa.id) FILTER (WHERE hwa.shown_feedback),
    COUNT(hwa.id) FILTER (WHERE hwa.shown_feedback AND hwa.is_correct),
    COALESCE(SUM(hwa.score) FILTER (
      WHERE hwa.shown_feedback AND (NOT v_has_test OR hq.phase = 'test')
    ), 0),
    COALESCE(SUM(hq.score) FILTER (
      WHERE NOT v_has_test OR hq.phase = 'test'
    ), 0)
  INTO v_total, v_answered, v_correct, v_earned_points, v_max_points
  FROM public.homework_questions hq
  LEFT JOIN public.homework_answers hwa
    ON hwa.attempt_id = p_attempt_id
   AND hwa.question_id = hq.question_id
  WHERE hq.homework_id = v_attempt.homework_id;

  IF v_total = 0 THEN
    RAISE EXCEPTION 'HOMEWORK_HAS_NO_QUESTIONS';
  END IF;
  IF v_answered <> v_total THEN
    RAISE EXCEPTION 'HOMEWORK_INCOMPLETE';
  END IF;

  IF v_max_points <= 0 THEN
    RAISE EXCEPTION 'INVALID_HOMEWORK_QUESTION_SCORE';
  END IF;
  v_score := round(v_earned_points / v_max_points * 10, 2);
  PERFORM set_config('app.homework_grading_trusted', 'on', true);

  UPDATE public.homework_attempts
  SET
    status = 'submitted',
    submitted_at = now(),
    total_questions = v_total,
    answered_questions = v_answered,
    correct_answers = v_correct,
    score = v_score,
    updated_at = now()
  WHERE id = p_attempt_id;

  PERFORM set_config('app.homework_grading_trusted', 'off', true);

  RETURN jsonb_build_object(
    'attempt_id', p_attempt_id,
    'status', 'submitted',
    'score', v_score,
    'idempotent', false
  );
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.homework_grading_trusted', 'off', true);
  RAISE;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_homework_attempt(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_homework_attempt(text) TO authenticated;


DROP POLICY homework_uploads_student_read ON storage.objects;
DROP FUNCTION public.homework_upload_is_owner(text);
DROP FUNCTION public.grade_homework_essay(text, text, numeric, text);
DROP FUNCTION public.get_my_homework_essay_progress();
DROP FUNCTION public.save_homework_essay_answer(text, text, text);
DROP FUNCTION public.create_homework_essay_upload(text, text, text, integer);
DROP FUNCTION public.confirm_homework_essay_upload(uuid);
DROP FUNCTION public.delete_homework_essay_upload(uuid);
DROP FUNCTION public.homework_essay_sync_internal(text, text, boolean, text);
DROP FUNCTION public.homework_attempt_totals_internal(text);
DROP FUNCTION public.homework_essay_has_content_internal(text, text, text);
DROP FUNCTION public.homework_essay_gate_internal(text, text);
DROP TABLE public.homework_answer_uploads;

DROP INDEX public.homework_answers_pending_essay_idx;
ALTER TABLE public.homework_answers
  DROP CONSTRAINT homework_answers_graded_has_score_check,
  DROP CONSTRAINT homework_answers_essay_grading_check,
  DROP CONSTRAINT homework_answers_grading_status_check,
  DROP CONSTRAINT homework_answers_question_type_check,
  DROP COLUMN grading_status,
  DROP COLUMN teacher_feedback,
  DROP COLUMN graded_by,
  DROP COLUMN graded_at;
ALTER TABLE public.homework_answers
  ADD CONSTRAINT homework_answers_question_type_check
  CHECK (question_type IN ('multiple_choice', 'true_false', 'short_answer'));

COMMIT;

NOTIFY pgrst, 'reload schema';
