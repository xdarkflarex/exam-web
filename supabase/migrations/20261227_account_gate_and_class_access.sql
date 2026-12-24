-- 20261227_account_gate_and_class_access.sql
--
-- Chia quyền thành bốn nhóm (thầy chốt 2026-12-24): khách, tài khoản thường, Đầy đủ, lớp
-- của thầy. File này làm ba việc:
--   1. Khách làm đề Công khai nộp xong thấy điểm và câu nào đúng, sai. Đáp án và lời giải
--      cần tài khoản. Link giáo viên tự gửi vẫn hiện đủ.
--   2. Khách đăng ký hoặc đăng nhập ngay từ trang kết quả thì bài vừa làm chuyển sang tài
--      khoản đó (create_guest_claim_code, claim_guest_result).
--   3. Học sinh đang thuộc một lớp có thật thì có quyền như gói Đầy đủ. Rời lớp là về gói
--      cũ; không đổi profiles.access_tier.
--
-- Bốn hàm định nghĩa lại là bản mới nhất trong repo, chỉ sửa chỗ có chú thích "20261227":
-- exam_attempt_bundle_internal và essay_answer_uploads_guard (20261225),
-- student_can_open_exam (20261210), student_has_feature (20260722).
--
-- CHẠY: preflight -> file này -> postflight -> đẩy code. Code cũ chạy được với migration
-- mới: khách chỉ thấy "chưa công bố đáp án" thay cho lời mời đăng ký.
-- HOÀN TÁC: supabase/rollback/20261227_account_gate_and_class_access_rollback.sql.

BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  v_bad text;
BEGIN
  SELECT string_agg(t.sig || ' = ' || COALESCE(md5(translate(p.prosrc, E' \t\r\n', '')), 'THIẾU'), '; ')
  INTO v_bad
  FROM (VALUES
    ('public.exam_attempt_bundle_internal(text)', '731814d68d859b91c04f4b58666691be'),
    ('public.essay_answer_uploads_guard()',       '4a3562974405ad55c9960d058fc7df7d'),
    ('public.student_can_open_exam(boolean)',     'b2fc717f921d40e77d1b69260cf801fd'),
    ('public.student_has_feature(text)',          'c743413be95b6d6861bd142510e484b1')
  ) AS t(sig, want)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
  WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'TIEN_KIEM: hàm trên database không phải bản đã đọc, dừng: %', v_bad;
  END IF;
END;
$$;

-- ── 1. Cột cho việc nhận bài ───────────────────────────────────────────────────────
ALTER TABLE public.guest_exam_links
  ADD COLUMN IF NOT EXISTS claim_code text,
  ADD COLUMN IF NOT EXISTS claim_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS account_claimed_at timestamptz;

COMMENT ON COLUMN public.guest_exam_links.claim_code IS
  'Mã một lần để chuyển bài của khách sang tài khoản. Chỉ phiên khách đã làm bài lấy được; ai có link xem kết quả không lấy được. Xoá sau khi dùng. 20261227.';
COMMENT ON COLUMN public.guest_exam_links.claim_requested_at IS
  'Lần đầu khách bấm đăng ký hoặc đăng nhập từ trang kết quả. Cùng account_claimed_at để đo tỷ lệ khách thành tài khoản. 20261227.';
COMMENT ON COLUMN public.guest_exam_links.account_claimed_at IS
  'Lúc bài được chuyển sang tài khoản. 20261227.';

-- ── 2. Hai hàm phụ ─────────────────────────────────────────────────────────────────
-- Người đang xem có tài khoản thật không: đã đăng nhập, có hồ sơ, không phải khách.
CREATE OR REPLACE FUNCTION public.viewer_has_account_internal()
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
      AND NOT profile.is_guest
  );
$$;

-- Quyền Đầy đủ: gói full, hoặc đang thuộc một lớp CÓ THẬT. class_id không có khoá ngoại,
-- và còn hồ sơ cũ trỏ tới lớp không tồn tại, nên phải tra bảng classes.
CREATE OR REPLACE FUNCTION public.student_is_full_internal(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles profile
    WHERE profile.id = p_student_id
      AND profile.role = 'student'
      AND NOT profile.is_guest
      AND (
        profile.access_tier = 'full'
        OR EXISTS (SELECT 1 FROM public.classes class WHERE class.id = profile.class_id)
      )
  );
$$;

REVOKE ALL ON FUNCTION public.viewer_has_account_internal() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.student_is_full_internal(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ── 3. Bốn hàm định nghĩa lại ──────────────────────────────────────────────────────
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
  -- 20261227: đề cho xem lại hay không, chưa xét người đang xem là ai.
  v_review_allowed boolean;
  -- 20261227: đề cho xem, nhưng người xem chưa có tài khoản nên đáp án còn khoá.
  v_account_required boolean;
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
  v_review_allowed := v_result_released
    AND (
      v_attempt.exam_mode = 'practice'
      OR COALESCE(v_attempt.allow_review, false)
    );
  -- 20261227: đáp án và lời giải cần tài khoản. Khách vẫn thấy điểm và câu nào đúng, sai.
  -- Link giáo viên tự gửi (kind 'teacher') không bị khoá.
  v_account_required := v_review_allowed
    AND NOT public.viewer_has_account_internal()
    AND NOT EXISTS (
      SELECT 1
      FROM public.guest_exam_links link
      WHERE link.attempt_id = v_attempt.id
        AND link.kind = 'teacher'
    );
  v_reveal := v_review_allowed AND NOT v_account_required;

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
      -- 20261227: đúng/sai và điểm từng câu theo đề, không đòi tài khoản.
      'is_correct', CASE WHEN v_review_allowed THEN sa.is_correct ELSE NULL END,
      'score', CASE WHEN v_review_allowed THEN sa.score ELSE NULL END,
      'max_score', CASE WHEN v_review_allowed THEN sa.max_score ELSE NULL END,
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
      'answer_key_revealed', v_reveal,
      'answers_need_account', v_account_required
    ),
    'questions', v_questions,
    'student_answers', v_student_answers
  );
END;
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

  -- 20261227: claim_guest_result chuyển bài của khách sang tài khoản mới. Chủ mới đã khớp
  -- chủ bài ở phép kiểm đầu hàm; mọi cột khác phải giữ nguyên.
  IF current_setting('app.guest_claim_trusted', true) = 'on'
     AND (to_jsonb(NEW) - 'student_id') = (to_jsonb(OLD) - 'student_id') THEN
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
        -- 20261227: gói Đầy đủ, hoặc đang thuộc một lớp.
        OR public.student_is_full_internal(profile.id)
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.student_has_feature(p_feature text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role text;
  v_access_tier text;
  v_settings jsonb;
  v_default boolean;
BEGIN
  IF auth.uid() IS NULL OR p_feature NOT IN ('practice', 'simulation', 'homework') THEN
    RETURN false;
  END IF;

  SELECT profile.role, profile.access_tier
  INTO v_role, v_access_tier
  FROM public.profiles profile
  WHERE profile.id = auth.uid();

  IF v_role IS DISTINCT FROM 'student' THEN
    RETURN false;
  END IF;
  -- 20261227: gói Đầy đủ, hoặc đang thuộc một lớp.
  IF v_access_tier = 'full' OR public.student_is_full_internal(auth.uid()) THEN
    RETURN true;
  END IF;

  v_default := CASE p_feature
    WHEN 'practice' THEN true
    WHEN 'simulation' THEN false
    WHEN 'homework' THEN true
    ELSE false
  END;

  SELECT setting.value
  INTO v_settings
  FROM public.site_settings setting
  WHERE setting.key = 'access.feature_flags'
  LIMIT 1;

  IF jsonb_typeof(v_settings -> p_feature) = 'boolean' THEN
    RETURN (v_settings ->> p_feature)::boolean;
  END IF;
  RETURN v_default;
END;
$$;

-- ── 4. Chuyển bài của khách sang tài khoản ─────────────────────────────────────────
-- Gọi bằng phiên khách ngay trước khi rời sang trang đăng ký hoặc đăng nhập. Gọi lại trả
-- đúng mã cũ, để bấm hai lần hay quay lại không làm hỏng lần trước.
CREATE OR REPLACE FUNCTION public.create_guest_claim_code(p_token text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_link public.guest_exam_links%ROWTYPE;
  v_status text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{32}$' THEN
    RAISE EXCEPTION 'LINK_NOT_FOUND';
  END IF;

  SELECT * INTO v_link
  FROM public.guest_exam_links
  WHERE token = p_token
  FOR UPDATE;

  -- Người khác cầm link nhận cùng một lỗi với link không có, để không dò được.
  IF v_link.id IS NULL
     OR v_link.bound_user_id IS DISTINCT FROM auth.uid()
     OR v_link.kind <> 'self'
     OR v_link.revoked_at IS NOT NULL
     OR v_link.account_claimed_at IS NOT NULL THEN
    RAISE EXCEPTION 'LINK_NOT_FOUND';
  END IF;

  SELECT attempt.status INTO v_status
  FROM public.exam_attempts attempt
  WHERE attempt.id = v_link.attempt_id;
  IF COALESCE(v_status, '') NOT IN ('submitted', 'graded') THEN
    RAISE EXCEPTION 'RESULT_NOT_READY';
  END IF;

  UPDATE public.guest_exam_links
  SET claim_code = COALESCE(claim_code, replace(gen_random_uuid()::text, '-', '')),
      claim_requested_at = COALESCE(claim_requested_at, now())
  WHERE id = v_link.id
  RETURNING claim_code INTO v_link.claim_code;

  RETURN v_link.claim_code;
END;
$$;

-- Gọi bằng tài khoản thật, sau khi đăng ký hoặc đăng nhập. Không chuyển được thì vẫn không
-- mất gì: tài khoản xem đáp án bằng link như thường.
CREATE OR REPLACE FUNCTION public.claim_guest_result(p_token text, p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_link public.guest_exam_links%ROWTYPE;
  v_attempt record;
  v_max_attempts integer;
  v_used integer;
  v_next integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles profile
    WHERE profile.id = v_user_id AND profile.role = 'student' AND NOT profile.is_guest
  ) THEN
    RAISE EXCEPTION 'STUDENT_ACCOUNT_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{32}$'
     OR p_code IS NULL OR p_code !~ '^[0-9a-f]{32}$' THEN
    RAISE EXCEPTION 'LINK_NOT_FOUND';
  END IF;

  SELECT * INTO v_link
  FROM public.guest_exam_links
  WHERE token = p_token
  FOR UPDATE;

  IF v_link.id IS NULL OR v_link.kind <> 'self' OR v_link.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'LINK_NOT_FOUND';
  END IF;
  -- Tải lại trang sau khi đã chuyển xong: trả đúng bài đó.
  IF v_link.account_claimed_at IS NOT NULL AND v_link.bound_user_id = v_user_id THEN
    RETURN jsonb_build_object('claimed', true, 'attempt_id', v_link.attempt_id);
  END IF;
  IF v_link.claim_code IS NULL OR v_link.claim_code <> p_code THEN
    RAISE EXCEPTION 'LINK_NOT_FOUND';
  END IF;

  SELECT attempt.id, attempt.exam_id, attempt.student_id, attempt.status, attempt.submit_time
  INTO v_attempt
  FROM public.exam_attempts attempt
  WHERE attempt.id = v_link.attempt_id
  FOR UPDATE;

  IF v_attempt.id IS NULL
     OR v_attempt.status NOT IN ('submitted', 'graded')
     OR v_attempt.student_id IS DISTINCT FROM v_link.bound_user_id THEN
    RAISE EXCEPTION 'RESULT_NOT_READY';
  END IF;
  -- Cùng hạn với xem kết quả bằng link.
  IF COALESCE(v_attempt.submit_time, now()) < now() - interval '3 days' THEN
    RAISE EXCEPTION 'VIEW_EXPIRED' USING ERRCODE = '42501';
  END IF;

  -- Cùng khoá với start_exam_attempt để attempt_number không trùng.
  PERFORM pg_advisory_xact_lock(hashtext(v_attempt.exam_id), hashtext(v_user_id::text));

  SELECT exam.max_attempts INTO v_max_attempts
  FROM public.exams exam
  WHERE exam.id = v_attempt.exam_id;
  SELECT COUNT(*)::integer, COALESCE(MAX(attempt.attempt_number), 0) + 1
  INTO v_used, v_next
  FROM public.exam_attempts attempt
  WHERE attempt.exam_id = v_attempt.exam_id
    AND attempt.student_id = v_user_id;

  -- Tài khoản cũ đã dùng hết lượt của đề: không cho làm khách để có thêm lượt.
  IF COALESCE(v_max_attempts, 0) > 0 AND v_used >= v_max_attempts THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'MAX_ATTEMPTS');
  END IF;

  PERFORM set_config('app.exam_grading_trusted', 'on', true);
  PERFORM set_config('app.guest_claim_trusted', 'on', true);

  UPDATE public.exam_attempts
  SET student_id = v_user_id,
      attempt_number = v_next
  WHERE id = v_attempt.id;

  UPDATE public.essay_answer_uploads
  SET student_id = v_user_id
  WHERE attempt_id = v_attempt.id;

  PERFORM set_config('app.exam_grading_trusted', 'off', true);
  PERFORM set_config('app.guest_claim_trusted', 'off', true);

  UPDATE public.guest_exam_links
  SET bound_user_id = v_user_id,
      claim_code = NULL,
      account_claimed_at = now()
  WHERE id = v_link.id;

  RETURN jsonb_build_object('claimed', true, 'attempt_id', v_attempt.id);
END;
$$;

-- Giao diện hỏi "mình có quyền Đầy đủ không". Học sinh không đọc được bảng classes nên không
-- tự suy ra được từ hồ sơ. Chỉ trả lời về chính người gọi.
CREATE OR REPLACE FUNCTION public.my_access_is_full()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.student_is_full_internal(auth.uid());
$$;

REVOKE ALL ON FUNCTION public.my_access_is_full() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_access_is_full() TO authenticated;
REVOKE ALL ON FUNCTION public.create_guest_claim_code(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_guest_claim_code(text) TO authenticated;
REVOKE ALL ON FUNCTION public.claim_guest_result(text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_guest_result(text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
