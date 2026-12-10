-- 20261210_exam_public_private_rollback.sql
--
-- Hoàn tác supabase/migrations/20261210_exam_public_private.sql:
--   * Sáu hàm về đúng bản trước đó (chép nguyên văn từ repo).
--   * Hai policy cho khách về bản 20261027.
--   * Xoá hai hàm mới, thu lại quyền UPDATE (is_public).
--   * GIỮ cột exams.is_public: nó ghi lại đề nào thầy đã mở Công khai, chạy lại
--     migration là dùng lại ngay. Muốn xoá hẳn thì sau khi đã revert code:
--       ALTER TABLE public.exams DROP COLUMN is_public;
--
-- REVERT CODE TRƯỚC hoặc cùng lúc: code mới gọi student_can_open_exam và
-- UPDATE is_public, sau rollback cả hai báo lỗi quyền.
--
-- Sau rollback, quyền vào đề lại đi theo gói như trước 20261210: công tắc
-- Ôn tập / Thi thử của gói basic ở /admin/access mở MỌI đề loại đó.

BEGIN;

-- Cổng: mỗi hàm phải là bản 20261210 (hoặc đã là bản cũ, khi chạy lại).
-- Bản khác nghĩa là ai đó sửa hàm sau 20261210; rollback sẽ xoá mất bản sửa đó.
DO $gate$
DECLARE
  v_fn record;
  v_md5 text;
BEGIN
  FOR v_fn IN
    SELECT * FROM (VALUES
      ('public.can_read_exam_metadata(text)', '4a5775ebb0d168a21a888bd76c34aa25', '43dd98908bc6b5c27ee1967f43de8ab3'),
      ('public.get_exam_preparation(text)', '1c6c6e64aa8c159be360cf84e15420ec', '7d09e99b561248d3f9823bd15985f0eb'),
      ('public.start_exam_attempt(text)', 'd09c6eb81042b037f69587f6b16becd1', '2631f0cbf99c8a2920f12f370eb9e48d'),
      ('public.get_exam_attempt_questions(text)', '66719cdf441c182d3ddd7eb849e03374', 'a46ed66a2d4ffceb18a5bc5d000039ac'),
      ('public.can_write_practice_draft(text, text)', '7813ea076cb282d456903bb1819b2ac4', 'e49688b5871490de82d531764c7aa212'),
      ('public.protect_student_exam_attempt_writes()', '7b2f27343390bf408b768596e9e178c3', '1637f3597a86b26c4123653a828fe3ed')
    ) AS t(chu_ky, md5_cu, md5_moi)
  LOOP
    IF to_regprocedure(v_fn.chu_ky) IS NULL THEN
      RAISE EXCEPTION 'THIEU_HAM: %', v_fn.chu_ky;
    END IF;
    SELECT md5(translate(p.prosrc, E' \t\r\n', ''))
    INTO v_md5
    FROM pg_proc p
    WHERE p.oid = to_regprocedure(v_fn.chu_ky);
    IF v_md5 NOT IN (v_fn.md5_cu, v_fn.md5_moi) THEN
      RAISE EXCEPTION 'HAM_DA_BI_SUA_SAU_20261210: % (md5 %). Rollback sẽ xoá mất bản sửa đó; dừng.',
        v_fn.chu_ky, v_md5;
    END IF;
  END LOOP;
END;
$gate$;

-- ---------------------------------------------------------------------------
-- 1. Sáu hàm về bản cũ
-- ---------------------------------------------------------------------------

-- can_read_exam_metadata: trả về đúng bản 20260722_runtime_security_hardening.sql.
CREATE OR REPLACE FUNCTION public.can_read_exam_metadata(p_exam_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.exams exam
    JOIN public.profiles actor ON actor.id = auth.uid()
    LEFT JOIN public.classes class ON class.id = exam.class_id
    WHERE exam.id = p_exam_id
      AND (
        actor.role = 'admin'
        OR (
          actor.role = 'teacher'
          AND (
            exam.created_by = actor.id
            OR class.teacher_id = actor.id
          )
        )
        OR (
          actor.role = 'student'
          AND (
            (
              COALESCE(exam.is_published, false)
              AND exam.exam_mode IN ('simulation', 'practice')
              AND (
                exam.class_id IS NULL
                OR exam.class_id IS NOT DISTINCT FROM actor.class_id
              )
              AND public.student_has_feature(exam.exam_mode)
            )
            OR EXISTS (
              SELECT 1
              FROM public.exam_attempts attempt
              WHERE attempt.exam_id = exam.id
                AND attempt.student_id = actor.id
            )
          )
        )
      )
  );
$$;

-- get_exam_preparation: trả về đúng bản 20260803_exam_preparation_attempt_quota.sql.
CREATE OR REPLACE FUNCTION public.get_exam_preparation(p_exam_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_exam record;
  v_existing record;
  v_question_count integer;
  v_attempt_count integer;
  v_best_score numeric;
  v_effective_max integer;
  v_attempts_remaining integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT
    exam.id,
    exam.title,
    exam.description,
    exam.subject,
    exam.duration,
    exam.exam_mode,
    exam.is_published,
    exam.class_id,
    exam.max_attempts,
    exam.show_results_immediately,
    profile.role AS user_role,
    profile.class_id AS user_class_id
  INTO v_exam
  FROM public.exams exam
  JOIN public.profiles profile ON profile.id = auth.uid()
  WHERE exam.id = p_exam_id;

  IF v_exam.id IS NULL
     OR v_exam.user_role IS DISTINCT FROM 'student'
     OR v_exam.exam_mode IS DISTINCT FROM 'simulation'
     OR NOT COALESCE(v_exam.is_published, false)
     OR (
       v_exam.class_id IS NOT NULL
       AND v_exam.class_id IS DISTINCT FROM v_exam.user_class_id
     )
     OR NOT public.student_has_feature('simulation') THEN
    RAISE EXCEPTION 'EXAM_NOT_AVAILABLE' USING ERRCODE = '42501';
  END IF;

  SELECT COUNT(*)::integer
  INTO v_question_count
  FROM public.exam_questions exam_question
  WHERE exam_question.exam_id = p_exam_id;

  SELECT attempt.id, attempt.start_time
  INTO v_existing
  FROM public.exam_attempts attempt
  WHERE attempt.exam_id = p_exam_id
    AND attempt.student_id = auth.uid()
    AND attempt.status = 'in_progress'
  ORDER BY attempt.created_at DESC
  LIMIT 1;

  SELECT
    COUNT(*) FILTER (WHERE attempt.status IN ('submitted', 'graded'))::integer,
    CASE
      WHEN COALESCE(v_exam.show_results_immediately, false) THEN
        MAX(attempt.score) FILTER (
          WHERE attempt.status IN ('submitted', 'graded')
            AND attempt.grading_status = 'completed'
        )
      ELSE NULL
    END
  INTO v_attempt_count, v_best_score
  FROM public.exam_attempts attempt
  WHERE attempt.exam_id = p_exam_id
    AND attempt.student_id = auth.uid();

  -- Phản chiếu ĐÚNG logic quota trong `start_exam_attempt`:
  --   COALESCE(max_attempts, 1) > 0 AND completed_count >= max_attempts
  -- Nghĩa là NULL được coi như 1 lượt, còn 0 nghĩa là không giới hạn.
  -- Nếu hai chỗ lệch nhau, UI sẽ nói dối học sinh; sửa quota phải sửa cả hai.
  v_effective_max := COALESCE(v_exam.max_attempts, 1);

  IF v_effective_max > 0 THEN
    v_attempts_remaining := GREATEST(0, v_effective_max - COALESCE(v_attempt_count, 0));
  ELSE
    -- Không giới hạn: không có con số "còn lại" nào có nghĩa.
    v_attempts_remaining := NULL;
  END IF;

  RETURN jsonb_build_object(
    'exam', jsonb_build_object(
      'id', v_exam.id,
      'title', v_exam.title,
      'description', v_exam.description,
      'subject', v_exam.subject,
      'duration', v_exam.duration,
      'question_count', COALESCE(v_question_count, 0)
    ),
    'existing_attempt', CASE
      WHEN v_existing.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', v_existing.id,
        'start_time', v_existing.start_time
      )
    END,
    'attempt_count', COALESCE(v_attempt_count, 0),
    'best_score', v_best_score,
    -- 0 = không giới hạn lượt. Client coi hai khoá này là optional.
    'max_attempts', GREATEST(0, v_effective_max),
    'attempts_remaining', v_attempts_remaining
  );
END;
$$;

-- start_exam_attempt: trả về đúng bản 20260722_runtime_security_hardening.sql.
CREATE OR REPLACE FUNCTION public.start_exam_attempt(p_exam_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_exam record;
  v_existing public.exam_attempts%ROWTYPE;
  v_attempt_id text;
  v_next_attempt integer;
  v_completed_count integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT
    e.id,
    e.exam_mode,
    e.is_published,
    e.max_attempts,
    e.start_time,
    e.end_time,
    e.class_id,
    p.role AS user_role,
    p.class_id AS user_class_id
  INTO v_exam
  FROM public.exams e
  JOIN public.profiles p ON p.id = v_user_id
  WHERE e.id = p_exam_id;

  IF v_exam.id IS NULL OR NOT COALESCE(v_exam.is_published, false) THEN
    RAISE EXCEPTION 'EXAM_NOT_AVAILABLE' USING ERRCODE = '42501';
  END IF;
  IF v_exam.exam_mode NOT IN ('simulation', 'practice') THEN
    RAISE EXCEPTION 'UNSUPPORTED_EXAM_MODE';
  END IF;
  IF v_exam.user_role <> 'student' THEN
    RAISE EXCEPTION 'STUDENT_ROLE_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF NOT public.student_has_feature(v_exam.exam_mode) THEN
    RAISE EXCEPTION 'FEATURE_NOT_AVAILABLE' USING ERRCODE = '42501';
  END IF;
  IF v_exam.class_id IS NOT NULL
     AND v_exam.class_id IS DISTINCT FROM v_exam.user_class_id THEN
    RAISE EXCEPTION 'EXAM_NOT_ASSIGNED_TO_STUDENT_CLASS' USING ERRCODE = '42501';
  END IF;
  IF v_exam.start_time IS NOT NULL AND now() < v_exam.start_time THEN
    RAISE EXCEPTION 'EXAM_NOT_STARTED' USING ERRCODE = '42501';
  END IF;
  IF v_exam.end_time IS NOT NULL AND now() > v_exam.end_time THEN
    RAISE EXCEPTION 'EXAM_ENDED' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_exam_id), hashtext(v_user_id::text));

  SELECT ea.* INTO v_existing
  FROM public.exam_attempts ea
  WHERE ea.exam_id = p_exam_id
    AND ea.student_id = v_user_id
    AND ea.status = 'in_progress'
  ORDER BY ea.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF v_existing.id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'attempt_id', v_existing.id,
      'status', v_existing.status,
      'created', false
    );
  END IF;

  SELECT
    COALESCE(MAX(ea.attempt_number), 0) + 1,
    COUNT(*) FILTER (WHERE ea.status IN ('submitted', 'graded'))
  INTO v_next_attempt, v_completed_count
  FROM public.exam_attempts ea
  WHERE ea.exam_id = p_exam_id
    AND ea.student_id = v_user_id;

  IF v_exam.exam_mode = 'simulation'
     AND COALESCE(v_exam.max_attempts, 1) > 0
     AND v_completed_count >= v_exam.max_attempts THEN
    RAISE EXCEPTION 'MAX_ATTEMPTS_REACHED' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.exam_attempts (
    exam_id, student_id, attempt_number, start_time, status
  ) VALUES (
    p_exam_id, v_user_id, v_next_attempt, now(), 'in_progress'
  )
  RETURNING id INTO v_attempt_id;

  RETURN jsonb_build_object(
    'attempt_id', v_attempt_id,
    'status', 'in_progress',
    'created', true
  );
END;
$$;

-- get_exam_attempt_questions: trả về đúng bản 20260722_runtime_security_hardening.sql.
CREATE OR REPLACE FUNCTION public.get_exam_attempt_questions(p_attempt_id text)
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
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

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
  IF v_attempt.student_id <> auth.uid() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF v_attempt.exam_mode NOT IN ('simulation', 'practice') THEN
    RAISE EXCEPTION 'UNSUPPORTED_EXAM_MODE';
  END IF;
  IF v_attempt.status = 'in_progress'
     AND NOT public.student_has_feature(v_attempt.exam_mode) THEN
    RAISE EXCEPTION 'FEATURE_NOT_AVAILABLE' USING ERRCODE = '42501';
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

-- can_write_practice_draft: trả về đúng bản 20260722_runtime_security_hardening.sql.
CREATE OR REPLACE FUNCTION public.can_write_practice_draft(
  p_attempt_id text,
  p_question_id text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.exam_attempts attempt
    JOIN public.exams exam ON exam.id = attempt.exam_id
    JOIN public.exam_questions exam_question
      ON exam_question.exam_id = attempt.exam_id
     AND exam_question.question_id = p_question_id
    JOIN public.profiles student ON student.id = auth.uid()
    WHERE attempt.id = p_attempt_id
      AND attempt.student_id = auth.uid()
      AND attempt.status = 'in_progress'
      AND exam.exam_mode = 'practice'
      AND student.role = 'student'
      AND public.student_has_feature('practice')
      AND (
        exam.class_id IS NULL
        OR exam.class_id IS NOT DISTINCT FROM student.class_id
      )
  );
$$;

-- protect_student_exam_attempt_writes: trả về đúng bản 20260722_runtime_security_hardening.sql.
CREATE OR REPLACE FUNCTION public.protect_student_exam_attempt_writes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role text;
  v_exam_mode text;
BEGIN
  IF auth.uid() IS NOT NULL
     AND TG_OP = 'UPDATE'
     AND OLD.student_id = auth.uid()
     AND OLD.status = 'in_progress'
     AND NEW.status IN ('submitted', 'graded') THEN
    SELECT exam.exam_mode
    INTO v_exam_mode
    FROM public.exams exam
    WHERE exam.id = OLD.exam_id;
    IF NOT public.student_has_feature(v_exam_mode) THEN
      RAISE EXCEPTION 'FEATURE_NOT_AVAILABLE' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF auth.uid() IS NULL OR current_setting('app.exam_grading_trusted', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  SELECT p.role INTO v_role
  FROM public.profiles p
  WHERE p.id = auth.uid();

  IF v_role <> 'student' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.student_id IS DISTINCT FROM auth.uid()
       OR NEW.status <> 'in_progress'
       OR NEW.submit_time IS NOT NULL
       OR NEW.score IS NOT NULL
       OR COALESCE(NEW.total_questions, 0) <> 0
       OR COALESCE(NEW.correct_answers, 0) <> 0
       OR NEW.grading_status <> 'not_required'
       OR COALESCE(NEW.objective_points, 0) <> 0
       OR COALESCE(NEW.essay_points, 0) <> 0
       OR COALESCE(NEW.earned_points, 0) <> 0
       OR COALESCE(NEW.max_points, 0) <> 0
       OR COALESCE(NEW.pending_grading_count, 0) <> 0
       OR NEW.submission_hash IS NOT NULL
       OR NEW.graded_at IS NOT NULL THEN
      RAISE EXCEPTION 'DIRECT_ATTEMPT_INSERT_FORBIDDEN' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'DIRECT_ATTEMPT_DELETE_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF NEW.exam_id IS DISTINCT FROM OLD.exam_id
     OR NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.start_time IS DISTINCT FROM OLD.start_time
     OR NEW.submit_time IS DISTINCT FROM OLD.submit_time
     OR NEW.time_spent IS DISTINCT FROM OLD.time_spent
     OR NEW.attempt_number IS DISTINCT FROM OLD.attempt_number
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.score IS DISTINCT FROM OLD.score
     OR NEW.total_questions IS DISTINCT FROM OLD.total_questions
     OR NEW.correct_answers IS DISTINCT FROM OLD.correct_answers
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.ip_address IS DISTINCT FROM OLD.ip_address
     OR NEW.user_agent IS DISTINCT FROM OLD.user_agent
     OR NEW.tab_switches IS DISTINCT FROM OLD.tab_switches
     OR NEW.dev_tools_opened IS DISTINCT FROM OLD.dev_tools_opened
     OR NEW.suspicious_activities IS DISTINCT FROM OLD.suspicious_activities
     OR NEW.is_flagged IS DISTINCT FROM OLD.is_flagged
     OR NEW.flag_reason IS DISTINCT FROM OLD.flag_reason
     OR NEW.grading_status IS DISTINCT FROM OLD.grading_status
     OR NEW.objective_points IS DISTINCT FROM OLD.objective_points
     OR NEW.essay_points IS DISTINCT FROM OLD.essay_points
     OR NEW.earned_points IS DISTINCT FROM OLD.earned_points
     OR NEW.max_points IS DISTINCT FROM OLD.max_points
     OR NEW.pending_grading_count IS DISTINCT FROM OLD.pending_grading_count
     OR NEW.submission_hash IS DISTINCT FROM OLD.submission_hash
     OR NEW.graded_at IS DISTINCT FROM OLD.graded_at THEN
    RAISE EXCEPTION 'CLIENT_ATTEMPT_GRADING_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Hai policy cho khách về bản 20261027
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS anon_read_published_exam_catalog ON public.exams;
CREATE POLICY anon_read_published_exam_catalog
  ON public.exams FOR SELECT TO anon
  USING (
    COALESCE(is_published, false)
    AND exam_mode IN ('simulation', 'practice')
  );

DROP POLICY IF EXISTS anon_count_published_exam_questions ON public.exam_questions;
CREATE POLICY anon_count_published_exam_questions
  ON public.exam_questions FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1
      FROM public.exams e
      WHERE e.id = exam_questions.exam_id
        AND COALESCE(e.is_published, false)
        AND e.exam_mode IN ('simulation', 'practice')
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Hai hàm mới: policy và sáu hàm đã thôi gọi chúng
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.exam_in_public_catalog(text);
DROP FUNCTION IF EXISTS public.student_can_open_exam(boolean);

-- ---------------------------------------------------------------------------
-- 4. Quyền cột (cột vẫn còn, xem đầu file)
-- ---------------------------------------------------------------------------
DO $revoke$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'exams'
      AND column_name = 'is_public'
  ) THEN
    REVOKE UPDATE (is_public) ON TABLE public.exams FROM authenticated;
  END IF;
END;
$revoke$;

-- ---------------------------------------------------------------------------
-- 5. Tự kiểm trước COMMIT
-- ---------------------------------------------------------------------------
DO $self_check$
DECLARE
  v_fn record;
  v_md5 text;
BEGIN
  FOR v_fn IN
    SELECT * FROM (VALUES
      ('public.can_read_exam_metadata(text)', '4a5775ebb0d168a21a888bd76c34aa25', '43dd98908bc6b5c27ee1967f43de8ab3'),
      ('public.get_exam_preparation(text)', '1c6c6e64aa8c159be360cf84e15420ec', '7d09e99b561248d3f9823bd15985f0eb'),
      ('public.start_exam_attempt(text)', 'd09c6eb81042b037f69587f6b16becd1', '2631f0cbf99c8a2920f12f370eb9e48d'),
      ('public.get_exam_attempt_questions(text)', '66719cdf441c182d3ddd7eb849e03374', 'a46ed66a2d4ffceb18a5bc5d000039ac'),
      ('public.can_write_practice_draft(text, text)', '7813ea076cb282d456903bb1819b2ac4', 'e49688b5871490de82d531764c7aa212'),
      ('public.protect_student_exam_attempt_writes()', '7b2f27343390bf408b768596e9e178c3', '1637f3597a86b26c4123653a828fe3ed')
    ) AS t(chu_ky, md5_cu, md5_moi)
  LOOP
    SELECT md5(translate(p.prosrc, E' \t\r\n', ''))
    INTO v_md5
    FROM pg_proc p
    WHERE p.oid = to_regprocedure(v_fn.chu_ky);
    IF v_md5 IS DISTINCT FROM v_fn.md5_cu THEN
      RAISE EXCEPTION 'TU_KIEM: % chưa về bản cũ (md5 %)', v_fn.chu_ky, v_md5;
    END IF;
  END LOOP;

  IF to_regprocedure('public.student_can_open_exam(boolean)') IS NOT NULL
     OR to_regprocedure('public.exam_in_public_catalog(text)') IS NOT NULL THEN
    RAISE EXCEPTION 'TU_KIEM: hai hàm mới vẫn còn';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename IN ('exams', 'exam_questions')
      AND policyname IN ('anon_read_published_exam_catalog', 'anon_count_published_exam_questions')
      AND (roles <> '{anon}'::name[] OR qual LIKE '%is_public%' OR qual NOT LIKE '%is_published%')
  ) OR (
    SELECT COUNT(*) FROM pg_policies
    WHERE schemaname = 'public'
      AND policyname IN ('anon_read_published_exam_catalog', 'anon_count_published_exam_questions')
  ) <> 2 THEN
    RAISE EXCEPTION 'TU_KIEM: hai policy cho khách chưa về bản 20261027';
  END IF;
END;
$self_check$;

COMMIT;
