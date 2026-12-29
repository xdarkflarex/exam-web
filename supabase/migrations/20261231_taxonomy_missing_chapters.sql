-- =====================================================================
-- THÊM CÁC CHƯƠNG CÒN THIẾU VÀO CÂY PHÂN LOẠI CŨ
-- =====================================================================
--
-- VẤN ĐỀ (đo trên kho ngày 2026-12-29)
-- 256 câu chưa có phân loại vì cây cũ không có chương để xếp: hệ thức lượng
-- (lớp 10), giới hạn và hàm số liên tục (lớp 11), chuyên đề đồ thị (lớp 11).
-- Hai bài song song và vuông góc của chương Hình học không gian (lớp 11) thiếu
-- dạng, nên câu chỉ dừng được ở mức bài.
--
-- Thêm 4 chương, 11 bài, 12 dạng, và 17 dòng `sgk_taxonomy_map` nối mục mới sang bài SGK.
-- Thiếu dòng nối thì hàm gắn bài đọc nội dung câu mà đoán: đo được 11 câu mất
-- bài hoặc vào nhầm bài (3 câu song song mất bài, 3 câu song song sang chương
-- khác, 5 câu conic rơi về bài tập cuối chương).
--
-- Id cố định, theo khuôn `20260910_them_chuong_day_so.sql`. Không đánh số lại
-- thứ tự của chương có sẵn. Chạy lại được. Không đụng `question_taxonomy`.
--
-- HOÀN TÁC: `supabase/rollback/20261231_taxonomy_missing_chapters_rollback.sql`

BEGIN;

-- ---------------------------------------------------------------------------
-- TIỀN ĐIỀU KIỆN
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_thieu text;
BEGIN
  SELECT string_agg(x.id, ', ') INTO v_thieu
    FROM (VALUES ('a5370b64-b66a-4b18-bdec-2f758809fb80'), ('fe1a5ca5-3579-4978-9a36-8c5793527da5'), ('754f768f-7c80-45a9-b441-d9bc0bb54b0b')) AS x(id)
   WHERE NOT EXISTS (SELECT 1 FROM public.topics t WHERE t.id = x.id);
  IF v_thieu IS NOT NULL THEN RAISE EXCEPTION 'TIEN_KIEM: thiếu chủ đề %', v_thieu; END IF;

  SELECT string_agg(x.id, ', ') INTO v_thieu
    FROM (VALUES ('66f62f0e-d4b7-434a-b173-88a8c8cd3216')) AS x(id)
   WHERE NOT EXISTS (SELECT 1 FROM public.categories t WHERE t.id = x.id);
  IF v_thieu IS NOT NULL THEN RAISE EXCEPTION 'TIEN_KIEM: thiếu chương %', v_thieu; END IF;

  SELECT string_agg(x.id, ', ') INTO v_thieu
    FROM (VALUES
      ('f82c8a8b-03a6-443d-9b27-cab67b307bae'),
      ('2dd07105-d9d2-4efc-b68a-3fddd87b3c42'),
      ('sgk-l10-c03--bai-tap-cuoi-chuong'),
      ('sgk-l10-c03--bai05-gia-tri-luong-giac-0-180'),
      ('sgk-l10-c03--bai06-he-thuc-luong-trong-tam-giac'),
      ('sgk-l11-c05--bai-tap-cuoi-chuong'),
      ('sgk-l11-c05--bai15-gioi-han-cua-day-so'),
      ('sgk-l11-c05--bai16-gioi-han-cua-ham-so'),
      ('sgk-l11-c05--bai17-ham-so-lien-tuc'),
      ('sgk-l10-c07--bai22-ba-duong-conic'),
      ('sgk-l11-c04--bai10-duong-thang-va-mat-phang'),
      ('sgk-l11-c04--bai11-hai-duong-thang-song-song'),
      ('sgk-l11-c04--bai12-duong-thang-song-song-mat-phang'),
      ('sgk-l11-c04--bai13-hai-mat-phang-song-song'),
      ('sgk-l11-c04--bai14-phep-chieu-song-song'),
      ('sgk-l11-c04--bai-tap-cuoi-chuong')
    ) AS x(id)
   WHERE NOT EXISTS (SELECT 1 FROM public.sections t WHERE t.id = x.id);
  IF v_thieu IS NOT NULL THEN RAISE EXCEPTION 'TIEN_KIEM: thiếu bài %', v_thieu; END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- CHƯƠNG
-- ---------------------------------------------------------------------------
INSERT INTO public.categories (id, topic_id, name, order_index)
SELECT x.id, x.topic_id, x.name, x.ord
FROM (VALUES
  ('cat-he-thuc-luong', 'a5370b64-b66a-4b18-bdec-2f758809fb80', 'Hệ thức lượng trong tam giác (Lớp 10)', -1),
  ('cat-gioi-han', 'fe1a5ca5-3579-4978-9a36-8c5793527da5', 'Giới hạn. Hàm số liên tục (Lớp 11)', 4),
  ('cat-he-ba-an', 'fe1a5ca5-3579-4978-9a36-8c5793527da5', 'Chuyên đề 10.1: Hệ phương trình bậc nhất ba ẩn', 7),
  ('cat-do-thi', '754f768f-7c80-45a9-b441-d9bc0bb54b0b', 'Chuyên đề 11.2: Làm quen với một vài khái niệm của lí thuyết đồ thị', 5)
) AS x(id, topic_id, name, ord)
WHERE NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.id = x.id);

-- ---------------------------------------------------------------------------
-- BÀI
-- ---------------------------------------------------------------------------
-- `topic_id` lấy từ chương: bộ lọc theo chủ đề đọc thẳng cột này.
INSERT INTO public.sections (id, category_id, topic_id, name, order_index)
SELECT x.id, c.id, c.topic_id, x.name, x.ord
FROM (VALUES
  ('sec-he-thuc-luong-dung-sai', 'cat-he-thuc-luong', 'Bài tập tổng hợp (TN Đúng / Sai)', 0),
  ('sec-he-thuc-luong-goc', 'cat-he-thuc-luong', 'Giá trị lượng giác của một góc từ 0° đến 180°', 1),
  ('sec-he-thuc-luong-tam-giac', 'cat-he-thuc-luong', 'Hệ thức lượng trong tam giác', 2),
  ('sec-gioi-han-tong-hop', 'cat-gioi-han', 'Bài tập tổng hợp (TN Đúng / Sai + Tự luận)', 0),
  ('sec-gioi-han-day-so', 'cat-gioi-han', 'Giới hạn của dãy số', 1),
  ('sec-gioi-han-ham-so', 'cat-gioi-han', 'Giới hạn của hàm số', 2),
  ('sec-gioi-han-lien-tuc', 'cat-gioi-han', 'Hàm số liên tục', 3),
  ('sec-he-ba-an', 'cat-he-ba-an', 'Giải hệ phương trình bậc nhất ba ẩn và bài toán thực tế', 0),
  ('sec-do-thi-euler', 'cat-do-thi', 'Đi qua mọi con đường: đường đi Euler, bài toán người đưa thư', 0),
  ('sec-do-thi-hamilton', 'cat-do-thi', 'Đi qua mọi địa điểm: đường đi Hamilton, bài toán người giao hàng', 1),
  ('sec-toa-do-phang-conic', '66f62f0e-d4b7-434a-b173-88a8c8cd3216', 'Ba đường conic', 1)
) AS x(id, category_id, name, ord)
JOIN public.categories c ON c.id = x.category_id
WHERE NOT EXISTS (SELECT 1 FROM public.sections s WHERE s.id = x.id);

-- ---------------------------------------------------------------------------
-- DẠNG
-- ---------------------------------------------------------------------------
INSERT INTO public.subsections (id, section_id, category_id, topic_id, name, order_index, question_count)
SELECT x.id, s.id, s.category_id, s.topic_id, x.name, x.ord, 0
FROM (VALUES
  ('sub-he-thuc-luong-cosin-sin', 'sec-he-thuc-luong-tam-giac', 'Định lí côsin, định lí sin', 0),
  ('sub-he-thuc-luong-dien-tich', 'sec-he-thuc-luong-tam-giac', 'Diện tích tam giác; bán kính đường tròn nội tiếp, ngoại tiếp', 1),
  ('sub-he-thuc-luong-thuc-te', 'sec-he-thuc-luong-tam-giac', 'Giải tam giác và ứng dụng thực tế', 2),
  ('sub-song-song-mat-phang', 'f82c8a8b-03a6-443d-9b27-cab67b307bae', 'Đường thẳng và mặt phẳng trong không gian: cách xác định mặt phẳng, hình chóp, hình tứ diện', 1),
  ('sub-song-song-hai-duong', 'f82c8a8b-03a6-443d-9b27-cab67b307bae', 'Hai đường thẳng song song, hai đường thẳng chéo nhau', 2),
  ('sub-song-song-duong-mat', 'f82c8a8b-03a6-443d-9b27-cab67b307bae', 'Đường thẳng song song với mặt phẳng', 3),
  ('sub-song-song-hai-mat', 'f82c8a8b-03a6-443d-9b27-cab67b307bae', 'Hai mặt phẳng song song', 4),
  ('sub-song-song-phep-chieu', 'f82c8a8b-03a6-443d-9b27-cab67b307bae', 'Phép chiếu song song, hình biểu diễn', 5),
  ('sub-song-song-dung-sai', 'f82c8a8b-03a6-443d-9b27-cab67b307bae', 'Bài tập tổng hợp (TN Đúng / Sai)', 6),
  ('sub-vuong-goc-chung-minh', '2dd07105-d9d2-4efc-b68a-3fddd87b3c42', 'Đường thẳng vuông góc với mặt phẳng, hai mặt phẳng vuông góc', 1),
  ('sub-vuong-goc-ngan-nhat', '2dd07105-d9d2-4efc-b68a-3fddd87b3c42', 'Đường đi ngắn nhất, tổng khoảng cách nhỏ nhất trên hình khối', 2),
  ('sub-vuong-goc-dung-sai', '2dd07105-d9d2-4efc-b68a-3fddd87b3c42', 'Bài tập tổng hợp (TN Đúng / Sai)', 3)
) AS x(id, section_id, name, ord)
JOIN public.sections s ON s.id = x.section_id
WHERE NOT EXISTS (SELECT 1 FROM public.subsections b WHERE b.id = x.id);

-- ---------------------------------------------------------------------------
-- NỐI SANG BÀI SGK
-- ---------------------------------------------------------------------------
INSERT INTO public.sgk_taxonomy_map (node_id, section_id, theory_id, ruleset, confidence)
SELECT x.node_id, x.section_id, NULL, NULL, x.confidence
FROM (VALUES
  ('sec-he-thuc-luong-dung-sai', 'sgk-l10-c03--bai-tap-cuoi-chuong', 0.6),
  ('sec-he-thuc-luong-goc', 'sgk-l10-c03--bai05-gia-tri-luong-giac-0-180', 0.95),
  ('sec-he-thuc-luong-tam-giac', 'sgk-l10-c03--bai06-he-thuc-luong-trong-tam-giac', 0.95),
  ('sec-gioi-han-tong-hop', 'sgk-l11-c05--bai-tap-cuoi-chuong', 0.6),
  ('sec-gioi-han-day-so', 'sgk-l11-c05--bai15-gioi-han-cua-day-so', 0.95),
  ('sec-gioi-han-ham-so', 'sgk-l11-c05--bai16-gioi-han-cua-ham-so', 0.95),
  ('sec-gioi-han-lien-tuc', 'sgk-l11-c05--bai17-ham-so-lien-tuc', 0.95),
  ('sec-toa-do-phang-conic', 'sgk-l10-c07--bai22-ba-duong-conic', 0.95),
  ('sub-he-thuc-luong-cosin-sin', 'sgk-l10-c03--bai06-he-thuc-luong-trong-tam-giac', 0.95),
  ('sub-he-thuc-luong-dien-tich', 'sgk-l10-c03--bai06-he-thuc-luong-trong-tam-giac', 0.95),
  ('sub-he-thuc-luong-thuc-te', 'sgk-l10-c03--bai06-he-thuc-luong-trong-tam-giac', 0.95),
  ('sub-song-song-mat-phang', 'sgk-l11-c04--bai10-duong-thang-va-mat-phang', 0.95),
  ('sub-song-song-hai-duong', 'sgk-l11-c04--bai11-hai-duong-thang-song-song', 0.95),
  ('sub-song-song-duong-mat', 'sgk-l11-c04--bai12-duong-thang-song-song-mat-phang', 0.95),
  ('sub-song-song-hai-mat', 'sgk-l11-c04--bai13-hai-mat-phang-song-song', 0.95),
  ('sub-song-song-phep-chieu', 'sgk-l11-c04--bai14-phep-chieu-song-song', 0.95),
  ('sub-song-song-dung-sai', 'sgk-l11-c04--bai-tap-cuoi-chuong', 0.6)
) AS x(node_id, section_id, confidence)
WHERE NOT EXISTS (SELECT 1 FROM public.sgk_taxonomy_map m WHERE m.node_id = x.node_id);

-- ---------------------------------------------------------------------------
-- HẬU KIỂM TRONG GIAO DỊCH — lệch là lùi cả tệp
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_c integer; v_b integer; v_d integer; v_n integer; v_lac integer;
BEGIN
  SELECT count(*) INTO v_c FROM public.categories WHERE id IN ('cat-he-thuc-luong', 'cat-gioi-han', 'cat-he-ba-an', 'cat-do-thi');
  SELECT count(*) INTO v_b FROM public.sections WHERE id IN ('sec-he-thuc-luong-dung-sai', 'sec-he-thuc-luong-goc', 'sec-he-thuc-luong-tam-giac', 'sec-gioi-han-tong-hop', 'sec-gioi-han-day-so', 'sec-gioi-han-ham-so', 'sec-gioi-han-lien-tuc', 'sec-he-ba-an', 'sec-do-thi-euler', 'sec-do-thi-hamilton', 'sec-toa-do-phang-conic');
  SELECT count(*) INTO v_d FROM public.subsections WHERE id IN ('sub-he-thuc-luong-cosin-sin', 'sub-he-thuc-luong-dien-tich', 'sub-he-thuc-luong-thuc-te', 'sub-song-song-mat-phang', 'sub-song-song-hai-duong', 'sub-song-song-duong-mat', 'sub-song-song-hai-mat', 'sub-song-song-phep-chieu', 'sub-song-song-dung-sai', 'sub-vuong-goc-chung-minh', 'sub-vuong-goc-ngan-nhat', 'sub-vuong-goc-dung-sai');
  SELECT count(*) INTO v_n FROM public.sgk_taxonomy_map WHERE node_id IN ('sec-he-thuc-luong-dung-sai', 'sec-he-thuc-luong-goc', 'sec-he-thuc-luong-tam-giac', 'sec-gioi-han-tong-hop', 'sec-gioi-han-day-so', 'sec-gioi-han-ham-so', 'sec-gioi-han-lien-tuc', 'sec-toa-do-phang-conic', 'sub-he-thuc-luong-cosin-sin', 'sub-he-thuc-luong-dien-tich', 'sub-he-thuc-luong-thuc-te', 'sub-song-song-mat-phang', 'sub-song-song-hai-duong', 'sub-song-song-duong-mat', 'sub-song-song-hai-mat', 'sub-song-song-phep-chieu', 'sub-song-song-dung-sai');
  SELECT (SELECT count(*) FROM public.sections s JOIN public.categories c ON c.id = s.category_id
           WHERE s.id IN ('sec-he-thuc-luong-dung-sai', 'sec-he-thuc-luong-goc', 'sec-he-thuc-luong-tam-giac', 'sec-gioi-han-tong-hop', 'sec-gioi-han-day-so', 'sec-gioi-han-ham-so', 'sec-gioi-han-lien-tuc', 'sec-he-ba-an', 'sec-do-thi-euler', 'sec-do-thi-hamilton', 'sec-toa-do-phang-conic') AND s.topic_id IS DISTINCT FROM c.topic_id)
       + (SELECT count(*) FROM public.subsections b JOIN public.sections s ON s.id = b.section_id
           WHERE b.id IN ('sub-he-thuc-luong-cosin-sin', 'sub-he-thuc-luong-dien-tich', 'sub-he-thuc-luong-thuc-te', 'sub-song-song-mat-phang', 'sub-song-song-hai-duong', 'sub-song-song-duong-mat', 'sub-song-song-hai-mat', 'sub-song-song-phep-chieu', 'sub-song-song-dung-sai', 'sub-vuong-goc-chung-minh', 'sub-vuong-goc-ngan-nhat', 'sub-vuong-goc-dung-sai') AND (b.category_id, b.topic_id) IS DISTINCT FROM (s.category_id, s.topic_id))
    INTO v_lac;
  IF (v_c, v_b, v_d, v_n, v_lac) IS DISTINCT FROM (4, 11, 12, 17, 0) THEN
    RAISE EXCEPTION 'HAU_KIEM: chương %, bài %, dạng %, dòng nối %, lạc nhánh %', v_c, v_b, v_d, v_n, v_lac;
  END IF;
END;
$$;

COMMIT;
