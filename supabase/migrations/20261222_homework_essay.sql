-- 20261222_homework_essay.sql
--
-- TỰ LUẬN TRONG BÀI TẬP VỀ NHÀ: học sinh nộp ảnh bài làm và/hoặc gõ chữ, giáo
-- viên chấm tay. Không có AI trong đường này.
--
-- VÌ SAO Ở BÀI TẬP VỀ NHÀ, KHÔNG Ở THI THỬ. Phiếu tự luận giao cho lớp học thêm
-- không có đồng hồ, không giới hạn lượt, không có rubric; bài tập về nhà đã có
-- sẵn đúng thứ cần: giao theo lớp, hạn nộp, bảng theo dõi từng em. Luồng thi thử
-- bắt buộc rubric và đi qua pipeline chấm AI.
--
-- NỘI DUNG
--   1. homework_answers nhận 'essay' + bốn cột chấm tay.
--   2. homework_answer_uploads: metadata ảnh, tách khỏi essay_answer_uploads (bảng
--      đó khoá ngoại vào exam_attempts; AGENTS.md mục 4 cấm trộn hai miền).
--   3. Quyền đọc tệp cho chính học sinh trên bucket private 'essay-uploads'.
--   4. can_attach_question_to_homework nhận 'essay'.
--   5. get_homework_attempt_questions trả điểm/lời phê; lời giải câu tự luận chỉ
--      mở SAU KHI NỘP.
--   6. RPC của học sinh: lưu bài, xin chỗ tải ảnh, xác nhận ảnh, xoá ảnh.
--   7. Một công thức cộng điểm dùng chung.
--   8. submit_homework_attempt: còn câu chờ chấm thì điểm để trống.
--   9. grade_homework_essay: chỉ admin.
--
-- BÀI KHÔNG CÓ CÂU TỰ LUẬN cho ra đúng điểm, đúng trạng thái như trước.
-- Code cũ bỏ qua khoá và cột lạ, nên chạy file này TRƯỚC khi gộp code là an toàn.
-- Code mới cần file này: gộp code trước thì chỉ câu tự luận báo lỗi, bài tập cũ
-- vẫn chạy.
--
-- Trước: supabase/preflight/20261222_homework_essay_preflight.sql
-- Sau:   supabase/preflight/20261222_homework_essay_postflight.sql
-- HOÀN TÁC: supabase/rollback/20261222_homework_essay_rollback.sql

BEGIN;

DO $$
DECLARE
  v_bad text;
BEGIN
  SELECT string_agg(t.sig || ' = ' || COALESCE(md5(translate(p.prosrc, E' \t\r\n', '')), 'THIẾU'), '; ')
  INTO v_bad
  FROM (VALUES
    ('public.get_homework_attempt_questions(text)',          '8204e4e429ef6ba4668c7f9d87b3cec4'),
    ('public.submit_homework_attempt(text)',                 'daa004aff82c94397096ca1952477a8a'),
    ('public.can_attach_question_to_homework(text,text)',    '5c9cdede1f75b36356def5a95748e34d')
  ) AS t(sig, want)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
  WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'TIEN_KIEM: hàm trên database không phải bản repo, dừng: %', v_bad;
  END IF;
  IF to_regclass('public.homework_answer_uploads') IS NOT NULL THEN
    RAISE EXCEPTION 'TIEN_KIEM: bảng homework_answer_uploads đã tồn tại, dừng';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'essay-uploads' AND NOT public) THEN
    RAISE EXCEPTION 'TIEN_KIEM: thiếu bucket private essay-uploads (20260809), dừng';
  END IF;
END $$;

-- ── 1. homework_answers nhận câu tự luận ────────────────────────────────
ALTER TABLE public.homework_answers
  DROP CONSTRAINT homework_answers_question_type_check;
ALTER TABLE public.homework_answers
  ADD CONSTRAINT homework_answers_question_type_check
  CHECK (question_type IN ('multiple_choice', 'true_false', 'short_answer', 'essay'));

-- Học sinh không ghi được các cột này: bảng chỉ cấp SELECT cho `authenticated`,
-- và trigger `protect_student_homework_answer_writes` chặn mọi lệnh ghi trực tiếp.
-- Cố ý KHÔNG thêm cột nào vào `homework_attempts`: bảng đó học sinh UPDATE được,
-- trigger của nó liệt kê từng cột cấm, nên cột mới sẽ mặc nhiên ghi được.
ALTER TABLE public.homework_answers
  ADD COLUMN grading_status text,
  ADD COLUMN teacher_feedback text,
  ADD COLUMN graded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN graded_at timestamptz;

ALTER TABLE public.homework_answers
  ADD CONSTRAINT homework_answers_grading_status_check
    CHECK (grading_status IS NULL OR grading_status IN ('pending', 'graded')),
  ADD CONSTRAINT homework_answers_essay_grading_check
    CHECK ((question_type = 'essay') = (grading_status IS NOT NULL)),
  ADD CONSTRAINT homework_answers_graded_has_score_check
    CHECK (grading_status IS DISTINCT FROM 'graded' OR (score IS NOT NULL AND graded_at IS NOT NULL));

COMMENT ON COLUMN public.homework_answers.grading_status IS
  'Chỉ dùng cho câu tự luận: pending = chờ giáo viên chấm, graded = đã chấm. NULL cho câu chấm máy.';

-- Trang danh sách bài tập của giáo viên đếm bài chờ chấm.
CREATE INDEX homework_answers_pending_essay_idx
  ON public.homework_answers (attempt_id)
  WHERE grading_status = 'pending';

-- ── 2. Metadata ảnh bài làm ─────────────────────────────────────────────
CREATE TABLE public.homework_answer_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id text NOT NULL REFERENCES public.homework_attempts(id) ON DELETE CASCADE,
  question_id text NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- Đường dẫn suy ra từ đúng id dòng. Không chứa id bài làm: học sinh tự đặt được
  -- id khi tạo `homework_attempts`, nên không đưa giá trị đó vào tên tệp.
  storage_path text GENERATED ALWAYS AS ('homework/' || id::text) STORED,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 3145728),
  -- Tăng dần, không tái sử dụng sau khi xoá ảnh.
  page_index integer NOT NULL CHECK (page_index >= 0),
  -- pending: đã cấp chỗ, chưa thấy tệp. stored: tệp có thật trên Storage.
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'stored')),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Học sinh bỏ ảnh khi đang làm (xoá mềm).
  deleted_at timestamptz,
  -- Job TTL đã xoá tệp; dòng ở lại để biết bài từng có ảnh.
  purged_at timestamptz,
  UNIQUE (attempt_id, question_id, page_index)
);

CREATE INDEX homework_answer_uploads_ttl_idx
  ON public.homework_answer_uploads (created_at)
  WHERE purged_at IS NULL;

ALTER TABLE public.homework_answer_uploads ENABLE ROW LEVEL SECURITY;

-- Quyền mặc định của Supabase cấp ALL cho cả ba role (gồm TRUNCATE).
REVOKE ALL ON TABLE public.homework_answer_uploads
  FROM PUBLIC, anon, authenticated, service_role;
-- Mọi lệnh ghi của học sinh đi qua RPC ở mục 6. service_role chỉ cần cho job TTL.
GRANT SELECT ON TABLE public.homework_answer_uploads TO authenticated, service_role;
GRANT UPDATE (purged_at) ON TABLE public.homework_answer_uploads TO service_role;

CREATE POLICY homework_answer_uploads_student_read
  ON public.homework_answer_uploads FOR SELECT TO authenticated
  USING (student_id = auth.uid());
CREATE POLICY homework_answer_uploads_admin_read
  ON public.homework_answer_uploads FOR SELECT TO authenticated
  USING (public.is_homework_admin());

-- ── 3. Học sinh đọc lại ảnh của chính mình ──────────────────────────────
-- Admin đã đọc được cả bucket qua `essay_uploads_admin_read` (20260811). Ghi và
-- xoá tệp KHÔNG mở cho học sinh: route server cấp signed upload URL sau khi RPC
-- ở mục 6 đã kiểm quyền.
CREATE FUNCTION public.homework_upload_is_owner(p_object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.homework_answer_uploads upload
    WHERE upload.storage_path = p_object_name
      AND upload.student_id = auth.uid()
      AND upload.deleted_at IS NULL
  );
$$;
REVOKE ALL ON FUNCTION public.homework_upload_is_owner(text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.homework_upload_is_owner(text) TO authenticated;

CREATE UNIQUE INDEX homework_answer_uploads_path_key
  ON public.homework_answer_uploads (storage_path);

CREATE POLICY homework_uploads_student_read
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'essay-uploads' AND public.homework_upload_is_owner(name));

-- ── 4. Cho phép gắn câu tự luận vào bài tập ─────────────────────────────
-- Bản 20260722, chỉ thêm 'essay' vào danh sách loại câu.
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
        AND question.question_type IN ('multiple_choice', 'true_false', 'short_answer', 'essay')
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

-- ── 5. Payload mở bài ───────────────────────────────────────────────────
-- Bản 20261216, các dòng thêm có chú thích "20261222".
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
    hta.score,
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
        -- 20261222: điểm tối đa của câu trong bài này. Đề tự luận in sẵn thang
        -- điểm; học sinh cần nó để đọc "1,5/2", và nó không nói gì về đáp án.
        'max_score', hq.score,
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
        --
        -- 20261222: câu TỰ LUẬN đứng ngoài nhánh "phản hồi ngay". Bài tự luận sửa
        -- được cho tới lúc nộp, nên "đã có câu trả lời" không có nghĩa là đã làm
        -- xong: gõ một chữ rồi mở lại trang là đọc được lời giải để chép.
        'explanation', CASE
          WHEN v_reveal
            OR (
              COALESCE(v_attempt.show_feedback_immediately, false)
              AND hq.phase <> 'test'
              AND saved.id IS NOT NULL
              AND q.question_type <> 'essay'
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
              AND q.question_type <> 'essay'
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
              AND q.question_type <> 'essay'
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
              AND q.question_type <> 'essay'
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
          'shown_feedback', saved.shown_feedback,
          -- 20261222: kết quả chấm tay. KHÔNG phụ thuộc `allow_review`: cờ đó giữ
          -- đáp án và lời giải, còn điểm và lời phê là thứ thầy viết cho chính
          -- học sinh này.
          'grading_status', saved.grading_status,
          'score', CASE WHEN saved.grading_status = 'graded' THEN saved.score ELSE NULL END,
          'teacher_feedback', CASE WHEN saved.grading_status = 'graded' THEN saved.teacher_feedback ELSE NULL END,
          'graded_at', saved.graded_at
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
      'current_session_index', v_attempt.current_session_index,
      'score', v_attempt.score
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

-- Trang danh sách và trang thống kê của học sinh cần biết bài nào có tự luận và
-- còn mấy câu chờ chấm. Thiếu nó thì "0/5 câu đúng" hiện ra cho một bài chưa ai
-- chấm. Chỉ trả số đếm, chỉ cho bài được giao cho chính người gọi.
CREATE FUNCTION public.get_my_homework_essay_progress()
RETURNS TABLE (assignment_id text, essay_total integer, essay_pending integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    assignment.id,
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE ans.grading_status = 'pending')::integer
  FROM public.homework_assignments assignment
  JOIN public.homework_questions hq ON hq.homework_id = assignment.homework_id
  JOIN public.questions q ON q.id = hq.question_id AND q.question_type = 'essay'
  LEFT JOIN public.homework_attempts attempt
    ON attempt.assignment_id = assignment.id
   AND attempt.student_id = auth.uid()
  LEFT JOIN public.homework_answers ans
    ON ans.attempt_id = attempt.id
   AND ans.question_id = hq.question_id
  WHERE auth.uid() IS NOT NULL
    AND public.student_has_feature('homework')
    AND public.can_access_homework_assignment(assignment.id)
  GROUP BY assignment.id;
$$;
REVOKE ALL ON FUNCTION public.get_my_homework_essay_progress() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_homework_essay_progress() TO authenticated;

-- ── 6. RPC của học sinh ─────────────────────────────────────────────────
-- Cổng chung: đúng chủ, bài đang làm, còn hạn, câu này là câu tự luận của bài.
-- `FOR UPDATE` khoá lượt làm bài, nên lưu/tải ảnh và nộp bài không chen nhau.
CREATE FUNCTION public.homework_essay_gate_internal(p_attempt_id text, p_question_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_attempt record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT hta.student_id, hta.status, hta.assignment_id, hwa.homework_id
  INTO v_attempt
  FROM public.homework_attempts hta
  JOIN public.homework_assignments hwa ON hwa.id = hta.assignment_id
  WHERE hta.id = p_attempt_id
  FOR UPDATE OF hta;

  -- Không phân biệt "không có" với "của người khác": phân biệt là cho dò id.
  IF NOT FOUND OR v_attempt.student_id <> auth.uid() THEN
    RAISE EXCEPTION 'HOMEWORK_ATTEMPT_NOT_FOUND' USING ERRCODE = '42501';
  END IF;
  IF v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'HOMEWORK_ATTEMPT_LOCKED';
  END IF;
  IF NOT public.can_work_on_homework_assignment(v_attempt.assignment_id) THEN
    RAISE EXCEPTION 'HOMEWORK_NOT_ACTIVE' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.homework_questions hq
    JOIN public.questions q ON q.id = hq.question_id
    WHERE hq.homework_id = v_attempt.homework_id
      AND hq.question_id = p_question_id
      AND q.question_type = 'essay'
  ) THEN
    RAISE EXCEPTION 'NOT_A_HOMEWORK_ESSAY';
  END IF;
END;
$$;

-- Câu tự luận còn nội dung hay không: có chữ, hoặc có ảnh chưa bị bỏ. Ảnh đã bị
-- job TTL dọn vẫn tính là có, vì bài đó từng được nộp bằng ảnh.
CREATE FUNCTION public.homework_essay_has_content_internal(
  p_attempt_id text,
  p_question_id text,
  p_text text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(p_text, '') ~ '\S'
    OR EXISTS (
      SELECT 1
      FROM public.homework_answer_uploads upload
      WHERE upload.attempt_id = p_attempt_id
        AND upload.question_id = p_question_id
        AND upload.status = 'stored'
        AND upload.deleted_at IS NULL
    );
$$;

-- ── 7. Một công thức cộng điểm dùng chung ───────────────────────────────
-- Phép đếm và phần cộng điểm chép từ submit_homework_attempt bản 20260827:
--   * total/answered/correct đếm TOÀN BỘ câu (tiến độ).
--   * earned/max chỉ lấy đoạn kiểm tra khi bài có đoạn đó, còn lại lấy cả bài.
-- Thêm cho tự luận:
--   * answered đòi câu tự luận phải còn nội dung.
--   * pending_scored: câu chờ chấm CÓ tính vào điểm. pending_all: mọi câu chờ chấm.
CREATE FUNCTION public.homework_attempt_totals_internal(p_attempt_id text)
RETURNS TABLE (
  total integer,
  answered integer,
  correct integer,
  earned_points numeric,
  max_points numeric,
  pending_scored integer,
  pending_all integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH link AS (
    SELECT
      hq.question_id,
      hq.score,
      (NOT bool_or(hq.phase = 'test') OVER () OR hq.phase = 'test') AS scored
    FROM public.homework_attempts hta
    JOIN public.homework_assignments hwa ON hwa.id = hta.assignment_id
    JOIN public.homework_questions hq ON hq.homework_id = hwa.homework_id
    WHERE hta.id = p_attempt_id
  )
  SELECT
    COUNT(*)::integer,
    COUNT(ans.id) FILTER (
      WHERE ans.shown_feedback
        AND (
          ans.question_type <> 'essay'
          OR public.homework_essay_has_content_internal(p_attempt_id, ans.question_id, ans.text_answer)
        )
    )::integer,
    COUNT(ans.id) FILTER (WHERE ans.shown_feedback AND ans.is_correct)::integer,
    COALESCE(SUM(ans.score) FILTER (WHERE ans.shown_feedback AND link.scored), 0),
    COALESCE(SUM(link.score) FILTER (WHERE link.scored), 0),
    COUNT(ans.id) FILTER (WHERE ans.grading_status = 'pending' AND link.scored)::integer,
    COUNT(ans.id) FILTER (WHERE ans.grading_status = 'pending')::integer
  FROM link
  LEFT JOIN public.homework_answers ans
    ON ans.attempt_id = p_attempt_id
   AND ans.question_id = link.question_id;
$$;

-- Ghi hàng trả lời cho khớp với nội dung hiện có rồi cập nhật tiến độ. Người gọi
-- PHẢI đã qua `homework_essay_gate_internal`. `p_set_text = false` giữ chữ đang có
-- (đường thêm/xoá ảnh).
CREATE FUNCTION public.homework_essay_sync_internal(
  p_attempt_id text,
  p_question_id text,
  p_set_text boolean,
  p_text text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_text text := p_text;
  v_answered boolean;
  v_sum record;
BEGIN
  IF NOT p_set_text THEN
    SELECT ans.text_answer INTO v_text
    FROM public.homework_answers ans
    WHERE ans.attempt_id = p_attempt_id AND ans.question_id = p_question_id;
  END IF;
  v_answered := public.homework_essay_has_content_internal(p_attempt_id, p_question_id, v_text);

  PERFORM set_config('app.homework_grading_trusted', 'on', true);

  IF v_answered THEN
    -- `shown_feedback` ở miền này nghĩa là "câu đã được ghi nhận"; phép đếm tiến
    -- độ và điều kiện nộp bài đều đọc cờ đó.
    INSERT INTO public.homework_answers AS ans (
      attempt_id, question_id, question_type, text_answer,
      is_correct, score, shown_feedback, grading_status, answered_at
    )
    VALUES (p_attempt_id, p_question_id, 'essay', v_text, NULL, NULL, true, 'pending', now())
    ON CONFLICT (attempt_id, question_id) DO UPDATE
    SET question_type = 'essay',
        text_answer = EXCLUDED.text_answer,
        selected_answer = NULL,
        selected_answers = NULL,
        is_correct = NULL,
        score = NULL,
        shown_feedback = true,
        grading_status = 'pending',
        teacher_feedback = NULL,
        graded_by = NULL,
        graded_at = NULL,
        answered_at = now();
  ELSE
    DELETE FROM public.homework_answers ans
    WHERE ans.attempt_id = p_attempt_id AND ans.question_id = p_question_id;
  END IF;

  SELECT * INTO v_sum FROM public.homework_attempt_totals_internal(p_attempt_id);
  UPDATE public.homework_attempts
  SET total_questions = v_sum.total,
      answered_questions = v_sum.answered,
      correct_answers = v_sum.correct,
      updated_at = now()
  WHERE id = p_attempt_id;

  PERFORM set_config('app.homework_grading_trusted', 'off', true);

  RETURN jsonb_build_object(
    'question_id', p_question_id,
    'answered', v_answered,
    'answered_questions', v_sum.answered,
    'total_questions', v_sum.total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.homework_essay_gate_internal(text, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.homework_essay_has_content_internal(text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.homework_attempt_totals_internal(text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.homework_essay_sync_internal(text, text, boolean, text)
  FROM PUBLIC, anon, authenticated, service_role;

-- Lưu phần gõ chữ. Gọi lại bao nhiêu lần cũng được cho tới khi nộp; xoá hết chữ mà
-- không có ảnh thì câu trở lại "chưa làm".
CREATE FUNCTION public.save_homework_essay_answer(
  p_attempt_id text,
  p_question_id text,
  p_text text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.homework_essay_gate_internal(p_attempt_id, p_question_id);
  IF length(COALESCE(p_text, '')) > 20000 THEN
    RAISE EXCEPTION 'ESSAY_TEXT_TOO_LONG';
  END IF;
  RETURN public.homework_essay_sync_internal(p_attempt_id, p_question_id, true, p_text);
END;
$$;

-- Xin chỗ cho một ảnh. Chỉ tạo dòng `pending`; tệp do route server cấp signed URL.
CREATE FUNCTION public.create_homework_essay_upload(
  p_attempt_id text,
  p_question_id text,
  p_mime_type text,
  p_byte_size integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count record;
  v_row public.homework_answer_uploads%ROWTYPE;
BEGIN
  PERFORM public.homework_essay_gate_internal(p_attempt_id, p_question_id);
  IF p_mime_type IS NULL OR p_mime_type NOT IN ('image/jpeg', 'image/png', 'image/webp') THEN
    RAISE EXCEPTION 'UNSUPPORTED_MIME';
  END IF;
  IF p_byte_size IS NULL OR p_byte_size NOT BETWEEN 1 AND 3145728 THEN
    RAISE EXCEPTION 'IMAGE_TOO_LARGE';
  END IF;

  SELECT
    COUNT(*) AS ever,
    -- Dòng pending cũ hơn 10 phút là lần tải bỏ dở, không giữ chỗ.
    COUNT(*) FILTER (
      WHERE upload.deleted_at IS NULL
        AND (upload.status = 'stored' OR upload.created_at > now() - interval '10 minutes')
    ) AS alive,
    COALESCE(MAX(upload.page_index), -1) AS last_page
  INTO v_count
  FROM public.homework_answer_uploads upload
  WHERE upload.attempt_id = p_attempt_id AND upload.question_id = p_question_id;

  IF v_count.alive >= 12 THEN
    RAISE EXCEPTION 'TOO_MANY_PAGES';
  END IF;
  -- Trần tổng, kể cả ảnh đã xoá: chặn vòng lặp tải lên rồi xoá.
  IF v_count.ever >= 80 THEN
    RAISE EXCEPTION 'TOO_MANY_UPLOADS';
  END IF;

  INSERT INTO public.homework_answer_uploads (
    attempt_id, question_id, student_id, mime_type, byte_size, page_index
  )
  VALUES (p_attempt_id, p_question_id, auth.uid(), p_mime_type, p_byte_size, v_count.last_page + 1)
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'upload_id', v_row.id,
    'storage_path', v_row.storage_path,
    'page_index', v_row.page_index
  );
END;
$$;

-- Xác nhận ảnh đã lên. Không tin lời client: tệp phải có thật trên Storage.
CREATE FUNCTION public.confirm_homework_essay_upload(p_upload_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.homework_answer_uploads%ROWTYPE;
BEGIN
  SELECT * INTO v_row
  FROM public.homework_answer_uploads upload
  WHERE upload.id = p_upload_id
    AND upload.student_id = auth.uid()
    AND upload.deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'UPLOAD_NOT_FOUND' USING ERRCODE = '42501';
  END IF;
  PERFORM public.homework_essay_gate_internal(v_row.attempt_id, v_row.question_id);

  IF NOT EXISTS (
    SELECT 1
    FROM storage.objects object
    WHERE object.bucket_id = 'essay-uploads' AND object.name = v_row.storage_path
  ) THEN
    RAISE EXCEPTION 'UPLOAD_FILE_MISSING';
  END IF;
  IF v_row.status <> 'stored' AND (
    SELECT COUNT(*)
    FROM public.homework_answer_uploads upload
    WHERE upload.attempt_id = v_row.attempt_id
      AND upload.question_id = v_row.question_id
      AND upload.status = 'stored'
      AND upload.deleted_at IS NULL
  ) >= 12 THEN
    RAISE EXCEPTION 'TOO_MANY_PAGES';
  END IF;

  UPDATE public.homework_answer_uploads SET status = 'stored' WHERE id = p_upload_id;
  RETURN public.homework_essay_sync_internal(v_row.attempt_id, v_row.question_id, false, NULL);
END;
$$;

-- Bỏ một ảnh khi đang làm. Trả đường dẫn để route server xoá tệp. Gọi lại lần hai
-- vẫn thành công.
CREATE FUNCTION public.delete_homework_essay_upload(p_upload_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.homework_answer_uploads%ROWTYPE;
BEGIN
  SELECT * INTO v_row
  FROM public.homework_answer_uploads upload
  WHERE upload.id = p_upload_id AND upload.student_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'UPLOAD_NOT_FOUND' USING ERRCODE = '42501';
  END IF;
  PERFORM public.homework_essay_gate_internal(v_row.attempt_id, v_row.question_id);

  UPDATE public.homework_answer_uploads
  SET deleted_at = COALESCE(deleted_at, now())
  WHERE id = p_upload_id;

  RETURN public.homework_essay_sync_internal(v_row.attempt_id, v_row.question_id, false, NULL)
    || jsonb_build_object('storage_path', v_row.storage_path);
END;
$$;

REVOKE ALL ON FUNCTION public.save_homework_essay_answer(text, text, text) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.create_homework_essay_upload(text, text, text, integer) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.confirm_homework_essay_upload(uuid) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delete_homework_essay_upload(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.save_homework_essay_answer(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_homework_essay_upload(text, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_homework_essay_upload(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_homework_essay_upload(uuid) TO authenticated;

-- ── 8. Nộp bài ──────────────────────────────────────────────────────────
-- Bản 20260827; khác ở phép đếm (mục 7) và ở việc để trống điểm khi còn câu chờ chấm.
CREATE OR REPLACE FUNCTION public.submit_homework_attempt(p_attempt_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_attempt record;
  v_sum record;
  v_score numeric;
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

  /* 20261222: phép đếm và công thức điểm chuyển nguyên vẹn sang
     `homework_attempt_totals_internal` để đường NỘP và đường CHẤM TAY không có
     hai bản công thức. Bài không có câu tự luận cho ra đúng số cũ. */
  SELECT * INTO v_sum FROM public.homework_attempt_totals_internal(p_attempt_id);

  IF v_sum.total = 0 THEN
    RAISE EXCEPTION 'HOMEWORK_HAS_NO_QUESTIONS';
  END IF;
  IF v_sum.answered <> v_sum.total THEN
    RAISE EXCEPTION 'HOMEWORK_INCOMPLETE';
  END IF;

  IF v_sum.max_points <= 0 THEN
    RAISE EXCEPTION 'INVALID_HOMEWORK_QUESTION_SCORE';
  END IF;
  /* Còn câu tự luận tính điểm chưa chấm thì CHƯA có điểm. Ghi 0 tạm vào đây là
     báo cho học sinh và mọi trang thống kê một con số sai. */
  v_score := CASE
    WHEN v_sum.pending_scored > 0 THEN NULL
    ELSE round(v_sum.earned_points / v_sum.max_points * 10, 2)
  END;
  PERFORM set_config('app.homework_grading_trusted', 'on', true);

  UPDATE public.homework_attempts
  SET
    status = 'submitted',
    submitted_at = now(),
    total_questions = v_sum.total,
    answered_questions = v_sum.answered,
    correct_answers = v_sum.correct,
    score = v_score,
    updated_at = now()
  WHERE id = p_attempt_id;

  PERFORM set_config('app.homework_grading_trusted', 'off', true);

  RETURN jsonb_build_object(
    'attempt_id', p_attempt_id,
    'status', 'submitted',
    'score', v_score,
    'pending_essays', v_sum.pending_all,
    'idempotent', false
  );
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.homework_grading_trusted', 'off', true);
  RAISE;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_homework_attempt(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_homework_attempt(text) TO authenticated;

-- ── 9. Giáo viên chấm tay ───────────────────────────────────────────────
-- Chấm lại được: lần gọi sau ghi đè lần trước. Điểm cả bài chỉ có khi mọi câu tự
-- luận tính điểm đã chấm; trạng thái thành 'graded' khi không còn câu nào chờ.
CREATE FUNCTION public.grade_homework_essay(
  p_attempt_id text,
  p_question_id text,
  p_score numeric,
  p_feedback text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_attempt record;
  v_max numeric;
  v_sum record;
  v_score numeric;
  v_status text;
BEGIN
  IF NOT public.is_homework_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT hta.status, hwa.homework_id
  INTO v_attempt
  FROM public.homework_attempts hta
  JOIN public.homework_assignments hwa ON hwa.id = hta.assignment_id
  WHERE hta.id = p_attempt_id
  FOR UPDATE OF hta;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'HOMEWORK_ATTEMPT_NOT_FOUND';
  END IF;
  -- Bài đang làm thì học sinh còn sửa được; chấm lúc này là chấm bản nháp.
  IF v_attempt.status NOT IN ('submitted', 'graded') THEN
    RAISE EXCEPTION 'HOMEWORK_NOT_SUBMITTED';
  END IF;

  SELECT hq.score INTO v_max
  FROM public.homework_questions hq
  WHERE hq.homework_id = v_attempt.homework_id AND hq.question_id = p_question_id;
  -- 'NaN'::numeric lớn hơn mọi số nên rơi vào nhánh này.
  IF v_max IS NULL OR p_score IS NULL OR p_score < 0 OR p_score > v_max THEN
    RAISE EXCEPTION 'INVALID_ESSAY_SCORE';
  END IF;

  UPDATE public.homework_answers
  SET score = p_score,
      is_correct = (p_score = v_max),
      grading_status = 'graded',
      teacher_feedback = NULLIF(btrim(left(COALESCE(p_feedback, ''), 4000)), ''),
      graded_by = auth.uid(),
      graded_at = now()
  WHERE attempt_id = p_attempt_id
    AND question_id = p_question_id
    AND question_type = 'essay';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ESSAY_ANSWER_NOT_FOUND';
  END IF;

  SELECT * INTO v_sum FROM public.homework_attempt_totals_internal(p_attempt_id);
  v_score := CASE
    WHEN v_sum.pending_scored > 0 OR v_sum.max_points <= 0 THEN NULL
    ELSE round(v_sum.earned_points / v_sum.max_points * 10, 2)
  END;
  v_status := CASE WHEN v_sum.pending_all = 0 THEN 'graded' ELSE 'submitted' END;

  UPDATE public.homework_attempts
  SET status = v_status,
      correct_answers = v_sum.correct,
      score = v_score,
      updated_at = now()
  WHERE id = p_attempt_id;

  RETURN jsonb_build_object(
    'attempt_id', p_attempt_id,
    'status', v_status,
    'score', v_score,
    'pending_essays', v_sum.pending_all
  );
END;
$$;
REVOKE ALL ON FUNCTION public.grade_homework_essay(text, text, numeric, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.grade_homework_essay(text, text, numeric, text) TO authenticated;

-- ── Tự kiểm trước COMMIT ────────────────────────────────────────────────
DO $$
DECLARE
  v_bad text;
BEGIN
  SELECT string_agg(t.sig, ', ') INTO v_bad
  FROM (VALUES
    ('public.get_homework_attempt_questions(text)', true),
    ('public.submit_homework_attempt(text)', true),
    ('public.can_attach_question_to_homework(text,text)', true),
    ('public.homework_upload_is_owner(text)', true),
    ('public.get_my_homework_essay_progress()', true),
    ('public.save_homework_essay_answer(text,text,text)', true),
    ('public.create_homework_essay_upload(text,text,text,integer)', true),
    ('public.confirm_homework_essay_upload(uuid)', true),
    ('public.delete_homework_essay_upload(uuid)', true),
    ('public.grade_homework_essay(text,text,numeric,text)', true),
    ('public.homework_essay_gate_internal(text,text)', false),
    ('public.homework_essay_has_content_internal(text,text,text)', false),
    ('public.homework_attempt_totals_internal(text)', false),
    ('public.homework_essay_sync_internal(text,text,boolean,text)', false)
  ) AS t(sig, for_authenticated)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
  WHERE p.oid IS NULL
     OR NOT p.prosecdef
     OR has_function_privilege('anon', p.oid, 'EXECUTE')
     OR has_function_privilege('authenticated', p.oid, 'EXECUTE') <> t.for_authenticated;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'HAU_KIEM: quyền hàm sai: %', v_bad;
  END IF;

  SELECT string_agg(r.role || ':' || pr.priv, ', ') INTO v_bad
  FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS r(role)
  CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) AS pr(priv)
  WHERE has_table_privilege(r.role, 'public.homework_answer_uploads', pr.priv)
        <> (pr.priv = 'SELECT' AND r.role <> 'anon');
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'HAU_KIEM: quyền bảng homework_answer_uploads sai: %', v_bad;
  END IF;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';
