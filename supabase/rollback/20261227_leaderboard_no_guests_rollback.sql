-- 20261227_leaderboard_no_guests_rollback.sql
--
-- Trả get_simulation_leaderboard về bản 20261225. TẮT công tắc "Bảng xếp hạng" ở
-- /admin/access TRƯỚC khi chạy: công tắc còn bật thì khách đọc được họ tên học sinh.

BEGIN;

DO $$
BEGIN
  IF (SELECT md5(translate(prosrc, E' \t\r\n', '')) FROM pg_proc
      WHERE oid = to_regprocedure('public.get_simulation_leaderboard(text, timestamp with time zone)'))
     IS DISTINCT FROM '1b29a4cd3de97c62cc69cfffb022feda' THEN
    RAISE EXCEPTION 'HOAN_TAC: get_simulation_leaderboard không phải bản 20261227, dừng';
  END IF;
END;
$$;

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

COMMIT;
