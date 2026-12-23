-- 20261224_sgk_knowledge_tree_rollback.sql
--
-- Gỡ cây SGK mở rộng và liên kết tự động, trả khung chương, bài về như trước 20261224.
--
-- KHÔNG trả lại policy "Allow all" trên bảng bài học: đó là lỗ hổng để người chưa đăng
-- nhập sửa, xoá bài học, không phải hành vi cần giữ. Quyền đọc bài đã xuất bản và quyền
-- ghi của quản trị vẫn như sau 20261224; code cũ chạy bình thường với các quyền này.
--
-- TỪ CHỐI CHẠY khi đã có người soạn nội dung vào khung bài, hoặc gắn tay câu hỏi, bài
-- tập vào đó: hoàn tác lúc ấy là xoá công sức đó.
--
-- Gộp lại code cũ TRƯỚC rồi mới chạy file này.

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.theories t
    WHERE t.id LIKE 'outline-%'
      AND (t.content_md IS NOT NULL OR t.is_published
           OR EXISTS (SELECT 1 FROM public.knowledge_blocks b WHERE b.theory_id = t.id))
  ) THEN
    RAISE EXCEPTION 'HOAN_TAC: có khung bài đã được soạn nội dung, dừng';
  END IF;
  IF EXISTS (SELECT 1 FROM public.question_knowledge_links l
             WHERE l.theory_id LIKE 'outline-%' AND l.source <> 'taxonomy_rule')
     OR EXISTS (SELECT 1 FROM public.homework_knowledge_targets h WHERE h.theory_id LIKE 'outline-%')
     OR EXISTS (SELECT 1 FROM public.assignment_knowledge_targets a WHERE a.theory_id LIKE 'outline-%') THEN
    RAISE EXCEPTION 'HOAN_TAC: có câu hỏi hoặc bài tập gắn tay vào khung bài, dừng';
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_sgk_links_taxonomy_ins ON public.question_taxonomy;
DROP TRIGGER IF EXISTS trg_sgk_links_taxonomy_upd ON public.question_taxonomy;
DROP TRIGGER IF EXISTS trg_sgk_links_taxonomy_del ON public.question_taxonomy;
DROP TRIGGER IF EXISTS trg_sgk_links_question_ins ON public.questions;
DROP TRIGGER IF EXISTS trg_sgk_links_question_upd ON public.questions;
DROP TRIGGER IF EXISTS trg_sgk_links_answers_ins ON public.answers;
DROP TRIGGER IF EXISTS trg_sgk_links_drop_demoted ON public.question_knowledge_links;

CREATE OR REPLACE FUNCTION public.get_my_exam_answer_metadata(p_attempt_id text DEFAULT NULL)
RETURNS TABLE (
  attempt_id text,
  question_id text,
  is_correct boolean,
  difficulty integer,
  cognitive_level text,
  topic_id text,
  topic_name text,
  category_id text,
  category_name text,
  section_id text,
  section_name text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    sa.attempt_id,
    sa.question_id,
    sa.is_correct,
    q.difficulty,
    q.cognitive_level,
    taxonomy.topic_id,
    taxonomy.topic_name,
    taxonomy.category_id,
    taxonomy.category_name,
    taxonomy.section_id,
    taxonomy.section_name
  FROM public.student_answers sa
  JOIN public.exam_attempts ea ON ea.id = sa.attempt_id
  JOIN public.exams e ON e.id = ea.exam_id
  JOIN public.questions q ON q.id = sa.question_id
  LEFT JOIN LATERAL (
    SELECT
      t.id AS topic_id,
      t.name AS topic_name,
      c.id AS category_id,
      c.name AS category_name,
      s.id AS section_id,
      s.name AS section_name
    FROM public.question_taxonomy qt
    LEFT JOIN public.topics t ON t.id = qt.topic_id
    LEFT JOIN public.categories c ON c.id = qt.category_id
    LEFT JOIN public.sections s ON s.id = qt.section_id
    WHERE qt.question_id = sa.question_id
    ORDER BY qt.question_id
    LIMIT 1
  ) taxonomy ON true
  WHERE auth.uid() IS NOT NULL
    AND ea.student_id = auth.uid()
    AND ea.status IN ('submitted', 'graded')
    AND (
      e.exam_mode = 'practice'
      OR (
        e.exam_mode = 'simulation'
        AND ea.grading_status = 'completed'
        AND COALESCE(e.show_results_immediately, false)
        AND COALESCE(e.allow_review, false)
      )
    )
    AND (p_attempt_id IS NULL OR ea.id = p_attempt_id);
$$;

CREATE OR REPLACE FUNCTION public.get_my_safe_bookmarks()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  bookmark_row record;
  v_reveal boolean;
  v_answers jsonb;
  v_taxonomy jsonb;
  v_result jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  FOR bookmark_row IN
    SELECT
      qb.id AS bookmark_id,
      qb.question_id,
      qb.note,
      qb.created_at,
      q.content,
      q.question_type,
      q.explanation
    FROM public.question_bookmarks qb
    JOIN public.questions q ON q.id = qb.question_id
    WHERE qb.user_id = auth.uid()
    ORDER BY qb.created_at DESC, qb.id
  LOOP
    IF NOT public.can_access_question_content(bookmark_row.question_id) THEN
      CONTINUE;
    END IF;
    v_reveal := public.can_reveal_question_key(bookmark_row.question_id);

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'content', a.content,
        'is_correct', CASE WHEN v_reveal THEN a.is_correct ELSE false END,
        'order_index', a.order_index
      ) ORDER BY a.order_index, a.id
    ), '[]'::jsonb)
    INTO v_answers
    FROM public.answers a
    WHERE a.question_id = bookmark_row.question_id
      AND (v_reveal OR bookmark_row.question_type IN ('multiple_choice', 'true_false'));

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'topic', CASE WHEN t.id IS NULL THEN NULL ELSE jsonb_build_object('id', t.id, 'name', t.name) END,
      'category', CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object('id', c.id, 'name', c.name) END
    )), '[]'::jsonb)
    INTO v_taxonomy
    FROM public.question_taxonomy qt
    LEFT JOIN public.topics t ON t.id = qt.topic_id
    LEFT JOIN public.categories c ON c.id = qt.category_id
    WHERE qt.question_id = bookmark_row.question_id;

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'id', bookmark_row.bookmark_id,
      'question_id', bookmark_row.question_id,
      'note', bookmark_row.note,
      'created_at', bookmark_row.created_at,
      'question', jsonb_build_object(
        'id', bookmark_row.question_id,
        'content', bookmark_row.content,
        'explanation', CASE WHEN v_reveal THEN bookmark_row.explanation ELSE NULL END,
        'answers', v_answers,
        'taxonomy', v_taxonomy,
        'answer_key_revealed', v_reveal
      )
    ));
  END LOOP;

  RETURN v_result;
END;
$$;

DROP FUNCTION IF EXISTS public.get_sgk_tree();
DROP FUNCTION IF EXISTS public.sgk_place_of_question(text);
DROP FUNCTION IF EXISTS public.sync_sgk_question_links(text, integer);
DROP FUNCTION IF EXISTS public.sgk_ensure_outlines();
DROP FUNCTION IF EXISTS public.sgk_drop_demoted_link();
DROP FUNCTION IF EXISTS public.sgk_links_after_rows();
DROP FUNCTION IF EXISTS public.sgk_links_after_question_edit();
DROP FUNCTION IF EXISTS public.sgk_apply_question_links(text[]);
DROP FUNCTION IF EXISTS public.sgk_classify_questions(text[]);
DROP FUNCTION IF EXISTS public.sgk_question_document(text, text, text);
DROP TABLE IF EXISTS public.sgk_content_rules;
DROP TABLE IF EXISTS public.sgk_taxonomy_map;

-- Trước 20261224 không có liên kết nào mang source = 'taxonomy_rule'.
DELETE FROM public.question_knowledge_links WHERE source = 'taxonomy_rule' AND link_type = 'primary';
DELETE FROM public.theories WHERE id LIKE 'outline-%';

INSERT INTO public.categories (id, topic_id, name, order_index) VALUES
  ('sgk-l10-c01', 'sgk-lop10', 'Chương 1. Mệnh đề và tập hợp', 1),
  ('sgk-l10-c02', 'sgk-lop10', 'Chương 2. Bất phương trình và hệ bất phương trình bậc nhất hai ẩn', 2),
  ('sgk-l11-c01', 'sgk-lop11', 'Chương 1. Hàm số lượng giác và phương trình lượng giác', 1),
  ('sgk-l11-c02', 'sgk-lop11', 'Chương 2. Dãy số. Cấp số cộng và cấp số nhân', 2),
  ('sgk-l12-c01', 'sgk-lop12', 'Chương 1. Ứng dụng đạo hàm', 1),
  ('sgk-l12-c02', 'sgk-lop12', 'Chương 2. Vectơ và hệ trục toạ độ trong không gian', 2),
  ('sgk-l12-c03', 'sgk-lop12', 'Chương 3. Thống kê', 3),
  ('sgk-l12-pl', 'sgk-lop12', 'Phụ lục. Kiến thức nền', 90)
ON CONFLICT (id) DO UPDATE
  SET name = EXCLUDED.name, topic_id = EXCLUDED.topic_id, order_index = EXCLUDED.order_index;

INSERT INTO public.sections (id, category_id, topic_id, name, order_index) VALUES
  ('sgk-l10-c01--bai01-menh-de', 'sgk-l10-c01', 'sgk-lop10', 'MỆNH ĐỀ', 0),
  ('sgk-l10-c01--bai02-tap-hop-va-cac-phep-toan', 'sgk-l10-c01', 'sgk-lop10', 'TẬP HỢP VÀ CÁC PHÉP TOÁN TRÊN TẬP HỢP', 1),
  ('sgk-l10-c02--bai03-bat-phuong-trinh-bac-nhat-hai-an', 'sgk-l10-c02', 'sgk-lop10', 'BẤT PHƯƠNG TRÌNH BẬC NHẤT HAI ẨN', 0),
  ('sgk-l10-c02--bai04-he-bat-phuong-trinh-bac-nhat-hai-an', 'sgk-l10-c02', 'sgk-lop10', 'HỆ BẤT PHƯƠNG TRÌNH BẬC NHẤT HAI ẨN', 1),
  ('sgk-l11-c01--bai01-gia-tri-luong-giac-cua-goc-luong-giac', 'sgk-l11-c01', 'sgk-lop11', 'GIÁ TRỊ LƯỢNG GIÁC CỦA GÓC LƯỢNG GIÁC', 0),
  ('sgk-l11-c01--bai02-cong-thuc-luong-giac', 'sgk-l11-c01', 'sgk-lop11', 'CÔNG THỨC LƯỢNG GIÁC', 1),
  ('sgk-l11-c01--bai03-ham-so-luong-giac-va-do-thi', 'sgk-l11-c01', 'sgk-lop11', 'HÀM SỐ LƯỢNG GIÁC VÀ ĐỒ THỊ', 2),
  ('sgk-l11-c01--bai04-phuong-trinh-luong-giac-co-ban', 'sgk-l11-c01', 'sgk-lop11', 'PHƯƠNG TRÌNH LƯỢNG GIÁC CƠ BẢN', 3),
  ('sgk-l11-c02--bai05-day-so', 'sgk-l11-c02', 'sgk-lop11', 'DÃY SỐ', 0),
  ('sgk-l11-c02--bai06-cap-so-cong', 'sgk-l11-c02', 'sgk-lop11', 'CẤP SỐ CỘNG', 1),
  ('sgk-l11-c02--bai07-cap-so-nhan', 'sgk-l11-c02', 'sgk-lop11', 'CẤP SỐ NHÂN', 2),
  ('sgk-l11-c02--bai-tap-cuoi-chuong02', 'sgk-l11-c02', 'sgk-lop11', 'BÀI TẬP CUỐI CHƯƠNG II', 3),
  ('sgk-l12-c01-tinh-don-dieu-cua-ham-so-w2k0', 'sgk-l12-c01', 'sgk-lop12', 'TÍNH ĐƠN ĐIỆU CỦA HÀM SỐ', 0),
  ('sgk-l12-c01-bai01', 'sgk-l12-c01', 'sgk-lop12', 'Bài 1. Ôn tập đạo hàm', 1),
  ('sgk-l12-c01-bai03', 'sgk-l12-c01', 'sgk-lop12', 'Bài 3. Cực trị của hàm số', 3),
  ('sgk-l12-c01--bai05-duong-tiem-can-cua-do-thi-ham-so', 'sgk-l12-c01', 'sgk-lop12', 'ĐƯỜNG TIỆM CẬN CỦA ĐỒ THỊ HÀM SỐ', 4),
  ('sgk-l12-c01-bai04', 'sgk-l12-c01', 'sgk-lop12', 'Bài 4. Giá trị lớn nhất, giá trị nhỏ nhất của hàm số', 4),
  ('sgk-l12-c01--bai06-khao-sat-su-bien-thien-va-ve-do-thi-ham-so', 'sgk-l12-c01', 'sgk-lop12', 'KHẢO SÁT SỰ BIẾN THIÊN VÀ VẼ ĐỒ THỊ HÀM SỐ', 5),
  ('sgk-l12-c01--bai07-ung-dung-dao-ham-giai-bai-toan-thuc-te', 'sgk-l12-c01', 'sgk-lop12', 'ỨNG DỤNG ĐẠO HÀM GIẢI BÀI TOÁN THỰC TẾ', 6),
  ('sgk-l12-c02--bai01-vecto-trong-khong-gian', 'sgk-l12-c02', 'sgk-lop12', 'VECTƠ TRONG KHÔNG GIAN', 0),
  ('sgk-l12-c02--bai02-he-truc-toa-do-trong-khong-gian', 'sgk-l12-c02', 'sgk-lop12', 'HỆ TRỤC TOẠ ĐỘ TRONG KHÔNG GIAN', 1),
  ('sgk-l12-c02--bai03-bieu-thuc-toa-do-cua-cac-phep-toan-vecto', 'sgk-l12-c02', 'sgk-lop12', 'BIỂU THỨC TOẠ ĐỘ CỦA CÁC PHÉP TOÁN VECTƠ', 2),
  ('sgk-l12-c02--bai04-bai-tap-cuoi-chuong', 'sgk-l12-c02', 'sgk-lop12', 'HỆ THỐNG HÓA VÀ BÀI TẬP CUỐI CHƯƠNG', 3),
  ('sgk-l12-c03--bai01-khoang-bien-thien-va-khoang-tu-phan-vi', 'sgk-l12-c03', 'sgk-lop12', 'KHOẢNG BIẾN THIÊN VÀ KHOẢNG TỨ PHÂN VỊ CỦA MẪU SỐ LIỆU GHÉP NHÓM', 0),
  ('sgk-l12-c03--bai02-phuong-sai-va-do-lech-chuan', 'sgk-l12-c03', 'sgk-lop12', 'PHƯƠNG SAI VÀ ĐỘ LỆCH CHUẨN CỦA MẪU SỐ LIỆU GHÉP NHÓM', 1),
  ('sgk-l12-c03--bai03-bai-tap-cuoi-chuong', 'sgk-l12-c03', 'sgk-lop12', 'HỆ THỐNG HÓA VÀ BÀI TẬP CUỐI CHƯƠNG', 2),
  ('sgk-l12-pl--phu-luc-a-hinh-hoc-thcs', 'sgk-l12-pl', 'sgk-lop12', 'HÌNH HỌC THCS CẦN NHỚ', 0),
  ('sgk-l12-pl--phu-luc-b-dai-so-toi-uu-lop10', 'sgk-l12-pl', 'sgk-lop12', 'HỆ THỨC LƯỢNG, HỆ PHƯƠNG TRÌNH VÀ TỐI ƯU LỚP 10', 1),
  ('sgk-l12-pl--phu-luc-c-conic-lop10', 'sgk-l12-pl', 'sgk-lop12', 'BA ĐƯỜNG CONIC LỚP 10', 2)
ON CONFLICT (id) DO UPDATE
  SET name = EXCLUDED.name, category_id = EXCLUDED.category_id,
      topic_id = EXCLUDED.topic_id, order_index = EXCLUDED.order_index;

UPDATE public.theories SET section_id = 'sgk-l12-c01-bai03'
WHERE id = 'd880b731-d9f4-46c1-8e05-3099c77a418a';

DELETE FROM public.sections s
WHERE s.id LIKE 'sgk-%'
  AND NOT EXISTS (SELECT 1 FROM public.theories t WHERE t.section_id = s.id)
  AND NOT EXISTS (SELECT 1 FROM public.question_taxonomy qt WHERE qt.section_id = s.id);
DELETE FROM public.categories c
WHERE c.id LIKE 'sgk-%'
  AND NOT EXISTS (SELECT 1 FROM public.sections s WHERE s.category_id = c.id);

DROP POLICY IF EXISTS "Read sgk topics" ON public.topics;
DROP POLICY IF EXISTS "Read sgk categories" ON public.categories;
DROP POLICY IF EXISTS "Read sgk sections" ON public.sections;
DROP POLICY IF EXISTS "Staff read subsections" ON public.subsections;
DROP POLICY IF EXISTS "Staff read question_taxonomy" ON public.question_taxonomy;
CREATE POLICY "Anyone authenticated can read topics" ON public.topics FOR SELECT TO authenticated USING (true);
CREATE POLICY "Anyone authenticated can read categories" ON public.categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "Anyone authenticated can read sections" ON public.sections FOR SELECT TO authenticated USING (true);
CREATE POLICY "Anyone authenticated can read subsections" ON public.subsections FOR SELECT TO authenticated USING (true);
CREATE POLICY "Anyone authenticated can read question_taxonomy" ON public.question_taxonomy FOR SELECT TO authenticated USING (true);

COMMIT;
