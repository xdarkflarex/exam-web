-- 20261230_question_duplicates.sql
--
-- QUÉT CÂU TRÙNG: nơi lưu kết quả quét, và đánh dấu gộp. Thiết kế và số đo ở
-- docs/DUPLICATE_SCAN_PLAN.md mục 5.
--
--   1. `questions.merged_into`: câu đã gộp trỏ về câu giữ lại. GỘP LÀ ẨN KHỎI CHỖ CHỌN
--      CÂU, KHÔNG XOÁ: đề cũ, bài cũ và lịch sử làm bài giữ nguyên. Xoá một câu sẽ kéo
--      theo bài làm của học sinh, và question-bank sẽ đẩy câu đó lên lại.
--   2. Hai bảng kết quả quét, chỉ service_role chạm tới.
--   3. Bốn RPC cho `/api/admin/questions/duplicates`.
--   4. Câu đã gộp không ra tự luyện, không vào số đếm, không gửi đi rà soát bằng AI.
--   5. Tự luyện không đưa ra bản trùng của câu nằm trong đề Riêng hay bài tập về nhà.
--      Trước file này nó chỉ loại đúng mã câu, nên một bản chép vẫn ra và được chấm,
--      tức là lộ đáp án của đề Riêng.
--
-- THỨ TỰ: chạy file này TRƯỚC khi đẩy code. Code cũ chạy bình thường trên database mới.
--
-- Trước: supabase/preflight/20261230_question_duplicates_preflight.sql
-- Sau:   supabase/preflight/20261230_question_duplicates_postflight.sql
-- HOÀN TÁC: supabase/rollback/20261230_question_duplicates_rollback.sql

BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  v_bad text;
BEGIN
  SELECT string_agg(t.sig || ' = ' || COALESCE(md5(translate(p.prosrc, E' \t\r\n', '')), 'THIẾU'), '; ')
  INTO v_bad
  FROM (VALUES
    ('public.lesson_practice_pool_internal(text)', 'dabeec91395126c13e06e52631a560d1'),
    ('public.get_sgk_tree()', '6f57bfbab3fe795ac5a2d145ae388b74'),
    ('public.question_audit_select_scope(text, text, text, text, text, integer, integer, boolean)', 'c08050a0fb2afbb5b4b4fda97fad1a78')
  ) AS t(sig, want)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
  WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'TIEN_KIEM: hàm trên database không phải bản repo, dừng: %', v_bad;
  END IF;
END;
$$;

-- ── 1. Đánh dấu gộp ────────────────────────────────────────────────────────────────
-- Câu giữ lại bị xoá thì các câu đã gộp vào nó tự hiện lại, không mất câu nào.
ALTER TABLE public.questions
  ADD COLUMN merged_into text REFERENCES public.questions(id) ON DELETE SET NULL,
  ADD COLUMN merged_at timestamptz,
  ADD CONSTRAINT questions_not_merged_into_itself CHECK (merged_into <> id);

CREATE INDEX questions_merged_into_idx ON public.questions (merged_into) WHERE merged_into IS NOT NULL;

COMMENT ON COLUMN public.questions.merged_into IS
  'Câu giữ lại khi câu này đã gộp vì trùng. Khác NULL là ẩn khỏi chỗ chọn câu, KHÔNG phải đã xoá: '
  'đề cũ và bài cũ vẫn dùng câu này. Chỉ một tầng. Ghi qua merge_duplicate_questions. 20261230.';

-- ── 2. Kết quả quét ────────────────────────────────────────────────────────────────
CREATE TABLE public.question_duplicate_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL CHECK (source IN ('dinh_ky', 'tay')),
  rules_version text NOT NULL,
  scanned integer NOT NULL,
  pair_count integer NOT NULL,
  new_count integer NOT NULL,
  duration_ms integer NOT NULL,
  finished_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.question_duplicate_runs IS
  'Mỗi lượt quét câu trùng đã xong. Lượt lỗi không có dòng: trang duyệt thấy lượt gần nhất đã cũ. 20261230.';

-- Mỗi cặp một dòng, `a_id` đứng trước `b_id` theo mã ký tự (COLLATE "C"), giống phép so
-- chuỗi của JavaScript. Thứ tự mặc định của database xếp "ĐS" khác hẳn.
CREATE TABLE public.question_duplicate_pairs (
  a_id text NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  b_id text NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  kind text NOT NULL
    CHECK (kind IN ('trung', 'viet_khac', 'lech_dap_an', 'nhin_hinh', 'mot_phan', 'khac_dang')),
  reason text NOT NULL,
  similarity real NOT NULL,
  -- Chỗ lệch giữa hai câu, `PairDifference[]` trong src/lib/questions/duplicates/rules.ts.
  differences jsonb NOT NULL CHECK (jsonb_typeof(differences) = 'array'),
  -- Dấu vân tay nội dung lúc quét (`contentHash`). Khác nội dung hiện tại nghĩa là câu đã sửa.
  a_hash text NOT NULL,
  b_hash text NOT NULL,
  found_at timestamptz NOT NULL DEFAULT now(),
  -- Thầy bấm "Không phải trùng".
  dismissed_at timestamptz,
  PRIMARY KEY (a_id, b_id),
  CHECK (a_id COLLATE "C" < b_id COLLATE "C")
);

CREATE INDEX question_duplicate_pairs_b_idx ON public.question_duplicate_pairs (b_id);

COMMENT ON TABLE public.question_duplicate_pairs IS
  'Cặp câu máy nghi là trùng, và quyết định "không phải trùng" của thầy. Gộp thì ghi ở '
  'questions.merged_into, không ghi ở đây. 20261230.';

-- Không policy nào: chỉ route quản trị, chạy bằng service_role, chạm tới.
ALTER TABLE public.question_duplicate_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_duplicate_pairs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.question_duplicate_runs, public.question_duplicate_pairs
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.question_duplicate_runs, public.question_duplicate_pairs TO service_role;

-- ── 3. RPC ─────────────────────────────────────────────────────────────────────────
-- Ghi một lượt quét. Lượt nào cũng quét cả kho nên `p_pairs` là toàn bộ cặp hiện có: cặp
-- chưa duyệt mà không còn được báo thì bỏ đi.
CREATE FUNCTION public.record_question_duplicate_scan(
  p_source text, p_rules_version text, p_scanned integer, p_duration_ms integer, p_pairs jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_total integer;
  v_new integer;
BEGIN
  IF jsonb_typeof(p_pairs) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'INVALID_PAIRS';
  END IF;

  -- Vercel có thể gửi một lượt hai lần. Hai lượt xếp hàng ở đây chứ không giẫm lên nhau.
  LOCK TABLE public.question_duplicate_pairs IN SHARE ROW EXCLUSIVE MODE;

  WITH incoming AS (
    SELECT item.*
    FROM jsonb_to_recordset(p_pairs) AS item(
      a text, b text, kind text, reason text, similarity real, differences jsonb, a_hash text, b_hash text)
    -- Câu bị xoá trong lúc đang quét thì bỏ qua, không làm hỏng cả lượt.
    WHERE (SELECT count(*) FROM public.questions q WHERE q.id IN (item.a, item.b)) = 2
  ), gone AS (
    DELETE FROM public.question_duplicate_pairs pair
    WHERE pair.dismissed_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM incoming WHERE incoming.a = pair.a_id AND incoming.b = pair.b_id)
      -- Câu đã gộp không được quét, nên vắng mặt không có nghĩa là hết trùng.
      AND NOT EXISTS (
        SELECT 1 FROM public.questions q
        WHERE q.id IN (pair.a_id, pair.b_id) AND q.merged_into IS NOT NULL)
  )
  INSERT INTO public.question_duplicate_pairs AS pair
    (a_id, b_id, kind, reason, similarity, differences, a_hash, b_hash)
  SELECT a, b, kind, reason, similarity, differences, a_hash, b_hash
  FROM incoming
  ON CONFLICT (a_id, b_id) DO UPDATE
  SET kind = EXCLUDED.kind,
      reason = EXCLUDED.reason,
      similarity = EXCLUDED.similarity,
      differences = EXCLUDED.differences,
      a_hash = EXCLUDED.a_hash,
      b_hash = EXCLUDED.b_hash,
      -- "Không phải trùng" chỉ đúng với nội dung lúc thầy quyết. Câu đã sửa thì hỏi lại.
      dismissed_at = CASE
        WHEN (pair.a_hash, pair.b_hash) = (EXCLUDED.a_hash, EXCLUDED.b_hash) THEN pair.dismissed_at END,
      found_at = CASE
        WHEN (pair.a_hash, pair.b_hash) = (EXCLUDED.a_hash, EXCLUDED.b_hash) THEN pair.found_at ELSE now() END;

  SELECT count(*), count(*) FILTER (WHERE pair.found_at = now())
  INTO v_total, v_new
  FROM public.question_duplicate_pairs pair
  JOIN public.questions a ON a.id = pair.a_id AND a.merged_into IS NULL
  JOIN public.questions b ON b.id = pair.b_id AND b.merged_into IS NULL
  WHERE pair.dismissed_at IS NULL;

  INSERT INTO public.question_duplicate_runs (source, rules_version, scanned, pair_count, new_count, duration_ms)
  VALUES (p_source, p_rules_version, p_scanned, v_total, v_new, p_duration_ms);

  RETURN jsonb_build_object('scanned', p_scanned, 'pairs', v_total, 'new', v_new);
END;
$$;

-- Mọi thứ trang duyệt cần, trong một lần đọc: các cặp chờ duyệt và nội dung các câu đó.
-- Trả một giá trị jsonb nên không đụng trần 1000 dòng của PostgREST. Nhiều nhất 1500 cặp, để
-- lỡ nhập lại cả kho thì trang vẫn mở được (Vercel chặn phản hồi quá 4,5 MB); duyệt bớt thì
-- phần còn lại hiện ra. Thứ tự loại phải khớp KIND_ORDER trong duplicates/scan.ts.
CREATE FUNCTION public.get_question_duplicate_queue()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH pending AS (
    SELECT pair.*
    FROM public.question_duplicate_pairs pair
    JOIN public.questions a ON a.id = pair.a_id AND a.merged_into IS NULL
    JOIN public.questions b ON b.id = pair.b_id AND b.merged_into IS NULL
    WHERE pair.dismissed_at IS NULL
  ), shown AS (
    SELECT * FROM pending
    ORDER BY array_position(
        ARRAY['lech_dap_an', 'trung', 'viet_khac', 'nhin_hinh', 'mot_phan', 'khac_dang'], kind),
      similarity DESC, a_id COLLATE "C", b_id COLLATE "C"
    LIMIT 1500
  )
  SELECT jsonb_build_object(
    'run', (
      SELECT to_jsonb(run) FROM public.question_duplicate_runs run ORDER BY run.finished_at DESC LIMIT 1
    ),
    'pending_count', (SELECT count(*) FROM pending),
    'merged_count', (SELECT count(*) FROM public.questions WHERE merged_into IS NOT NULL),
    'pairs', (SELECT COALESCE(jsonb_agg(to_jsonb(shown)), '[]'::jsonb) FROM shown),
    'questions', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', q.id,
        'question_type', q.question_type,
        'content', q.content,
        'source_exam', q.source_exam,
        'tikz_code', q.tikz_code,
        'tikz_image_url', q.tikz_image_url,
        'created_at', q.created_at,
        'has_solution', COALESCE(btrim(q.explanation), '') <> '' OR COALESCE(btrim(q.solution), '') <> '',
        'uses', (SELECT count(*) FROM public.exam_questions used WHERE used.question_id = q.id)
              + (SELECT count(*) FROM public.homework_questions used WHERE used.question_id = q.id),
        -- Hai bản của một câu có thể được phân loại khác nhau; gộp là chọn một.
        'taxonomy', (
          SELECT NULLIF(concat_ws(' › ', category.name, section.name, subsection.name), '')
          FROM public.question_taxonomy place
          LEFT JOIN public.categories category ON category.id = place.category_id
          LEFT JOIN public.sections section ON section.id = place.section_id
          LEFT JOIN public.subsections subsection ON subsection.id = place.subsection_id
          WHERE place.question_id = q.id
          LIMIT 1
        ),
        'answers', (
          SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', answer.id, 'content', answer.content, 'is_correct', answer.is_correct
          ) ORDER BY answer.order_index, answer.id), '[]'::jsonb)
          FROM public.answers answer WHERE answer.question_id = q.id
        )
      )), '[]'::jsonb)
      FROM public.questions q
      WHERE q.id IN (SELECT a_id FROM shown UNION SELECT b_id FROM shown)
    )
  );
$$;

-- Gộp `p_drop[i]` vào `p_keep[i]`, tất cả hoặc không câu nào. Hoàn tác là đặt lại hai cột
-- về NULL; `merged_at` giống nhau cho cả lượt nên hoàn tác được trọn một lượt.
CREATE FUNCTION public.merge_duplicate_questions(p_drop text[], p_keep text[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ids text[] := p_drop || p_keep;
BEGIN
  IF COALESCE(cardinality(p_drop), 0) = 0
     OR cardinality(p_drop) IS DISTINCT FROM cardinality(p_keep)
     OR array_position(v_ids, NULL) IS NOT NULL
     OR p_drop && p_keep
     OR (SELECT count(DISTINCT id) FROM unnest(p_drop) id) <> cardinality(p_drop) THEN
    RAISE EXCEPTION 'INVALID_MERGE';
  END IF;

  -- Khoá trước rồi mới kiểm, theo thứ tự cố định để hai lượt gộp không khoá chéo nhau.
  PERFORM 1 FROM public.questions WHERE id = ANY (v_ids) ORDER BY id FOR UPDATE;
  IF (SELECT count(*) FROM public.questions WHERE id = ANY (v_ids) AND merged_into IS NULL)
     <> (SELECT count(DISTINCT id) FROM unnest(v_ids) id) THEN
    RAISE EXCEPTION 'QUESTION_GONE_OR_MERGED';
  END IF;

  -- Chỉ một tầng: câu từng gộp vào câu sắp ẩn thì trỏ thẳng tới câu giữ lại.
  UPDATE public.questions older
  SET merged_into = wanted.keep_id
  FROM unnest(p_drop, p_keep) AS wanted(drop_id, keep_id)
  WHERE older.merged_into = wanted.drop_id;

  UPDATE public.questions q
  SET merged_into = wanted.keep_id, merged_at = now()
  FROM unnest(p_drop, p_keep) AS wanted(drop_id, keep_id)
  WHERE q.id = wanted.drop_id;

  RETURN jsonb_build_object('merged', cardinality(p_drop), 'merged_at', now());
END;
$$;

-- "Không phải trùng" cho nhiều cặp một lúc, và rút lại quyết định đó.
CREATE FUNCTION public.dismiss_question_duplicate_pairs(p_a text[], p_b text[], p_dismissed boolean)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH changed AS (
    UPDATE public.question_duplicate_pairs pair
    SET dismissed_at = CASE WHEN p_dismissed THEN now() END
    FROM unnest(p_a, p_b) AS wanted(a_id, b_id)
    WHERE pair.a_id = wanted.a_id AND pair.b_id = wanted.b_id
    RETURNING 1
  )
  SELECT count(*)::integer FROM changed;
$$;

REVOKE ALL ON FUNCTION public.record_question_duplicate_scan(text, text, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_question_duplicate_queue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.merge_duplicate_questions(text[], text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dismiss_question_duplicate_pairs(text[], text[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_question_duplicate_scan(text, text, integer, integer, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_question_duplicate_queue() TO service_role;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_questions(text[], text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.dismiss_question_duplicate_pairs(text[], text[], boolean) TO service_role;

-- ── 4. Tự luyện theo bài ───────────────────────────────────────────────────────────
-- Bản 20261228 chỉ khác ở phần `certain`, `suspected` và điều kiện `merged_into`.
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
  JOIN public.questions question ON question.id = link.question_id AND question.merged_into IS NULL
  -- Chính câu này và các bản đã gộp vào nó: chắc chắn là một câu.
  CROSS JOIN LATERAL (
    SELECT array_agg(copy.id) AS ids
    FROM public.questions copy
    WHERE copy.id = question.id OR copy.merged_into = question.id
  ) certain
  -- Thêm các bản máy nghi là trùng mà thầy chưa duyệt. Chỉ dùng để LOẠI câu: thà bớt một
  -- câu tự luyện còn hơn phát đáp án của đề Riêng. Cặp `khac_dang` thầy giữ cả hai vẫn là
  -- một bài toán ở hai dạng, nên duyệt rồi vẫn tính.
  CROSS JOIN LATERAL (
    SELECT certain.ids || ARRAY(
      SELECT CASE WHEN pair.a_id = ANY (certain.ids) THEN pair.b_id ELSE pair.a_id END
      FROM public.question_duplicate_pairs pair
      WHERE (pair.a_id = ANY (certain.ids) OR pair.b_id = ANY (certain.ids))
        AND (pair.dismissed_at IS NULL OR pair.kind = 'khac_dang')
        AND pair.kind <> 'mot_phan'
    ) AS ids
  ) suspected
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
      WHERE used.question_id = ANY (suspected.ids)
        AND NOT exam.is_public
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.homework_questions used WHERE used.question_id = ANY (suspected.ids)
    )
    AND (
      viewer.whole_bank
      OR EXISTS (
        SELECT 1
        FROM public.exam_questions used
        JOIN public.exams exam ON exam.id = used.exam_id
        WHERE used.question_id = ANY (certain.ids)
          AND exam.is_public
          AND exam.is_published
          AND exam.exam_mode = 'simulation'
      )
    );
$$;

-- ── 5. Số đếm của quản trị ─────────────────────────────────────────────────────────
-- Bản 20261224, thêm phép nối với `questions` để không đếm câu đã gộp.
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
    JOIN public.questions q ON q.id = l.question_id AND q.merged_into IS NULL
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

-- `CREATE OR REPLACE VIEW` thay cả danh sách tuỳ chọn, nên phải viết lại security_invoker.
CREATE OR REPLACE VIEW public.v_block_question_coverage WITH (security_invoker = true) AS
SELECT
  kb.id AS knowledge_block_id,
  kb.theory_id,
  kb.title AS block_title,
  kb.block_type,
  COUNT(DISTINCT q.id) AS mapped_questions
FROM public.knowledge_blocks kb
LEFT JOIN public.question_knowledge_links qkl ON qkl.knowledge_block_id = kb.id
LEFT JOIN public.questions q ON q.id = qkl.question_id AND q.merged_into IS NULL
GROUP BY kb.id, kb.theory_id, kb.title, kb.block_type;

-- ── 6. Rà soát bằng AI ─────────────────────────────────────────────────────────────
-- Bản 20260902, thêm `merged_into IS NULL`: không trả tiền cho model đọc câu đã ẩn.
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
      q.merged_into IS NULL
      -- COALESCE để câu có question_type NULL (dữ liệu hỏng) không bị lọc mất:
      -- `NULL <> 'essay'` cho NULL. Ta muốn thấy những dòng đó.
      AND COALESCE(q.question_type, '') <> 'essay'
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

NOTIFY pgrst, 'reload schema';

COMMIT;
