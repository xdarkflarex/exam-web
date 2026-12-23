-- 20261225_attempt_mode.sql
--
-- GỘP THI THỬ VÀ ÔN TẬP: HỌC SINH CHỌN CHẾ ĐỘ TRƯỚC KHI VÀO ĐỀ.
--
-- VÌ SAO. Trước file này chế độ gắn cứng vào đề (`exams.exam_mode`): một đề hoặc để thi
-- thử, hoặc để ôn tập, và hai loại nằm ở hai trang. Chủ dự án chốt ngày 2026-12-23: một
-- danh sách đề, bấm vào đề rồi mới chọn Thi thử (có giờ) hay Ôn tập (không giờ).
--
-- LUẬT
--   1. Chế độ nằm ở TỪNG LƯỢT: `exam_attempts.attempt_mode`. `exams.exam_mode` còn lại
--      một nghĩa: LOẠI ĐỀ. Đề `simulation` làm được cả hai chế độ. Đề `practice` (đề tự
--      soạn, gói `full`) chỉ ôn tập, không giới hạn lượt, vẫn không bao giờ Công khai.
--   2. Đề `simulation` chỉ mở Ôn tập khi đề cho xem kết quả VÀ xem lại ngay sau khi nộp,
--      và không đặt lịch mở/đóng. Thiếu điều kiện này thì Ôn tập là lối lấy đáp án của
--      một bài thi mà giáo viên đang giấu. Xem `available_attempt_modes()`.
--   3. Giới hạn lượt (`max_attempts`) tính CHUNG hai chế độ. Mỗi đề một lượt đang mở.
--   4. Bảng xếp hạng chỉ tính lượt Thi thử nộp đầu tiên của mỗi đề.
--   5. Câu tự luận trong Ôn tập: không lưu bài, không nhận ảnh, không chấm, không gọi
--      AI. Nộp xong hiện lời giải để tự đối chiếu; điểm chỉ tính phần còn lại.
--   6. Khách không có tài khoản chỉ được Thi thử.
--
-- KHÔNG ĐỔI: `exams`, câu hỏi, điểm và trạng thái của mọi lượt đã có; quyền mở đề
-- Công khai/Riêng; điều kiện công bố đáp án.
--
-- THỨ TỰ: chạy file này TRƯỚC khi gộp code. Code cũ gọi `start_exam_attempt` một tham
-- số và vẫn chạy như cũ (nhận chế độ gốc của đề); code mới cần cột `attempt_mode`.
--
-- Trước: supabase/preflight/20261225_attempt_mode_preflight.sql
-- Sau:   supabase/preflight/20261225_attempt_mode_postflight.sql
-- HOÀN TÁC: supabase/rollback/20261225_attempt_mode_rollback.sql

BEGIN;

-- Thêm cột cần khoá bảng trong chốc lát. Không lấy được khoá thì dừng, đừng xếp hàng
-- chặn học sinh đang nộp bài.
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  v_bad text;
BEGIN
  SELECT string_agg(t.sig || ' = ' || COALESCE(md5(translate(p.prosrc, E' \t\r\n', '')), 'THIẾU'), '; ')
  INTO v_bad
  FROM (VALUES
    ('public.start_exam_attempt(text)',                                     '2631f0cbf99c8a2920f12f370eb9e48d'),
    ('public.get_exam_preparation(text)',                                   '7d09e99b561248d3f9823bd15985f0eb'),
    ('public.claim_guest_link(text, text)',                                 'fd8e628c674de7ea2f5ead4bcb3f91f4'),
    ('public.exam_attempt_bundle_internal(text)',                           '2020b0df289380ad05c44b76743d78bf'),
    ('public.submit_exam_attempt_trusted_internal(text, jsonb)',            'bd718adf5a5a9f3c01de53f8c62bbd85'),
    ('public.submit_practice_attempt(text, jsonb)',                         '5fcb6fb28c94f30b39f478ab5fe9968c'),
    ('public.enforce_simulation_submission_deadline()',                     '1c5a7d2c4984ffe8189a4981c87fefdb'),
    ('public.protect_simulation_attempt_grades()',                          'c85bb2ea232730d95e8663214e13db8a'),
    ('public.protect_student_exam_attempt_writes()',                        '0b8d838c0ef113aa1689cf565438d25a'),
    ('public.protect_simulation_answer_grades()',                           '5925bf1c3e469552bc5abc26de77a82b'),
    ('public.protect_student_exam_answer_writes()',                         '7ee1a2e3766b4b1e02a640939d9f18e4'),
    ('public.can_write_practice_draft(text, text)',                         'e49688b5871490de82d531764c7aa212'),
    ('public.essay_upload_attempt_active(text)',                            '25166c5184567ee14e13827769ac3984'),
    ('public.essay_answer_uploads_guard()',                                 '81a5e15cefc8c31815f5451eb6836cde'),
    ('public.get_simulation_leaderboard(text, timestamp with time zone)',   '9c63342a2dcbb4a399fc84c4c410c582')
  ) AS t(sig, want)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
  WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'TIEN_KIEM: hàm trên database không phải bản đã đọc, dừng: %', v_bad;
  END IF;

  SELECT string_agg(DISTINCT e.exam_mode, ', ')
  INTO v_bad
  FROM public.exam_attempts ea
  JOIN public.exams e ON e.id = ea.exam_id
  WHERE e.exam_mode NOT IN ('simulation', 'practice');
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'TIEN_KIEM: có lượt làm thuộc loại đề lạ: %', v_bad;
  END IF;
END;
$$;

-- ── 1. Cột chế độ của lượt làm ─────────────────────────────────────────────────────
--
-- DEFAULT chỉ để điền dòng cũ mà không viết lại bảng, rồi bỏ ngay: từ đây nơi nào tạo
-- lượt mà quên ghi chế độ thì hỏng to tiếng, không lặng lẽ thành Thi thử.
ALTER TABLE public.exam_attempts
  ADD COLUMN attempt_mode text NOT NULL DEFAULT 'simulation'
  CONSTRAINT exam_attempts_attempt_mode_check CHECK (attempt_mode IN ('simulation', 'practice'));

-- Tắt trigger khi điền: chúng sẽ đổi `updated_at` và tính lại cờ nghi vấn của lượt cũ.
ALTER TABLE public.exam_attempts DISABLE TRIGGER USER;
UPDATE public.exam_attempts ea
SET attempt_mode = 'practice'
FROM public.exams e
WHERE e.id = ea.exam_id
  AND e.exam_mode = 'practice';
ALTER TABLE public.exam_attempts ENABLE TRIGGER USER;

ALTER TABLE public.exam_attempts ALTER COLUMN attempt_mode DROP DEFAULT;

COMMENT ON COLUMN public.exam_attempts.attempt_mode IS
  'Chế độ học sinh chọn cho lượt này: simulation (Thi thử, có giờ) hoặc practice (Ôn tập). Mọi luật về một lượt đọc cột này; exams.exam_mode chỉ còn là loại đề. 20261225.';

-- ── 2. Chế độ nào mở được cho một đề ───────────────────────────────────────────────
CREATE FUNCTION public.available_attempt_modes(p_exam_id text)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Một nguồn cho cả màn chọn chế độ (get_exam_preparation) lẫn cổng thật
  -- (start_exam_attempt). Không kiểm quyền mở đề: hai hàm đó tự kiểm trước.
  SELECT CASE
    WHEN exam.exam_mode = 'practice' THEN ARRAY['practice']
    WHEN exam.exam_mode <> 'simulation' THEN ARRAY[]::text[]
    -- Nộp lượt Ôn tập là thấy đáp án, nên chỉ mở khi chính đề đã cho xem kết quả và
    -- xem lại ngay sau khi nộp, và không phải bài thi có lịch mở/đóng.
    WHEN COALESCE(exam.show_results_immediately, false)
         AND COALESCE(exam.allow_review, false)
         AND exam.start_time IS NULL
         AND exam.end_time IS NULL
         -- Khách không có tài khoản chỉ được Thi thử.
         AND NOT public.current_session_is_anonymous()
         AND NOT EXISTS (
           SELECT 1 FROM public.profiles guest
           WHERE guest.id = auth.uid() AND guest.is_guest
         )
      THEN ARRAY['simulation', 'practice']
    ELSE ARRAY['simulation']
  END
  FROM public.exams exam
  WHERE exam.id = p_exam_id;
$function$;

REVOKE ALL ON FUNCTION public.available_attempt_modes(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.available_attempt_modes(text) TO service_role;

-- ── 3. Các hàm đọc chế độ từ lượt làm ──────────────────────────────────────────────
-- Chế độ nằm ở lượt làm. Bỏ bản một tham số: giữ cả hai thì lời gọi một tham số mơ hồ.
DROP FUNCTION public.start_exam_attempt(text);
CREATE FUNCTION public.start_exam_attempt(p_exam_id text, p_mode text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_exam record;
  v_existing public.exam_attempts%ROWTYPE;
  v_attempt_id text;
  v_next_attempt integer;
  v_completed_count integer;
  v_mode text;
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
      -- Có thể KHÁC chế độ vừa xin: mỗi đề chỉ có một lượt đang mở, phải nộp lượt đó
      -- trước. Client dẫn đường theo khoá này, không theo chế độ đã xin.
      'attempt_mode', v_existing.attempt_mode,
      'created', false
    );
  END IF;

  -- p_mode NULL = chế độ gốc của đề (code cũ và lối vào của khách gọi một tham số).
  v_mode := COALESCE(p_mode, v_exam.exam_mode);
  IF NOT (v_mode = ANY (public.available_attempt_modes(p_exam_id))) THEN
    RAISE EXCEPTION 'MODE_NOT_AVAILABLE' USING ERRCODE = '42501';
  END IF;

  SELECT
    COALESCE(MAX(ea.attempt_number), 0) + 1,
    COUNT(*) FILTER (WHERE ea.status IN ('submitted', 'graded'))
  INTO v_next_attempt, v_completed_count
  FROM public.exam_attempts ea
  WHERE ea.exam_id = p_exam_id
    AND ea.student_id = v_user_id;

  -- Giới hạn lượt theo ĐỀ, tính chung cả hai chế độ. Đề ôn tập không giới hạn.
  IF v_exam.exam_mode = 'simulation'
     AND COALESCE(v_exam.max_attempts, 1) > 0
     AND v_completed_count >= v_exam.max_attempts THEN
    RAISE EXCEPTION 'MAX_ATTEMPTS_REACHED' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.exam_attempts (
    exam_id, student_id, attempt_number, start_time, status, attempt_mode
  ) VALUES (
    p_exam_id, v_user_id, v_next_attempt, now(), 'in_progress', v_mode
  )
  RETURNING id INTO v_attempt_id;

  RETURN jsonb_build_object(
    'attempt_id', v_attempt_id,
    'status', 'in_progress',
    'attempt_mode', v_mode,
    'created', true
  );
END;
$function$;

-- Nhận cả đề ôn tập, trả về các chế độ chọn được.
CREATE OR REPLACE FUNCTION public.get_exam_preparation(p_exam_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_exam record;
  v_existing record;
  v_question_count integer;
  v_attempt_count integer;
  v_best_score numeric;
  v_best_practice_score numeric;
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
     OR v_exam.exam_mode NOT IN ('simulation', 'practice')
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

  SELECT attempt.id, attempt.start_time, attempt.attempt_mode
  INTO v_existing
  FROM public.exam_attempts attempt
  WHERE attempt.exam_id = p_exam_id
    AND attempt.student_id = auth.uid()
    AND attempt.status = 'in_progress'
  ORDER BY attempt.created_at DESC
  LIMIT 1;

  SELECT
    COUNT(*) FILTER (WHERE attempt.status IN ('submitted', 'graded'))::integer,
    -- Hai điểm cao nhất tách riêng: điểm Ôn tập không giới hạn giờ và không tính tự
    -- luận, trộn vào điểm Thi thử thì con số không còn nghĩa.
    MAX(attempt.score) FILTER (
      WHERE attempt.status IN ('submitted', 'graded')
        AND attempt.grading_status = 'completed'
        AND attempt.attempt_mode = 'simulation'
        AND COALESCE(v_exam.show_results_immediately, false)
    ),
    MAX(attempt.score) FILTER (
      WHERE attempt.status IN ('submitted', 'graded')
        AND attempt.attempt_mode = 'practice'
        AND (v_exam.exam_mode = 'practice' OR COALESCE(v_exam.show_results_immediately, false))
    )
  INTO v_attempt_count, v_best_score, v_best_practice_score
  FROM public.exam_attempts attempt
  WHERE attempt.exam_id = p_exam_id
    AND attempt.student_id = auth.uid();

  -- Phản chiếu ĐÚNG logic quota trong `start_exam_attempt`:
  --   COALESCE(max_attempts, 1) > 0 AND completed_count >= max_attempts
  -- Nghĩa là NULL được coi như 1 lượt, còn 0 nghĩa là không giới hạn.
  -- Nếu hai chỗ lệch nhau, UI sẽ nói dối học sinh; sửa quota phải sửa cả hai.
  -- Đề ôn tập không giới hạn lượt, bất kể cột max_attempts ghi gì.
  v_effective_max := CASE WHEN v_exam.exam_mode = 'practice' THEN 0
    ELSE COALESCE(v_exam.max_attempts, 1) END;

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
      'question_count', COALESCE(v_question_count, 0),
      'essay_count', (
        SELECT COUNT(*)::integer
        FROM public.exam_questions essay_question
        WHERE essay_question.exam_id = p_exam_id
          AND essay_question.question_type = 'essay'
      )
    ),
    -- 20261225: các chế độ học sinh này chọn được, cùng nguồn với start_exam_attempt.
    'modes', to_jsonb(public.available_attempt_modes(p_exam_id)),
    'existing_attempt', CASE
      WHEN v_existing.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', v_existing.id,
        'start_time', v_existing.start_time,
        'attempt_mode', v_existing.attempt_mode
      )
    END,
    'attempt_count', COALESCE(v_attempt_count, 0),
    'best_score', v_best_score,
    'best_practice_score', v_best_practice_score,
    -- 0 = không giới hạn lượt. Client coi hai khoá này là optional.
    'max_attempts', GREATEST(0, v_effective_max),
    'attempts_remaining', v_attempts_remaining
  );
END;
$function$;

-- Khách qua link giáo viên: luôn Thi thử.
CREATE OR REPLACE FUNCTION public.claim_guest_link(p_token text, p_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_link public.guest_exam_links%ROWTYPE;
  v_name text;
  v_exam record;
  v_next_attempt integer;
  v_attempt_id text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;
  -- Rạch ròi: link luôn là khách. Tài khoản thật phải đăng xuất trước.
  IF NOT public.current_session_is_anonymous() THEN
    RAISE EXCEPTION 'GUEST_SESSION_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{32}$' THEN
    RAISE EXCEPTION 'LINK_NOT_FOUND';
  END IF;

  SELECT * INTO v_link
  FROM public.guest_exam_links
  WHERE token = p_token
  FOR UPDATE;

  IF v_link.id IS NULL THEN
    RAISE EXCEPTION 'LINK_NOT_FOUND';
  END IF;
  IF v_link.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'LINK_REVOKED' USING ERRCODE = '42501';
  END IF;
  IF v_link.bound_user_id IS NOT NULL AND v_link.bound_user_id <> v_user_id THEN
    RAISE EXCEPTION 'LINK_IN_USE' USING ERRCODE = '42501';
  END IF;
  IF v_link.attempt_id IS NOT NULL THEN
    RETURN jsonb_build_object('attempt_id', v_link.attempt_id, 'created', false);
  END IF;
  IF v_link.kind <> 'teacher' THEN
    RAISE EXCEPTION 'LINK_NOT_CLAIMABLE' USING ERRCODE = '42501';
  END IF;
  IF v_link.bound_user_id IS NULL AND v_link.expires_at <= now() THEN
    RAISE EXCEPTION 'LINK_EXPIRED' USING ERRCODE = '42501';
  END IF;

  v_name := public.ensure_guest_profile_internal(p_name);

  SELECT e.id, e.exam_mode, e.is_published, e.start_time, e.end_time
  INTO v_exam
  FROM public.exams e
  WHERE e.id = v_link.exam_id;

  IF v_exam.id IS NULL OR NOT COALESCE(v_exam.is_published, false) THEN
    RAISE EXCEPTION 'EXAM_NOT_AVAILABLE' USING ERRCODE = '42501';
  END IF;
  IF v_exam.exam_mode IS DISTINCT FROM 'simulation' THEN
    RAISE EXCEPTION 'UNSUPPORTED_EXAM_MODE';
  END IF;
  IF v_exam.start_time IS NOT NULL AND now() < v_exam.start_time THEN
    RAISE EXCEPTION 'EXAM_NOT_STARTED' USING ERRCODE = '42501';
  END IF;
  IF v_exam.end_time IS NOT NULL AND now() > v_exam.end_time THEN
    RAISE EXCEPTION 'EXAM_ENDED' USING ERRCODE = '42501';
  END IF;

  -- Cùng khoá với start_exam_attempt để attempt_number không trùng.
  PERFORM pg_advisory_xact_lock(hashtext(v_link.exam_id), hashtext(v_user_id::text));

  SELECT COALESCE(MAX(ea.attempt_number), 0) + 1
  INTO v_next_attempt
  FROM public.exam_attempts ea
  WHERE ea.exam_id = v_link.exam_id
    AND ea.student_id = v_user_id;

  -- Trigger trg_protect_student_exam_attempt_writes vẫn kiểm dòng này như
  -- mọi học sinh: đúng chủ, in_progress, điểm rỗng.
  INSERT INTO public.exam_attempts (
    exam_id, student_id, attempt_number, start_time, status, attempt_mode
  ) VALUES (
    v_link.exam_id, v_user_id, v_next_attempt, now(), 'in_progress', 'simulation'
  )
  RETURNING id INTO v_attempt_id;

  UPDATE public.guest_exam_links
  SET bound_user_id = v_user_id,
      attempt_id = v_attempt_id,
      guest_name = v_name,
      claimed_at = now()
  WHERE id = v_link.id;

  RETURN jsonb_build_object('attempt_id', v_attempt_id, 'created', true);
END;
$function$;

-- Thêm attempt_mode vào kết quả; điều kiện mở đáp án giữ nguyên.
CREATE OR REPLACE FUNCTION public.exam_attempt_bundle_internal(p_attempt_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    ea.attempt_mode,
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

  -- 20261225: quyền xem kết quả và đáp án đi theo LOẠI ĐỀ, không theo chế độ của lượt.
  -- Lượt ôn tập trên đề thi thử luôn chấm xong ngay (grading_status = 'completed'), nên
  -- vẫn qua đúng hai công tắc show_results_immediately và allow_review của đề.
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
      'attempt_mode', v_attempt.attempt_mode,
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
$function$;

-- Nộp bài Thi thử.
CREATE OR REPLACE FUNCTION public.submit_exam_attempt_trusted_internal(p_attempt_id text, p_answers jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_attempt public.exam_attempts%ROWTYPE;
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

  IF v_attempt.attempt_mode IS DISTINCT FROM 'simulation' THEN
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
  DELETE FROM public.student_answers WHERE attempt_id = p_attempt_id;

  FOR v_question IN
    SELECT
      eq.question_id,
      eq.question_type,
      eq.score::numeric AS max_score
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
      -- v_is_correct giữ nghĩa cũ "đúng hết" vì nó vào correct_answers dùng cho
      -- thống kê, KHÔNG dùng để tính điểm.
      v_is_correct := v_tf_total > 0 AND v_tf_correct = v_tf_total;
      v_score := public.moet_true_false_score(v_max_score, v_tf_correct, v_tf_total);

    ELSIF v_question.question_type = 'short_answer' THEN
      v_text_answer := NULLIF(btrim(COALESCE(v_payload ->> 'text_answer', '')), '');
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
      RAISE EXCEPTION 'UNSUPPORTED_QUESTION_TYPE';
    END IF;

    IF v_question.question_type <> 'essay' THEN
      v_objective_points := v_objective_points + COALESCE(v_score, 0);
      IF v_is_correct THEN v_correct_count := v_correct_count + 1; END IF;
    END IF;
    v_earned_points := v_earned_points + COALESCE(v_score, 0);

    INSERT INTO public.student_answers (
      attempt_id,
      question_id,
      question_type,
      selected_answer,
      selected_answers,
      text_answer,
      is_correct,
      score,
      max_score,
      grading_status,
      grading_method,
      grading_rubric_version,
      answer_hash,
      graded_at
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
      md5(COALESCE(v_text_answer, '')),
      CASE WHEN v_question.question_type <> 'essay' OR v_text_answer IS NULL THEN now() ELSE NULL END
    );
  END LOOP;

  v_final_score := CASE WHEN v_pending_count = 0 AND v_max_points > 0
    THEN round(v_earned_points / v_max_points * 10, 2)
    ELSE NULL END;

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

  RETURN jsonb_build_object(
    'attempt_id', p_attempt_id,
    'status', 'submitted',
    'grading_status', CASE WHEN v_pending_count > 0 THEN 'pending_review' ELSE 'completed' END,
    'score', v_final_score,
    'pending_grading_count', v_pending_count,
    'idempotent', false
  );
END;
$function$;

-- Nộp bài Ôn tập, bỏ qua câu tự luận.
CREATE OR REPLACE FUNCTION public.submit_practice_attempt(p_attempt_id text, p_answers jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_attempt public.exam_attempts%ROWTYPE;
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
  v_earned_points numeric := 0;
  v_max_points numeric := 0;
  v_correct_count integer := 0;
  v_total_count integer := 0;
  v_tf_total integer;
  v_tf_correct integer;
  v_tf_value boolean;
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

  IF v_attempt.attempt_mode IS DISTINCT FROM 'practice' THEN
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
      'score', v_attempt.score,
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
      -- 20261225: câu tự luận trong Ôn tập để học sinh tự đối chiếu lời giải. Không
      -- lưu bài, không chấm, không vào tổng câu và tổng điểm, không gọi AI.
      AND eq.question_type <> 'essay'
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
    ELSE
      RAISE EXCEPTION 'UNSUPPORTED_PRACTICE_QUESTION_TYPE';
    END IF;

    v_earned_points := v_earned_points + COALESCE(v_score, 0);
    IF v_is_correct THEN v_correct_count := v_correct_count + 1; END IF;

    INSERT INTO public.student_answers (
      attempt_id, question_id, question_type, selected_answer,
      selected_answers, text_answer, is_correct, score, max_score,
      grading_status, grading_method, answer_hash, graded_at, answered_at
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
      'auto_graded',
      'server_rule',
      md5(COALESCE(v_text_answer, v_selected_answer, v_selected_answers::text, '')),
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
      max_score = EXCLUDED.max_score,
      grading_status = EXCLUDED.grading_status,
      grading_method = EXCLUDED.grading_method,
      answer_hash = EXCLUDED.answer_hash,
      graded_at = EXCLUDED.graded_at,
      answered_at = EXCLUDED.answered_at;
  END LOOP;

  v_final_score := CASE WHEN v_max_points > 0
    THEN round(v_earned_points / v_max_points * 10, 2)
    ELSE NULL END;

  UPDATE public.exam_attempts
  SET
    status = 'submitted',
    submit_time = now(),
    time_spent = GREATEST(0, EXTRACT(EPOCH FROM (now() - start_time))::integer),
    total_questions = v_total_count,
    correct_answers = v_correct_count,
    score = v_final_score,
    grading_status = 'completed',
    objective_points = v_earned_points,
    essay_points = 0,
    earned_points = v_earned_points,
    max_points = v_max_points,
    pending_grading_count = 0,
    submission_hash = v_submission_hash,
    graded_at = now(),
    updated_at = now()
  WHERE id = p_attempt_id;

  PERFORM set_config('app.exam_grading_trusted', 'off', true);

  RETURN jsonb_build_object(
    'attempt_id', p_attempt_id,
    'status', 'submitted',
    'grading_status', 'completed',
    'score', v_final_score,
    'idempotent', false
  );
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.exam_grading_trusted', 'off', true);
  RAISE;
END;
$function$;

-- Hạn nộp chỉ áp cho lượt Thi thử.
CREATE OR REPLACE FUNCTION public.enforce_simulation_submission_deadline()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_exam record;
  v_role text;
  v_deadline timestamptz;
BEGIN
  IF OLD.status = 'in_progress' AND NEW.status IN ('submitted', 'graded')
     AND auth.uid() IS NOT NULL THEN
    SELECT p.role INTO v_role
    FROM public.profiles p
    WHERE p.id = auth.uid();

    IF v_role = 'student' THEN
      SELECT e.duration, e.end_time
      INTO v_exam
      FROM public.exams e
      WHERE e.id = OLD.exam_id;

      IF OLD.attempt_mode = 'simulation' THEN
        v_deadline := NULL;
        IF v_exam.duration IS NOT NULL AND v_exam.duration > 0 THEN
          v_deadline := OLD.start_time + make_interval(mins => v_exam.duration);
        END IF;
        IF v_exam.end_time IS NOT NULL THEN
          v_deadline := CASE
            WHEN v_deadline IS NULL THEN v_exam.end_time
            ELSE LEAST(v_deadline, v_exam.end_time)
          END;
        END IF;
        IF v_deadline IS NOT NULL
           AND now() > v_deadline + interval '30 seconds' THEN
          RAISE EXCEPTION 'SUBMISSION_DEADLINE_EXCEEDED' USING ERRCODE = '42501';
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- Bốn hàm bảo vệ điểm và bài làm: đọc chế độ từ lượt.
CREATE OR REPLACE FUNCTION public.protect_simulation_attempt_grades()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_mode text;
  v_role text;
BEGIN
  IF auth.uid() IS NULL OR current_setting('app.exam_grading_trusted', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  v_mode := OLD.attempt_mode;
  SELECT p.role INTO v_role
  FROM public.profiles p
  WHERE p.id = auth.uid();

  IF v_mode = 'simulation' AND v_role = 'student' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'DIRECT_SIMULATION_ATTEMPT_DELETE_FORBIDDEN' USING ERRCODE = '42501';
    END IF;
    IF NEW.exam_id IS DISTINCT FROM OLD.exam_id OR
       NEW.student_id IS DISTINCT FROM OLD.student_id OR
       NEW.start_time IS DISTINCT FROM OLD.start_time OR
       NEW.submit_time IS DISTINCT FROM OLD.submit_time OR
       NEW.time_spent IS DISTINCT FROM OLD.time_spent OR
       NEW.attempt_number IS DISTINCT FROM OLD.attempt_number OR
       NEW.status IS DISTINCT FROM OLD.status OR
       NEW.score IS DISTINCT FROM OLD.score OR
       NEW.total_questions IS DISTINCT FROM OLD.total_questions OR
       NEW.correct_answers IS DISTINCT FROM OLD.correct_answers OR
       NEW.grading_status IS DISTINCT FROM OLD.grading_status OR
       NEW.objective_points IS DISTINCT FROM OLD.objective_points OR
       NEW.essay_points IS DISTINCT FROM OLD.essay_points OR
       NEW.earned_points IS DISTINCT FROM OLD.earned_points OR
       NEW.max_points IS DISTINCT FROM OLD.max_points OR
       NEW.pending_grading_count IS DISTINCT FROM OLD.pending_grading_count OR
       NEW.submission_hash IS DISTINCT FROM OLD.submission_hash OR
       NEW.graded_at IS DISTINCT FROM OLD.graded_at THEN
      RAISE EXCEPTION 'CLIENT_GRADING_FORBIDDEN' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.protect_student_exam_attempt_writes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
      -- 20261213: khách làm qua link của giáo viên nộp được cả đề Riêng.
      IF NOT public.student_can_open_exam(v_is_public)
         AND NOT public.guest_link_grants_attempt(OLD.id) THEN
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
     OR NEW.attempt_mode IS DISTINCT FROM OLD.attempt_mode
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
$function$;

CREATE OR REPLACE FUNCTION public.protect_simulation_answer_grades()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_mode text;
  v_role text;
  v_attempt_id text;
BEGIN
  IF auth.uid() IS NULL OR current_setting('app.exam_grading_trusted', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  v_attempt_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.attempt_id ELSE NEW.attempt_id END;
  SELECT ea.attempt_mode, p.role
  INTO v_mode, v_role
  FROM public.exam_attempts ea
  LEFT JOIN public.profiles p ON p.id = auth.uid()
  WHERE ea.id = v_attempt_id;

  IF v_mode = 'simulation' AND v_role = 'student' THEN
    -- Simulation answers are immutable from the browser. The trusted submit and
    -- review RPCs are the only writers, so raw content cannot be changed after submit.
    RAISE EXCEPTION 'DIRECT_SIMULATION_ANSWER_WRITE_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.protect_student_exam_answer_writes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_role text;
  v_attempt_id text;
  v_question_id text;
  v_mode text;
  v_status text;
  v_owner uuid;
  v_expected_type text;
BEGIN
  IF auth.uid() IS NULL OR current_setting('app.exam_grading_trusted', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = auth.uid();
  IF v_role <> 'student' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  v_attempt_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.attempt_id ELSE NEW.attempt_id END;
  v_question_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.question_id ELSE NEW.question_id END;

  SELECT ea.attempt_mode, ea.status, ea.student_id, eq.question_type
  INTO v_mode, v_status, v_owner, v_expected_type
  FROM public.exam_attempts ea
  LEFT JOIN public.exam_questions eq
    ON eq.exam_id = ea.exam_id
   AND eq.question_id = v_question_id
  WHERE ea.id = v_attempt_id;

  IF v_owner IS DISTINCT FROM auth.uid() OR v_expected_type IS NULL THEN
    RAISE EXCEPTION 'ANSWER_QUESTION_NOT_IN_OWN_ATTEMPT' USING ERRCODE = '42501';
  END IF;
  IF v_mode = 'simulation' THEN
    RAISE EXCEPTION 'DIRECT_SIMULATION_ANSWER_WRITE_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF v_mode <> 'practice' OR v_status <> 'in_progress' THEN
    RAISE EXCEPTION 'DIRECT_ANSWER_WRITE_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'DIRECT_ANSWER_DELETE_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF NEW.question_type IS DISTINCT FROM v_expected_type THEN
    RAISE EXCEPTION 'QUESTION_TYPE_MISMATCH';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.score IS NOT NULL
       OR NEW.is_correct IS TRUE
       OR NEW.max_score <> 1
       OR NEW.grading_status <> 'not_required'
       OR NEW.grading_feedback IS NOT NULL
       OR NEW.grading_breakdown IS NOT NULL
       OR NEW.grading_confidence IS NOT NULL
       OR NEW.grading_method IS NOT NULL
       OR NEW.grading_rubric_version IS NOT NULL
       OR NEW.answer_hash IS NOT NULL
       OR NEW.ai_score IS NOT NULL
       OR NEW.ai_feedback IS NOT NULL
       OR NEW.ai_model IS NOT NULL
       OR NEW.graded_by IS NOT NULL
       OR NEW.graded_at IS NOT NULL
       OR COALESCE(NEW.shown_feedback, false) THEN
      RAISE EXCEPTION 'CLIENT_ANSWER_GRADING_FORBIDDEN' USING ERRCODE = '42501';
    END IF;
    NEW.is_correct := NULL;
    NEW.score := NULL;
  ELSE
    IF NEW.attempt_id IS DISTINCT FROM OLD.attempt_id
       OR NEW.question_id IS DISTINCT FROM OLD.question_id
       OR NEW.question_type IS DISTINCT FROM OLD.question_type
       OR NEW.is_correct IS DISTINCT FROM OLD.is_correct
       OR NEW.score IS DISTINCT FROM OLD.score
       OR NEW.max_score IS DISTINCT FROM OLD.max_score
       OR NEW.grading_status IS DISTINCT FROM OLD.grading_status
       OR NEW.grading_feedback IS DISTINCT FROM OLD.grading_feedback
       OR NEW.grading_breakdown IS DISTINCT FROM OLD.grading_breakdown
       OR NEW.grading_confidence IS DISTINCT FROM OLD.grading_confidence
       OR NEW.grading_method IS DISTINCT FROM OLD.grading_method
       OR NEW.grading_rubric_version IS DISTINCT FROM OLD.grading_rubric_version
       OR NEW.answer_hash IS DISTINCT FROM OLD.answer_hash
       OR NEW.ai_score IS DISTINCT FROM OLD.ai_score
       OR NEW.ai_feedback IS DISTINCT FROM OLD.ai_feedback
       OR NEW.ai_model IS DISTINCT FROM OLD.ai_model
       OR NEW.graded_by IS DISTINCT FROM OLD.graded_by
       OR NEW.graded_at IS DISTINCT FROM OLD.graded_at
       OR NEW.shown_feedback IS DISTINCT FROM OLD.shown_feedback THEN
      RAISE EXCEPTION 'CLIENT_ANSWER_GRADING_FORBIDDEN' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF char_length(COALESCE(NEW.text_answer, '')) > 20000
     OR octet_length(COALESCE(NEW.selected_answers, '{}'::jsonb)::text) > 100000 THEN
    RAISE EXCEPTION 'ANSWER_PAYLOAD_TOO_LARGE';
  END IF;

  RETURN NEW;
END;
$function$;

-- Lưu nháp từng câu khi Ôn tập.
CREATE OR REPLACE FUNCTION public.can_write_practice_draft(p_attempt_id text, p_question_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
      AND attempt.attempt_mode = 'practice'
      -- 20261225: tự luận trong Ôn tập làm ra giấy, không lưu bài.
      AND exam_question.question_type <> 'essay'
      AND student.role = 'student'
      AND public.student_can_open_exam(exam.is_public)
      AND (
        exam.class_id IS NULL
        OR exam.class_id IS NOT DISTINCT FROM student.class_id
      )
  );
$function$;

-- Ảnh bài làm tự luận: chỉ lượt Thi thử.
CREATE OR REPLACE FUNCTION public.essay_upload_attempt_active(object_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.exam_attempts a
    WHERE a.id = split_part(object_name, '/', 1)
      AND a.student_id = auth.uid()
      AND a.status = 'in_progress'
      -- 20261225: Ôn tập không nhận ảnh bài làm.
      AND a.attempt_mode = 'simulation'
  );
$function$;

CREATE OR REPLACE FUNCTION public.essay_answer_uploads_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_owner  uuid;
  v_status text;
  v_mode   text;
  v_role   text;
BEGIN
  SELECT a.student_id, a.status, a.attempt_mode INTO v_owner, v_status, v_mode
  FROM public.exam_attempts a
  WHERE a.id = NEW.attempt_id;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_FOUND: attempt % không tồn tại', NEW.attempt_id;
  END IF;

  IF NEW.student_id <> v_owner THEN
    RAISE EXCEPTION 'UPLOAD_OWNER_MISMATCH: student_id không khớp chủ attempt'
      USING DETAIL =
        'Đặt student_id = exam_attempts.student_id. Giá trị lệch sẽ khiến policy '
        || 'RLS cấp quyền đọc cho người không phải chủ bài.';
  END IF;

  IF NEW.storage_path <> NEW.attempt_id || '/' || NEW.question_id || '/' || NEW.id::text THEN
    RAISE EXCEPTION 'UPLOAD_PATH_MISMATCH: storage_path không khớp khoá dòng'
      USING DETAIL =
        'Bắt buộc dạng {attempt_id}/{question_id}/{id}. Policy trên '
        || 'storage.objects đọc attempt_id từ đoạn đầu đường dẫn, nên đường dẫn '
        || 'lệch là một đường vòng qua kiểm quyền.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_status <> 'in_progress' THEN
      RAISE EXCEPTION 'ATTEMPT_NOT_ACTIVE: bài thi đã kết thúc, không thêm được ảnh'
        USING DETAIL = 'Chỉ attempt ở trạng thái in_progress mới nhận ảnh mới.';
    END IF;

    IF v_mode IS DISTINCT FROM 'simulation' THEN
      RAISE EXCEPTION 'UPLOAD_NOT_ALLOWED_IN_PRACTICE: lượt ôn tập không nhận ảnh bài làm';
    END IF;

    -- Ảnh mới không thể đã bị dọn. Chặn ở đây để không ai chèn sẵn một dòng
    -- "đã hết hạn" nhằm làm ảnh biến mất khỏi UI mà vẫn còn tệp trên Storage.
    IF NEW.purged_at IS NOT NULL THEN
      RAISE EXCEPTION 'UPLOAD_PURGED_ON_INSERT: ảnh mới không được có purged_at';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.id <> OLD.id
     OR NEW.attempt_id <> OLD.attempt_id
     OR NEW.question_id <> OLD.question_id
     OR NEW.student_id <> OLD.student_id
     OR NEW.storage_path <> OLD.storage_path
     OR NEW.content_hash <> OLD.content_hash
     OR NEW.byte_size <> OLD.byte_size
     OR NEW.mime_type <> OLD.mime_type
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'UPLOAD_IMMUTABLE: không được sửa danh tính hoặc nội dung ảnh'
      USING DETAIL =
        'Chỉ status, page_index, deleted_at, deleted_by, purged_at được đổi. Ảnh '
        || 'khác thì thêm dòng mới rồi xoá mềm dòng cũ — như vậy còn dấu vết.';
  END IF;

  IF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
    RAISE EXCEPTION 'UPLOAD_UNDELETE_FORBIDDEN: không phục hồi ảnh đã xoá'
      USING DETAIL = 'Cần phục hồi thì chạy SQL bằng kết nối chủ sở hữu, có chủ đích.';
  END IF;

  -- MỚI Ở 20260810. Dọn tệp là việc một chiều: tệp đã xoá khỏi Storage thì không
  -- dựng lại được, nên gỡ dấu chỉ làm hồ sơ nói sai.
  IF OLD.purged_at IS NOT NULL AND NEW.purged_at IS NULL THEN
    RAISE EXCEPTION 'UPLOAD_UNPURGE_FORBIDDEN: không gỡ dấu đã dọn tệp'
      USING DETAIL =
        'Tệp đã bị xoá khỏi Storage và không dựng lại được. Gỡ purged_at sẽ khiến '
        || 'UI hiện ảnh lỗi thay vì "đã hết hạn lưu".';
  END IF;

  IF v_status <> 'in_progress' THEN
    SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = auth.uid();

    IF auth.uid() IS NOT NULL AND COALESCE(v_role, '') <> 'admin' THEN
      RAISE EXCEPTION 'ATTEMPT_FROZEN: bài đã nộp, ảnh chỉ được xem'
        USING DETAIL =
          'Học sinh sửa/xoá ảnh chỉ trong lúc attempt còn in_progress. Sau khi '
          || 'nộp, ảnh là bằng chứng của một bài đã chấm.';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- Bảng xếp hạng.
CREATE OR REPLACE FUNCTION public.get_simulation_leaderboard(p_exam_id text DEFAULT NULL::text, p_since timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(student_key text, student_name text, avg_score numeric, total_attempts bigint, best_score numeric, is_current_user boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    -- 20261225: chỉ tính lượt Thi thử nộp ĐẦU TIÊN của mỗi đề. Đã nộp đề này một lần
    -- (dù Thi thử hay Ôn tập) là đã xem được đáp án, nên điểm sau đó không so được.
    AND ea.attempt_mode = 'simulation'
    AND NOT EXISTS (
      SELECT 1
      FROM public.exam_attempts earlier
      WHERE earlier.exam_id = ea.exam_id
        AND earlier.student_id = ea.student_id
        AND earlier.attempt_number < ea.attempt_number
        AND earlier.status IN ('submitted', 'graded')
    )
    AND COALESCE(e.is_published, false)
    AND ea.status IN ('submitted', 'graded')
    AND ea.grading_status = 'completed'
    AND COALESCE(e.show_results_immediately, false)
    AND ea.score IS NOT NULL
    -- 20261213: bài của khách không vào bảng xếp hạng.
    AND NOT p.is_guest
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
$function$;

REVOKE ALL ON FUNCTION public.start_exam_attempt(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_exam_attempt(text, text) TO authenticated, service_role;

-- ── 4. Policy đọc bài nháp khi Ôn tập ──────────────────────────────────────────────
DROP POLICY students_read_own_practice_drafts ON public.student_answers;
CREATE POLICY students_read_own_practice_drafts
  ON public.student_answers
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.exam_attempts ea
      WHERE ea.id = student_answers.attempt_id
        AND ea.student_id = auth.uid()
        AND ea.status = 'in_progress'
        AND ea.attempt_mode = 'practice'
    )
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
