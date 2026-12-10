-- 20261210_exam_public_private.sql
--
-- Công tắc Công khai / Riêng cho từng đề. Thầy chốt ngày 2026-12-10:
--   * Đề mang tên trường: Công khai, để quảng bá.
--   * Đề thầy tự soạn từ ngân hàng câu hỏi: Riêng, chỉ học sinh của thầy.
--
-- TRƯỚC MIGRATION, quyền vào đề đi theo GÓI chứ không theo đề. Gói full làm
-- được mọi đề đã xuất bản. Gói basic (mọi tài khoản tự đăng ký) làm theo công
-- tắc Ôn tập / Thi thử ở /admin/access, và bật một công tắc là mở MỌI đề loại
-- đó, kể cả đề tự soạn.
--
-- SAU MIGRATION (chỉ đổi với học sinh; admin và giáo viên giữ nguyên):
--   * Cột mới exams.is_public, mặc định false: MỌI đề đang có thành Riêng.
--   * Đề Riêng: chỉ học sinh gói full mở, làm, nộp được.
--   * Đề Công khai: mọi học sinh có tài khoản, KHÔNG phụ thuộc gói.
--   * Đề gắn lớp (class_id) vẫn chỉ cho lớp đó, độc lập với công tắc này.
--   * Khách chưa đăng nhập: danh mục trang chủ chỉ còn đề Công khai.
--   * Công tắc Ôn tập / Thi thử ở /admin/access thôi mở hay khoá đề. Nó chỉ
--     còn quyết định mục đó có hiện trong menu của gói basic không, và bảng
--     xếp hạng (get_simulation_leaderboard không đổi).
--   * Bài tập về nhà (homework_*) không đổi.
--   * Bài đã làm vẫn xem lại được: nhánh "đã có lượt làm" của
--     can_read_exam_metadata giữ nguyên.
--
-- AI MẤT QUYỀN NGAY KHI CHẠY: học sinh gói basic mất mọi đề, kể cả đề ôn tập,
-- cho tới khi thầy mở Công khai. Ảnh chụp 3 của preflight liệt kê ai đang làm
-- dở; bài đang làm dở trên đề Riêng sẽ không nộp được.
--
-- CHẠY THEO THỨ TỰ: preflight → file này → postflight → push code. Code mới
-- đọc cột is_public, nên push trước migration là trang quản trị đề lỗi.
-- HOÀN TÁC: supabase/rollback/20261210_exam_public_private_rollback.sql
-- (đưa sáu hàm và hai policy về bản cũ, GIỮ cột is_public).
--
-- SÁU HÀM ĐƯỢC ĐỊNH NGHĨA LẠI bằng cách chép NGUYÊN VĂN bản mới nhất trong
-- repo rồi chỉ sửa chỗ gọi student_has_feature (cùng cột is_public cần đọc).
-- Cổng ở bước 0 so dấu vân tay thân hàm với bản repo: database đang có bản
-- khác (ai đó sửa tay trên Primary) thì dừng, không ghi đè.
-- Dấu vân tay = md5(translate(prosrc, E' \t\r\n', '')): bỏ dấu cách, tab,
-- CR, LF để không phụ thuộc kiểu xuống dòng của máy đã chạy migration cũ.

BEGIN;

-- ---------------------------------------------------------------------------
-- 0. Cổng
-- ---------------------------------------------------------------------------
DO $gate$
DECLARE
  v_fn record;
  v_md5 text;
BEGIN
  IF to_regclass('public.exams') IS NULL THEN
    RAISE EXCEPTION 'THIEU_BANG: public.exams';
  END IF;
  IF to_regclass('public.exam_questions') IS NULL THEN
    RAISE EXCEPTION 'THIEU_BANG: public.exam_questions';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'access_tier'
  ) THEN
    RAISE EXCEPTION 'THIEU_COT: public.profiles.access_tier';
  END IF;
  IF to_regprocedure('public.student_has_feature(text)') IS NULL THEN
    RAISE EXCEPTION 'THIEU_HAM: public.student_has_feature(text)';
  END IF;

  -- File này viết lại hai policy của 20261027: nó phải chạy rồi.
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'exams'
      AND policyname = 'anon_read_published_exam_catalog'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'exam_questions'
      AND policyname = 'anon_count_published_exam_questions'
  ) THEN
    RAISE EXCEPTION 'THIEU_POLICY: chưa chạy 20261027_landing_exam_catalog.sql';
  END IF;

  -- Chạy lại: cột đã có thì phải đúng kiểu, không thì dừng.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'exams'
      AND column_name = 'is_public'
      AND (data_type <> 'boolean' OR is_nullable <> 'NO')
  ) THEN
    RAISE EXCEPTION 'COT_SAI_KIEU: exams.is_public đã có nhưng không phải boolean NOT NULL';
  END IF;

  -- Mỗi hàm phải là bản repo (md5_cu) hoặc bản của chính file này (md5_moi,
  -- khi chạy lại).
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
      RAISE EXCEPTION 'HAM_KHAC_BAN_REPO: % (md5 %). Database đang có bản khác repo; dừng để không ghi đè. Xem ảnh chụp 1 của preflight.',
        v_fn.chu_ky, v_md5;
    END IF;
  END LOOP;
END;
$gate$;

-- ---------------------------------------------------------------------------
-- 1. Cột
-- ---------------------------------------------------------------------------
-- Mặc định là hằng số nên Postgres 11+ thêm cột mà không viết lại bảng.
ALTER TABLE public.exams
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.exams.is_public IS
  'true = Công khai: mọi học sinh có tài khoản làm được, không phụ thuộc gói; khách thấy trong danh mục trang chủ. false (mặc định) = Riêng: chỉ học sinh gói full. class_id vẫn chặn riêng. Xem 20261210_exam_public_private.sql.';

-- ---------------------------------------------------------------------------
-- 2. Hai hàm mới
-- ---------------------------------------------------------------------------
-- Cổng học sinh. Trả đúng/sai cho CHÍNH người gọi; tham số là cờ của đề mà
-- nơi gọi đã đọc. Không phải học sinh → false, y như student_has_feature:
-- mọi chỗ gọi đều nằm trong nhánh của học sinh, admin và giáo viên đi nhánh
-- riêng. access_tier NULL tính như basic, cũng y như student_has_feature.
-- Trang chuẩn bị gọi student_can_open_exam(false) để biết vì sao học sinh
-- không mở được đề, nên authenticated được gọi.
CREATE OR REPLACE FUNCTION public.student_can_open_exam(p_is_public boolean)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles profile
    WHERE profile.id = auth.uid()
      AND profile.role = 'student'
      AND (
        COALESCE(p_is_public, false)
        OR profile.access_tier = 'full'
      )
  );
$$;

REVOKE ALL ON FUNCTION public.student_can_open_exam(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_can_open_exam(boolean) TO authenticated;

-- Danh mục cho khách, dùng trong policy của exam_questions. Bọc thành hàm vì
-- policy không được EXISTS sang bảng khác (AGENTS.md, mục RLS): bản 20261027
-- dựa vào RLS của exams nhìn từ anon.
CREATE OR REPLACE FUNCTION public.exam_in_public_catalog(p_exam_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.exams exam
    WHERE exam.id = p_exam_id
      AND COALESCE(exam.is_published, false)
      AND exam.exam_mode IN ('simulation', 'practice')
      AND exam.is_public
  );
$$;

REVOKE ALL ON FUNCTION public.exam_in_public_catalog(text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.exam_in_public_catalog(text) TO anon;

-- ---------------------------------------------------------------------------
-- 3. Sáu hàm cũ: thay cổng gói bằng cổng Công khai / Riêng
-- ---------------------------------------------------------------------------
-- CREATE OR REPLACE giữ nguyên quyền EXECUTE đã cấp cho từng hàm.

-- can_read_exam_metadata: bản 20260722_runtime_security_hardening.sql, đổi đúng 1 chỗ.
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
              -- 20261210: đề riêng chỉ gói full; đề công khai mọi học sinh.
              AND public.student_can_open_exam(exam.is_public)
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

-- get_exam_preparation: bản 20260803_exam_preparation_attempt_quota.sql, đổi đúng 2 chỗ.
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
    exam.is_public,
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
     -- 20261210: thay cổng gói-theo-loại-đề bằng cổng công khai/riêng.
     OR NOT public.student_can_open_exam(v_exam.is_public) THEN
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

-- start_exam_attempt: bản 20260722_runtime_security_hardening.sql, đổi đúng 2 chỗ.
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
    e.is_public,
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
  -- 20261210: đề riêng chỉ gói full; đề công khai mọi học sinh.
  IF NOT public.student_can_open_exam(v_exam.is_public) THEN
    RAISE EXCEPTION 'EXAM_PRIVATE' USING ERRCODE = '42501';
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

-- get_exam_attempt_questions: bản 20260722_runtime_security_hardening.sql, đổi đúng 2 chỗ.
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

-- can_write_practice_draft: bản 20260722_runtime_security_hardening.sql, đổi đúng 1 chỗ.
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
      AND public.student_can_open_exam(exam.is_public)
      AND (
        exam.class_id IS NULL
        OR exam.class_id IS NOT DISTINCT FROM student.class_id
      )
  );
$$;

-- protect_student_exam_attempt_writes: bản 20260722_runtime_security_hardening.sql, đổi đúng 3 chỗ.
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

-- ---------------------------------------------------------------------------
-- 4. Danh mục cho khách: chỉ đề Công khai
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS anon_read_published_exam_catalog ON public.exams;
CREATE POLICY anon_read_published_exam_catalog
  ON public.exams FOR SELECT TO anon
  USING (
    COALESCE(is_published, false)
    AND exam_mode IN ('simulation', 'practice')
    AND is_public
  );

DROP POLICY IF EXISTS anon_count_published_exam_questions ON public.exam_questions;
CREATE POLICY anon_count_published_exam_questions
  ON public.exam_questions FOR SELECT TO anon
  USING (public.exam_in_public_catalog(exam_id));

-- ---------------------------------------------------------------------------
-- 5. Quyền sửa cột
-- ---------------------------------------------------------------------------
-- UPDATE trên exams cấp THEO CỘT (20260722, 20260909). Thiếu cột này thì cả
-- câu UPDATE chứa nó bị từ chối. Ai được đổi vẫn do RLS quyết định: admin
-- (admins_manage_exams) và giáo viên trong phạm vi (teachers_update_scoped_exams).
GRANT UPDATE (is_public) ON TABLE public.exams TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Tự kiểm trước COMMIT. Raise là rollback trọn vẹn, chạy lại được.
-- ---------------------------------------------------------------------------
DO $self_check$
DECLARE
  v_fn record;
  v_md5 text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'exams'
      AND column_name = 'is_public' AND data_type = 'boolean'
      AND is_nullable = 'NO' AND column_default = 'false'
  ) THEN
    RAISE EXCEPTION 'TU_KIEM: cột exams.is_public sai kiểu hoặc sai mặc định';
  END IF;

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
    IF v_md5 IS DISTINCT FROM v_fn.md5_moi THEN
      RAISE EXCEPTION 'TU_KIEM: % chưa phải bản mới (md5 %)', v_fn.chu_ky, v_md5;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid IN (
      to_regprocedure('public.student_can_open_exam(boolean)'),
      to_regprocedure('public.exam_in_public_catalog(text)')
    )
      AND (NOT p.prosecdef
        OR NOT COALESCE(p.proconfig, '{}') @> ARRAY['search_path=public, pg_temp'])
  ) OR to_regprocedure('public.student_can_open_exam(boolean)') IS NULL
    OR to_regprocedure('public.exam_in_public_catalog(text)') IS NULL THEN
    RAISE EXCEPTION 'TU_KIEM: hai hàm mới thiếu SECURITY DEFINER hoặc search_path';
  END IF;

  IF has_function_privilege('anon', 'public.student_can_open_exam(boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'TU_KIEM: anon gọi được student_can_open_exam';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.student_can_open_exam(boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'TU_KIEM: authenticated không gọi được student_can_open_exam';
  END IF;
  IF NOT has_function_privilege('anon', 'public.exam_in_public_catalog(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'TU_KIEM: anon không gọi được exam_in_public_catalog, danh mục trang chủ sẽ hỏng';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'exams'
      AND policyname = 'anon_read_published_exam_catalog'
      AND cmd = 'SELECT' AND roles = '{anon}'::name[]
      AND qual LIKE '%is_published%' AND qual LIKE '%is_public%'
  ) THEN
    RAISE EXCEPTION 'TU_KIEM: policy anon_read_published_exam_catalog sai';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'exam_questions'
      AND policyname = 'anon_count_published_exam_questions'
      AND cmd = 'SELECT' AND roles = '{anon}'::name[]
      AND qual LIKE '%exam_in_public_catalog%'
  ) THEN
    RAISE EXCEPTION 'TU_KIEM: policy anon_count_published_exam_questions sai';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename IN ('exams', 'exam_questions')
      AND roles = '{public}'::name[]
  ) THEN
    RAISE EXCEPTION 'TU_KIEM: có policy TO public trên exams/exam_questions';
  END IF;

  IF NOT has_column_privilege('authenticated', 'public.exams', 'is_public', 'UPDATE') THEN
    RAISE EXCEPTION 'TU_KIEM: authenticated chưa được UPDATE is_public';
  END IF;
  IF has_column_privilege('anon', 'public.exams', 'is_public', 'UPDATE') THEN
    RAISE EXCEPTION 'TU_KIEM: anon UPDATE được is_public';
  END IF;
END;
$self_check$;

COMMIT;

-- ---------------------------------------------------------------------------
-- SAU KHI CHẠY: thử thật bằng anon key. Postflight đọc catalog, không chứng
-- minh được RLS (AGENTS.md, mục RLS). Lệnh và cách đọc kết quả ở
-- docs/RUNBOOK.md, mục "Đề Công khai / Riêng (20261210)".
-- ---------------------------------------------------------------------------
