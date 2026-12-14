-- 20261213_guest_exam_links_rollback.sql
--
-- Hoàn tác supabase/migrations/20261213_guest_exam_links.sql.
--   * Đưa bốn hàm về NGUYÊN VĂN bản trước (20260722 / 20261210).
--   * Xoá mọi RPC và hàm phụ mới.
--   * GIỮ cột profiles.is_guest và hai bảng guest_exam_links, guest_ai_usage:
--     xoá là mất danh sách link và bài của khách. Không còn hàm nào ghi hay đọc
--     chúng; client vẫn không có quyền ghi.
--
-- HẬU QUẢ: khách đang làm dở bài trên đề Riêng sẽ không nộp được. Link /l trả
-- lỗi cho tới khi rút code (revert PR) — rút code TRƯỚC rồi mới chạy file này.

BEGIN;

SET LOCAL lock_timeout = '5s';

DO $gate$
DECLARE
  v_fn record;
  v_md5 text;
BEGIN
  FOR v_fn IN
    SELECT * FROM (VALUES
      ('public.protect_profile_security_fields()', '41b72d6e66573c03f6209bfb5330120b', '004a2448b74d34cd26e7e9910abeedf4'),
      ('public.get_simulation_leaderboard(text, timestamp with time zone)', 'e0bd7529bd63019268723881640c2d8c', '9c63342a2dcbb4a399fc84c4c410c582'),
      ('public.get_exam_attempt_questions(text)', 'a46ed66a2d4ffceb18a5bc5d000039ac', '7df3e40024bb43f3a61d083589ad0f3c'),
      ('public.protect_student_exam_attempt_writes()', '1637f3597a86b26c4123653a828fe3ed', '0b8d838c0ef113aa1689cf565438d25a')
    ) AS t(chu_ky, md5_cu, md5_moi)
  LOOP
    SELECT md5(translate(p.prosrc, E' \t\r\n', ''))
    INTO v_md5
    FROM pg_proc p
    WHERE p.oid = to_regprocedure(v_fn.chu_ky);
    IF v_md5 IS NULL OR v_md5 NOT IN (v_fn.md5_cu, v_fn.md5_moi) THEN
      RAISE EXCEPTION 'HAM_KHAC_BAN_REPO: % (md5 %). Dừng để không ghi đè bản sửa tay.',
        v_fn.chu_ky, v_md5;
    END IF;
  END LOOP;
END;
$gate$;

-- Bản 20260722_runtime_security_hardening.sql, nguyên văn.
CREATE OR REPLACE FUNCTION public.protect_profile_security_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT profile.role
  INTO v_actor_role
  FROM public.profiles profile
  WHERE profile.id = auth.uid();

  IF TG_OP = 'INSERT' THEN
    IF v_actor_role = 'admin' THEN
      RETURN NEW;
    END IF;
    IF NEW.id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'PROFILE_INSERT_FORBIDDEN' USING ERRCODE = '42501';
    END IF;
    NEW.role := 'student';
    NEW.access_tier := 'basic';
    NEW.class_id := NULL;
    SELECT auth_user.email INTO NEW.email
    FROM auth.users auth_user
    WHERE auth_user.id = auth.uid();
    NEW.must_change_password := false;
    NEW.source_enrollment_id := NULL;
    NEW.created_at := now();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF v_actor_role = 'admin' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;
  IF OLD.id IS DISTINCT FROM auth.uid() OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'PROFILE_UPDATE_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.access_tier IS DISTINCT FROM OLD.access_tier
     OR NEW.class_id IS DISTINCT FROM OLD.class_id
     OR NEW.grade IS DISTINCT FROM OLD.grade
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.source_enrollment_id IS DISTINCT FROM OLD.source_enrollment_id
     OR NEW.must_change_password IS DISTINCT FROM OLD.must_change_password THEN
    RAISE EXCEPTION 'PROFILE_SECURITY_FIELD_UPDATE_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- Bản 20260722_runtime_security_hardening.sql, nguyên văn.
CREATE OR REPLACE FUNCTION public.get_simulation_leaderboard(
  p_exam_id text DEFAULT NULL,
  p_since timestamptz DEFAULT NULL
)
RETURNS TABLE (
  student_key text,
  student_name text,
  avg_score numeric,
  total_attempts bigint,
  best_score numeric,
  is_current_user boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT profile.role, profile.class_id
  INTO v_actor
  FROM public.profiles profile
  WHERE profile.id = auth.uid();

  IF v_actor.role IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF v_actor.role = 'student'
     AND NOT public.student_has_feature('simulation') THEN
    RAISE EXCEPTION 'FEATURE_NOT_AVAILABLE' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    md5(ea.student_id::text) AS student_key,
    COALESCE(NULLIF(btrim(p.full_name), ''), 'Học sinh') AS student_name,
    AVG(ea.score)::numeric AS avg_score,
    COUNT(*)::bigint AS total_attempts,
    MAX(ea.score)::numeric AS best_score,
    bool_or(ea.student_id = auth.uid()) AS is_current_user
  FROM public.exam_attempts ea
  JOIN public.exams e ON e.id = ea.exam_id
  JOIN public.profiles p ON p.id = ea.student_id
  WHERE e.exam_mode = 'simulation'
    AND COALESCE(e.is_published, false)
    AND ea.status IN ('submitted', 'graded')
    AND ea.grading_status = 'completed'
    AND COALESCE(e.show_results_immediately, false)
    AND ea.score IS NOT NULL
    AND (p_exam_id IS NULL OR ea.exam_id = p_exam_id)
    AND (p_since IS NULL OR ea.created_at >= p_since)
    AND (
      v_actor.role = 'admin'
      OR (
        v_actor.role = 'teacher'
        AND public.can_manage_exam(e.id)
      )
      OR (
        v_actor.role = 'student'
        AND (e.class_id IS NULL OR e.class_id IS NOT DISTINCT FROM v_actor.class_id)
        AND p.class_id IS NOT DISTINCT FROM v_actor.class_id
      )
    )
  GROUP BY ea.student_id, p.full_name;
END;
$$;

-- Bản 20261210_exam_public_private.sql, nguyên văn.
CREATE OR REPLACE FUNCTION public.protect_student_exam_attempt_writes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role text;
  v_exam_mode text;
  v_is_public boolean;
BEGIN
  IF auth.uid() IS NOT NULL
     AND TG_OP = 'UPDATE'
     AND OLD.student_id = auth.uid()
     AND OLD.status = 'in_progress'
     AND NEW.status IN ('submitted', 'graded') THEN
    SELECT exam.exam_mode, exam.is_public
    INTO v_exam_mode, v_is_public
    FROM public.exams exam
    WHERE exam.id = OLD.exam_id;
    -- 20261210: đề thi thử/ôn tập theo công khai/riêng; chế độ khác (dữ liệu cũ) giữ cổng gói.
    IF v_exam_mode IN ('simulation', 'practice') THEN
      IF NOT public.student_can_open_exam(v_is_public) THEN
        RAISE EXCEPTION 'EXAM_PRIVATE' USING ERRCODE = '42501';
      END IF;
    ELSIF NOT public.student_has_feature(v_exam_mode) THEN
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

-- Bản 20261210_exam_public_private.sql, nguyên văn.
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
  IF v_attempt.student_id <> auth.uid() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF v_attempt.exam_mode NOT IN ('simulation', 'practice') THEN
    RAISE EXCEPTION 'UNSUPPORTED_EXAM_MODE';
  END IF;
  IF v_attempt.status = 'in_progress'
     AND NOT public.student_can_open_exam(v_attempt.is_public) THEN
    RAISE EXCEPTION 'EXAM_PRIVATE' USING ERRCODE = '42501';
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

DROP FUNCTION IF EXISTS public.guest_uploads_due_for_purge(integer);
DROP FUNCTION IF EXISTS public.guest_ai_claim_slot(text, text, integer, integer, integer);
DROP FUNCTION IF EXISTS public.get_guest_link_result(text);
DROP FUNCTION IF EXISTS public.start_self_guest_attempt(text, text);
DROP FUNCTION IF EXISTS public.claim_guest_link(text, text);
DROP FUNCTION IF EXISTS public.get_guest_link_state(text);
DROP FUNCTION IF EXISTS public.revoke_guest_exam_link(uuid);
DROP FUNCTION IF EXISTS public.create_guest_exam_link(text, text, integer);
DROP FUNCTION IF EXISTS public.exam_attempt_bundle_internal(text);
DROP FUNCTION IF EXISTS public.ensure_guest_profile_internal(text);
DROP FUNCTION IF EXISTS public.guest_link_grants_attempt(text);
DROP FUNCTION IF EXISTS public.current_session_is_anonymous();

DO $self_check$
DECLARE
  v_fn record;
  v_md5 text;
BEGIN
  FOR v_fn IN
    SELECT * FROM (VALUES
      ('public.protect_profile_security_fields()', '41b72d6e66573c03f6209bfb5330120b', '004a2448b74d34cd26e7e9910abeedf4'),
      ('public.get_simulation_leaderboard(text, timestamp with time zone)', 'e0bd7529bd63019268723881640c2d8c', '9c63342a2dcbb4a399fc84c4c410c582'),
      ('public.get_exam_attempt_questions(text)', 'a46ed66a2d4ffceb18a5bc5d000039ac', '7df3e40024bb43f3a61d083589ad0f3c'),
      ('public.protect_student_exam_attempt_writes()', '1637f3597a86b26c4123653a828fe3ed', '0b8d838c0ef113aa1689cf565438d25a')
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
END;
$self_check$;

COMMIT;
