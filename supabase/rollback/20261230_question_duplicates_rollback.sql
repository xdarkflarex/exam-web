-- Hoàn tác 20261230_question_duplicates.sql.
--
-- Revert code TRƯỚC: code mới lọc theo `questions.merged_into`.
-- MẤT DỮ LIỆU: mọi câu đã gộp hiện lại như cũ, và mất các quyết định "không phải trùng".
-- Không câu hỏi hay bài làm nào bị xoá.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- Ba hàm và một view trở về bản trước (20261228, 20261224, 20260902, 20260618).
CREATE OR REPLACE FUNCTION public.lesson_practice_pool_internal(p_theory_id text)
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

CREATE OR REPLACE FUNCTION public.get_sgk_tree()
RETURNS TABLE (
  theory_id text, title text, description text, difficulty_level integer,
  theory_order integer, is_published boolean,
  section_id text, section_name text, section_order integer,
  category_id text, category_name text, category_order integer,
  topic_id text, topic_name text, topic_order integer,
  question_count bigint, low_confidence_count bigint
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH viewer AS (SELECT public.is_question_bank_staff() AS staff)
  SELECT t.id, t.title,
         CASE WHEN t.is_published OR v.staff THEN t.description END,
         t.difficulty_level::integer, t.order_index::integer, COALESCE(t.is_published, false),
         s.id, s.name, s.order_index::integer,
         c.id, c.name, c.order_index::integer,
         tp.id, tp.name, tp.order_index::integer,
         CASE WHEN v.staff THEN COALESCE(n.total, 0) END,
         CASE WHEN v.staff THEN COALESCE(n.low, 0) END
  FROM viewer v
  CROSS JOIN public.theories t
  JOIN public.sections s ON s.id = t.section_id
  JOIN public.categories c ON c.id = s.category_id
  JOIN public.topics tp ON tp.id = c.topic_id AND tp.id LIKE 'sgk-%'
  LEFT JOIN LATERAL (
    SELECT count(*) AS total, count(*) FILTER (WHERE l.confidence < 0.7) AS low
    FROM public.question_knowledge_links l
    WHERE v.staff AND l.theory_id = t.id AND l.link_type = 'primary'
  ) n ON true
  WHERE auth.uid() IS NOT NULL
    -- Khung trống nhường chỗ khi mục đã có bài khác.
    AND NOT (
      t.id LIKE 'outline-%' AND t.content_md IS NULL
      AND EXISTS (SELECT 1 FROM public.theories o WHERE o.section_id = t.section_id AND o.id <> t.id)
    )
  ORDER BY tp.order_index, c.order_index, s.order_index, t.order_index, t.title;
$$;

CREATE OR REPLACE FUNCTION public.question_audit_select_scope(
  p_mode text,
  p_topic_id text DEFAULT NULL,
  p_category_id text DEFAULT NULL,
  p_section_id text DEFAULT NULL,
  p_subsection_id text DEFAULT NULL,
  p_limit integer DEFAULT 300,
  p_offset integer DEFAULT 0,
  p_bo_qua_da_quet boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ids text[];
  v_total integer;
BEGIN
  IF p_mode NOT IN ('taxonomy', 'chua_phan_loai', 'tat_ca') THEN
    RAISE EXCEPTION 'UNKNOWN_MODE: %', p_mode;
  END IF;

  IF p_limit IS NULL OR p_limit < 1 THEN p_limit := 1; END IF;
  IF p_limit > 5000 THEN p_limit := 5000; END IF;
  IF p_offset IS NULL OR p_offset < 0 THEN p_offset := 0; END IF;

  IF p_mode = 'taxonomy'
     AND p_topic_id IS NULL AND p_category_id IS NULL
     AND p_section_id IS NULL AND p_subsection_id IS NULL THEN
    RAISE EXCEPTION 'SCOPE_REQUIRED';
  END IF;

  WITH ung_vien AS (
    SELECT q.id
    FROM public.questions q
    LEFT JOIN public.question_taxonomy qt ON qt.question_id = q.id
    WHERE
      -- COALESCE để câu có question_type NULL (dữ liệu hỏng) không bị lọc mất:
      -- `NULL <> 'essay'` cho NULL. Ta muốn thấy những dòng đó.
      COALESCE(q.question_type, '') <> 'essay'
      AND CASE p_mode
            WHEN 'tat_ca' THEN true
            WHEN 'chua_phan_loai' THEN qt.question_id IS NULL
            ELSE
              qt.question_id IS NOT NULL
              AND (p_topic_id IS NULL OR qt.topic_id = p_topic_id)
              AND (p_category_id IS NULL OR qt.category_id = p_category_id)
              AND (p_section_id IS NULL OR qt.section_id = p_section_id)
              AND (p_subsection_id IS NULL OR qt.subsection_id = p_subsection_id)
          END
      -- "Đã quét" = đã có dòng finding ở BẤT KỲ lượt nào. Cố ý không phân biệt
      -- finding đã xử lý hay chưa: cái ta muốn tránh là trả tiền cho model hai
      -- lần trên cùng một câu, còn việc duyệt xong hay chưa là chuyện khác và
      -- đã có cột `trang_thai` lo.
      AND (
        NOT p_bo_qua_da_quet
        OR NOT EXISTS (
          SELECT 1 FROM public.question_audit_findings f WHERE f.question_id = q.id
        )
      )
  )
  SELECT
    (SELECT COUNT(*)::integer FROM ung_vien),
    ARRAY(SELECT id FROM ung_vien ORDER BY id OFFSET p_offset LIMIT p_limit)
  INTO v_total, v_ids;

  RETURN jsonb_build_object(
    'ids', to_jsonb(COALESCE(v_ids, ARRAY[]::text[])),
    -- Số câu của cả phạm vi SAU khi đã trừ nhóm bỏ qua, TRƯỚC khi cắt theo
    -- offset/limit. Route dùng nó để nói "còn N câu nữa" thay vì im lặng.
    'total', COALESCE(v_total, 0),
    'offset', p_offset
  );
END;
$$;

CREATE OR REPLACE VIEW public.v_block_question_coverage WITH (security_invoker = true) AS
SELECT
  kb.id AS knowledge_block_id,
  kb.theory_id,
  kb.title AS block_title,
  kb.block_type,
  COUNT(DISTINCT qkl.question_id) AS mapped_questions
FROM public.knowledge_blocks kb
LEFT JOIN public.question_knowledge_links qkl ON qkl.knowledge_block_id = kb.id
GROUP BY kb.id, kb.theory_id, kb.title, kb.block_type;

DROP FUNCTION IF EXISTS public.dismiss_question_duplicate_pairs(text[], text[], boolean);
DROP FUNCTION IF EXISTS public.merge_duplicate_questions(text[], text[]);
DROP FUNCTION IF EXISTS public.get_question_duplicate_queue();
DROP FUNCTION IF EXISTS public.record_question_duplicate_scan(text, text, integer, integer, jsonb);
DROP TABLE IF EXISTS public.question_duplicate_pairs;
DROP TABLE IF EXISTS public.question_duplicate_runs;
ALTER TABLE public.questions DROP COLUMN IF EXISTS merged_into, DROP COLUMN IF EXISTS merged_at;

NOTIFY pgrst, 'reload schema';
COMMIT;
