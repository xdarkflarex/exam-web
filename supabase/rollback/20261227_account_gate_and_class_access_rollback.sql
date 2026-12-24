-- Hoàn tác 20261227_account_gate_and_class_access.sql.
-- Đưa bốn hàm về bản cũ, xoá năm hàm mới. GIỮ ba cột của guest_exam_links và giữ các bài đã
-- chuyển sang tài khoản: đó là dữ liệu của học sinh.
-- Sau khi chạy: khách lại xem được đáp án, học sinh trong lớp mà gói Cơ bản mất đề Riêng.

BEGIN;
SET LOCAL lock_timeout = '5s';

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
  IF v_access_tier = 'full' THEN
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

DROP FUNCTION IF EXISTS public.claim_guest_result(text, text);
DROP FUNCTION IF EXISTS public.create_guest_claim_code(text);
DROP FUNCTION IF EXISTS public.my_access_is_full();
DROP FUNCTION IF EXISTS public.viewer_has_account_internal();
DROP FUNCTION IF EXISTS public.student_is_full_internal(uuid);

NOTIFY pgrst, 'reload schema';
COMMIT;
