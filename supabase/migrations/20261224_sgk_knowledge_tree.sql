-- 20261224_sgk_knowledge_tree.sql
--
-- CÂY TRI THỨC BÁM SÁCH GIÁO KHOA, GẮN SẴN CÂU HỎI NGÂN HÀNG.
--
-- VÌ SAO. Trước file này nhánh `sgk-*` chỉ có 7 chương và 29 bài, còn câu hỏi thì
-- chỉ được xếp theo cây cũ (`question_taxonomy`: 5 mảng lớn, chia theo dạng toán).
-- Học sinh vì thế thấy hai cách gọi tên khác nhau cho cùng một kiến thức. Chủ dự án
-- chốt ngày 2026-12-23: học sinh chỉ thấy cây SGK; cây cũ ở lại làm khung quản
-- ngân hàng câu hỏi và chỉ quản trị nhìn thấy.
--
-- SÁCH: "Kết nối tri thức với cuộc sống", Toán 10, 11, 12.
--
-- NỘI DUNG
--   1. Khung SGK: 24 chương, 79 bài, mỗi chương thêm một mục "Bài tập cuối chương",
--      ba chuyên đề lớp 12 và phụ lục có sẵn. Id cũ giữ nguyên, chỉ đổi tên và thứ tự.
--   2. Mỗi bài có một dòng `theories`, vì `question_knowledge_links.theory_id` là
--      NOT NULL. Bài chưa có nội dung là "khung bài": id `outline-*`, chưa xuất bản.
--   3. `sgk_taxonomy_map` (nút cây cũ -> bài) và `sgk_content_rules` (biểu thức đọc
--      nội dung, dùng khi một nút cũ trải qua nhiều bài hoặc câu chưa phân loại).
--   4. Mỗi câu một liên kết `primary`, `source = 'taxonomy_rule'`, có `confidence`.
--      Không chắc thì về "Bài tập cuối chương"; không biết cả chương thì để trống.
--      KHÔNG BAO GIỜ đè liên kết `primary` gắn tay.
--   5. Trigger giữ liên kết theo kịp khi thêm câu, sửa câu, đổi phân loại.
--   6. Ẩn cây cũ với học sinh; khoá quyền ghi vào bảng bài học.
--   7. `get_sgk_tree()` cho `/learn` và trang quản trị; hai RPC của học sinh trả tên
--      theo SGK, giữ nguyên hình dạng dữ liệu.
--
-- LỖ HỔNG ĐƯỢC BỊT Ở MỤC 6. `theories`, `knowledge_blocks`, `theory_edges`,
-- `knowledge_block_edges`, `question_knowledge_links`, `question_theories` đang có
-- policy "Allow all" cho mọi vai trò kèm đủ quyền GRANT, tức là người chưa đăng nhập
-- cầm khoá công khai cũng sửa, xoá được bài học. Policy đó ghi "giai đoạn phát triển,
-- sẽ siết lại" từ 20260618.
--
-- THỨ TỰ: chạy file này TRƯỚC khi gộp code. Code cũ chạy bình thường trên database
-- mới; code mới gọi `get_sgk_tree()` nên cần file này.
--
-- Hai danh sách ở mục 3 sinh bằng script rồi đối chiếu trên toàn bộ 4.994 câu. Sửa quy
-- tắc thì sửa thẳng dòng trong bảng rồi gọi `sync_sgk_question_links()`.
--
-- Trước: supabase/preflight/20261224_sgk_knowledge_tree_preflight.sql
-- Sau:   supabase/preflight/20261224_sgk_knowledge_tree_postflight.sql
-- HOÀN TÁC: supabase/rollback/20261224_sgk_knowledge_tree_rollback.sql

BEGIN;

DO $$
DECLARE
  v_bad text;
BEGIN
  SELECT string_agg(t.sig || ' = ' || COALESCE(md5(translate(p.prosrc, E' \t\r\n', '')), 'THIẾU'), '; ')
  INTO v_bad
  FROM (VALUES
    ('public.get_my_exam_answer_metadata(text)', '1e0e99a823de12fc4af7bdddd925b753'),
    ('public.get_my_safe_bookmarks()',           '5cf3ac97f2f6fcb3518f0793248de793')
  ) AS t(sig, want)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
  WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'TIEN_KIEM: hàm trên database không phải bản repo, dừng: %', v_bad;
  END IF;
  IF to_regclass('public.sgk_taxonomy_map') IS NOT NULL THEN
    RAISE EXCEPTION 'TIEN_KIEM: bảng sgk_taxonomy_map đã tồn tại, dừng';
  END IF;
  IF (SELECT count(*) FROM public.topics WHERE id IN ('sgk-lop10', 'sgk-lop11', 'sgk-lop12')) <> 3 THEN
    RAISE EXCEPTION 'TIEN_KIEM: thiếu gốc cây SGK (sgk-lop10/11/12), dừng';
  END IF;
  -- Biểu thức trong sgk_content_rules dựa vào \y nhận chữ tiếng Việt là chữ cái.
  IF 'không' ~ '\yông\y' THEN
    RAISE EXCEPTION 'TIEN_KIEM: database không nhận chữ tiếng Việt là chữ cái (lc_ctype), dừng';
  END IF;
END $$;

-- ── 1. Khung chương, bài ─────────────────────────────────────────────────
INSERT INTO public.categories (id, topic_id, name, order_index) VALUES
  ('sgk-l10-c01', 'sgk-lop10', 'Chương I. Mệnh đề và tập hợp', 1),
  ('sgk-l10-c02', 'sgk-lop10', 'Chương II. Bất phương trình và hệ bất phương trình bậc nhất hai ẩn', 2),
  ('sgk-l10-c03', 'sgk-lop10', 'Chương III. Hệ thức lượng trong tam giác', 3),
  ('sgk-l10-c04', 'sgk-lop10', 'Chương IV. Vectơ', 4),
  ('sgk-l10-c05', 'sgk-lop10', 'Chương V. Các số đặc trưng của mẫu số liệu không ghép nhóm', 5),
  ('sgk-l10-c06', 'sgk-lop10', 'Chương VI. Hàm số, đồ thị và ứng dụng', 6),
  ('sgk-l10-c07', 'sgk-lop10', 'Chương VII. Phương pháp toạ độ trong mặt phẳng', 7),
  ('sgk-l10-c08', 'sgk-lop10', 'Chương VIII. Đại số tổ hợp', 8),
  ('sgk-l10-c09', 'sgk-lop10', 'Chương IX. Tính xác suất theo định nghĩa cổ điển', 9),
  ('sgk-l11-c01', 'sgk-lop11', 'Chương I. Hàm số lượng giác và phương trình lượng giác', 1),
  ('sgk-l11-c02', 'sgk-lop11', 'Chương II. Dãy số. Cấp số cộng và cấp số nhân', 2),
  ('sgk-l11-c03', 'sgk-lop11', 'Chương III. Các số đặc trưng đo xu thế trung tâm của mẫu số liệu ghép nhóm', 3),
  ('sgk-l11-c04', 'sgk-lop11', 'Chương IV. Quan hệ song song trong không gian', 4),
  ('sgk-l11-c05', 'sgk-lop11', 'Chương V. Giới hạn. Hàm số liên tục', 5),
  ('sgk-l11-c06', 'sgk-lop11', 'Chương VI. Hàm số mũ và hàm số lôgarit', 6),
  ('sgk-l11-c07', 'sgk-lop11', 'Chương VII. Quan hệ vuông góc trong không gian', 7),
  ('sgk-l11-c08', 'sgk-lop11', 'Chương VIII. Các quy tắc tính xác suất', 8),
  ('sgk-l11-c09', 'sgk-lop11', 'Chương IX. Đạo hàm', 9),
  ('sgk-l12-c01', 'sgk-lop12', 'Chương I. Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số', 1),
  ('sgk-l12-c02', 'sgk-lop12', 'Chương II. Vectơ và hệ trục toạ độ trong không gian', 2),
  ('sgk-l12-c03', 'sgk-lop12', 'Chương III. Các số đặc trưng đo mức độ phân tán của mẫu số liệu ghép nhóm', 3),
  ('sgk-l12-c04', 'sgk-lop12', 'Chương IV. Nguyên hàm và tích phân', 4),
  ('sgk-l12-c05', 'sgk-lop12', 'Chương V. Phương pháp toạ độ trong không gian', 5),
  ('sgk-l12-c06', 'sgk-lop12', 'Chương VI. Xác suất có điều kiện', 6),
  ('sgk-l12-cd', 'sgk-lop12', 'Chuyên đề học tập Toán 12', 80),
  ('sgk-l12-pl', 'sgk-lop12', 'Phụ lục. Kiến thức nền', 90)
ON CONFLICT (id) DO UPDATE
  SET name = EXCLUDED.name, topic_id = EXCLUDED.topic_id, order_index = EXCLUDED.order_index;

INSERT INTO public.sections (id, category_id, topic_id, name, order_index) VALUES
  ('sgk-l10-c01--bai01-menh-de', 'sgk-l10-c01', 'sgk-lop10', 'Bài 1. Mệnh đề', 1),
  ('sgk-l10-c01--bai02-tap-hop-va-cac-phep-toan', 'sgk-l10-c01', 'sgk-lop10', 'Bài 2. Tập hợp và các phép toán trên tập hợp', 2),
  ('sgk-l10-c01--bai-tap-cuoi-chuong', 'sgk-l10-c01', 'sgk-lop10', 'Bài tập cuối chương I', 900),
  ('sgk-l10-c02--bai03-bat-phuong-trinh-bac-nhat-hai-an', 'sgk-l10-c02', 'sgk-lop10', 'Bài 3. Bất phương trình bậc nhất hai ẩn', 3),
  ('sgk-l10-c02--bai04-he-bat-phuong-trinh-bac-nhat-hai-an', 'sgk-l10-c02', 'sgk-lop10', 'Bài 4. Hệ bất phương trình bậc nhất hai ẩn', 4),
  ('sgk-l10-c02--bai-tap-cuoi-chuong', 'sgk-l10-c02', 'sgk-lop10', 'Bài tập cuối chương II', 900),
  ('sgk-l10-c03--bai05-gia-tri-luong-giac-0-180', 'sgk-l10-c03', 'sgk-lop10', 'Bài 5. Giá trị lượng giác của một góc từ 0° đến 180°', 5),
  ('sgk-l10-c03--bai06-he-thuc-luong-trong-tam-giac', 'sgk-l10-c03', 'sgk-lop10', 'Bài 6. Hệ thức lượng trong tam giác', 6),
  ('sgk-l10-c03--bai-tap-cuoi-chuong', 'sgk-l10-c03', 'sgk-lop10', 'Bài tập cuối chương III', 900),
  ('sgk-l10-c04--bai07-cac-khai-niem-mo-dau', 'sgk-l10-c04', 'sgk-lop10', 'Bài 7. Các khái niệm mở đầu', 7),
  ('sgk-l10-c04--bai08-tong-va-hieu-cua-hai-vecto', 'sgk-l10-c04', 'sgk-lop10', 'Bài 8. Tổng và hiệu của hai vectơ', 8),
  ('sgk-l10-c04--bai09-tich-cua-mot-vecto-voi-mot-so', 'sgk-l10-c04', 'sgk-lop10', 'Bài 9. Tích của một vectơ với một số', 9),
  ('sgk-l10-c04--bai10-vecto-trong-mat-phang-toa-do', 'sgk-l10-c04', 'sgk-lop10', 'Bài 10. Vectơ trong mặt phẳng toạ độ', 10),
  ('sgk-l10-c04--bai11-tich-vo-huong-cua-hai-vecto', 'sgk-l10-c04', 'sgk-lop10', 'Bài 11. Tích vô hướng của hai vectơ', 11),
  ('sgk-l10-c04--bai-tap-cuoi-chuong', 'sgk-l10-c04', 'sgk-lop10', 'Bài tập cuối chương IV', 900),
  ('sgk-l10-c05--bai12-so-gan-dung-va-sai-so', 'sgk-l10-c05', 'sgk-lop10', 'Bài 12. Số gần đúng và sai số', 12),
  ('sgk-l10-c05--bai13-xu-the-trung-tam', 'sgk-l10-c05', 'sgk-lop10', 'Bài 13. Các số đặc trưng đo xu thế trung tâm', 13),
  ('sgk-l10-c05--bai14-do-phan-tan', 'sgk-l10-c05', 'sgk-lop10', 'Bài 14. Các số đặc trưng đo độ phân tán', 14),
  ('sgk-l10-c05--bai-tap-cuoi-chuong', 'sgk-l10-c05', 'sgk-lop10', 'Bài tập cuối chương V', 900),
  ('sgk-l10-c06--bai15-ham-so', 'sgk-l10-c06', 'sgk-lop10', 'Bài 15. Hàm số', 15),
  ('sgk-l10-c06--bai16-ham-so-bac-hai', 'sgk-l10-c06', 'sgk-lop10', 'Bài 16. Hàm số bậc hai', 16),
  ('sgk-l10-c06--bai17-dau-cua-tam-thuc-bac-hai', 'sgk-l10-c06', 'sgk-lop10', 'Bài 17. Dấu của tam thức bậc hai', 17),
  ('sgk-l10-c06--bai18-phuong-trinh-quy-ve-bac-hai', 'sgk-l10-c06', 'sgk-lop10', 'Bài 18. Phương trình quy về phương trình bậc hai', 18),
  ('sgk-l10-c06--bai-tap-cuoi-chuong', 'sgk-l10-c06', 'sgk-lop10', 'Bài tập cuối chương VI', 900),
  ('sgk-l10-c07--bai19-phuong-trinh-duong-thang', 'sgk-l10-c07', 'sgk-lop10', 'Bài 19. Phương trình đường thẳng', 19),
  ('sgk-l10-c07--bai20-vi-tri-tuong-doi-goc-khoang-cach', 'sgk-l10-c07', 'sgk-lop10', 'Bài 20. Vị trí tương đối giữa hai đường thẳng. Góc và khoảng cách', 20),
  ('sgk-l10-c07--bai21-duong-tron', 'sgk-l10-c07', 'sgk-lop10', 'Bài 21. Đường tròn trong mặt phẳng toạ độ', 21),
  ('sgk-l10-c07--bai22-ba-duong-conic', 'sgk-l10-c07', 'sgk-lop10', 'Bài 22. Ba đường conic', 22),
  ('sgk-l10-c07--bai-tap-cuoi-chuong', 'sgk-l10-c07', 'sgk-lop10', 'Bài tập cuối chương VII', 900),
  ('sgk-l10-c08--bai23-quy-tac-dem', 'sgk-l10-c08', 'sgk-lop10', 'Bài 23. Quy tắc đếm', 23),
  ('sgk-l10-c08--bai24-hoan-vi-chinh-hop-to-hop', 'sgk-l10-c08', 'sgk-lop10', 'Bài 24. Hoán vị, chỉnh hợp và tổ hợp', 24),
  ('sgk-l10-c08--bai25-nhi-thuc-newton', 'sgk-l10-c08', 'sgk-lop10', 'Bài 25. Nhị thức Newton', 25),
  ('sgk-l10-c08--bai-tap-cuoi-chuong', 'sgk-l10-c08', 'sgk-lop10', 'Bài tập cuối chương VIII', 900),
  ('sgk-l10-c09--bai26-bien-co-va-xac-suat-co-dien', 'sgk-l10-c09', 'sgk-lop10', 'Bài 26. Biến cố và định nghĩa cổ điển của xác suất', 26),
  ('sgk-l10-c09--bai27-thuc-hanh-tinh-xac-suat', 'sgk-l10-c09', 'sgk-lop10', 'Bài 27. Thực hành tính xác suất theo định nghĩa cổ điển', 27),
  ('sgk-l10-c09--bai-tap-cuoi-chuong', 'sgk-l10-c09', 'sgk-lop10', 'Bài tập cuối chương IX', 900),
  ('sgk-l11-c01--bai01-gia-tri-luong-giac-cua-goc-luong-giac', 'sgk-l11-c01', 'sgk-lop11', 'Bài 1. Giá trị lượng giác của góc lượng giác', 1),
  ('sgk-l11-c01--bai02-cong-thuc-luong-giac', 'sgk-l11-c01', 'sgk-lop11', 'Bài 2. Công thức lượng giác', 2),
  ('sgk-l11-c01--bai03-ham-so-luong-giac-va-do-thi', 'sgk-l11-c01', 'sgk-lop11', 'Bài 3. Hàm số lượng giác', 3),
  ('sgk-l11-c01--bai04-phuong-trinh-luong-giac-co-ban', 'sgk-l11-c01', 'sgk-lop11', 'Bài 4. Phương trình lượng giác cơ bản', 4),
  ('sgk-l11-c01--bai-tap-cuoi-chuong', 'sgk-l11-c01', 'sgk-lop11', 'Bài tập cuối chương I', 900),
  ('sgk-l11-c02--bai05-day-so', 'sgk-l11-c02', 'sgk-lop11', 'Bài 5. Dãy số', 5),
  ('sgk-l11-c02--bai06-cap-so-cong', 'sgk-l11-c02', 'sgk-lop11', 'Bài 6. Cấp số cộng', 6),
  ('sgk-l11-c02--bai07-cap-so-nhan', 'sgk-l11-c02', 'sgk-lop11', 'Bài 7. Cấp số nhân', 7),
  ('sgk-l11-c02--bai-tap-cuoi-chuong02', 'sgk-l11-c02', 'sgk-lop11', 'Bài tập cuối chương II', 900),
  ('sgk-l11-c03--bai08-mau-so-lieu-ghep-nhom', 'sgk-l11-c03', 'sgk-lop11', 'Bài 8. Mẫu số liệu ghép nhóm', 8),
  ('sgk-l11-c03--bai09-xu-the-trung-tam-ghep-nhom', 'sgk-l11-c03', 'sgk-lop11', 'Bài 9. Các số đặc trưng đo xu thế trung tâm', 9),
  ('sgk-l11-c03--bai-tap-cuoi-chuong', 'sgk-l11-c03', 'sgk-lop11', 'Bài tập cuối chương III', 900),
  ('sgk-l11-c04--bai10-duong-thang-va-mat-phang', 'sgk-l11-c04', 'sgk-lop11', 'Bài 10. Đường thẳng và mặt phẳng trong không gian', 10),
  ('sgk-l11-c04--bai11-hai-duong-thang-song-song', 'sgk-l11-c04', 'sgk-lop11', 'Bài 11. Hai đường thẳng song song', 11),
  ('sgk-l11-c04--bai12-duong-thang-song-song-mat-phang', 'sgk-l11-c04', 'sgk-lop11', 'Bài 12. Đường thẳng và mặt phẳng song song', 12),
  ('sgk-l11-c04--bai13-hai-mat-phang-song-song', 'sgk-l11-c04', 'sgk-lop11', 'Bài 13. Hai mặt phẳng song song', 13),
  ('sgk-l11-c04--bai14-phep-chieu-song-song', 'sgk-l11-c04', 'sgk-lop11', 'Bài 14. Phép chiếu song song', 14),
  ('sgk-l11-c04--bai-tap-cuoi-chuong', 'sgk-l11-c04', 'sgk-lop11', 'Bài tập cuối chương IV', 900),
  ('sgk-l11-c05--bai15-gioi-han-cua-day-so', 'sgk-l11-c05', 'sgk-lop11', 'Bài 15. Giới hạn của dãy số', 15),
  ('sgk-l11-c05--bai16-gioi-han-cua-ham-so', 'sgk-l11-c05', 'sgk-lop11', 'Bài 16. Giới hạn của hàm số', 16),
  ('sgk-l11-c05--bai17-ham-so-lien-tuc', 'sgk-l11-c05', 'sgk-lop11', 'Bài 17. Hàm số liên tục', 17),
  ('sgk-l11-c05--bai-tap-cuoi-chuong', 'sgk-l11-c05', 'sgk-lop11', 'Bài tập cuối chương V', 900),
  ('sgk-l11-c06--bai18-luy-thua-voi-so-mu-thuc', 'sgk-l11-c06', 'sgk-lop11', 'Bài 18. Luỹ thừa với số mũ thực', 18),
  ('sgk-l11-c06--bai19-logarit', 'sgk-l11-c06', 'sgk-lop11', 'Bài 19. Lôgarit', 19),
  ('sgk-l11-c06--bai20-ham-so-mu-va-ham-so-logarit', 'sgk-l11-c06', 'sgk-lop11', 'Bài 20. Hàm số mũ và hàm số lôgarit', 20),
  ('sgk-l11-c06--bai21-phuong-trinh-bat-phuong-trinh-mu-logarit', 'sgk-l11-c06', 'sgk-lop11', 'Bài 21. Phương trình, bất phương trình mũ và lôgarit', 21),
  ('sgk-l11-c06--bai-tap-cuoi-chuong', 'sgk-l11-c06', 'sgk-lop11', 'Bài tập cuối chương VI', 900),
  ('sgk-l11-c07--bai22-hai-duong-thang-vuong-goc', 'sgk-l11-c07', 'sgk-lop11', 'Bài 22. Hai đường thẳng vuông góc', 22),
  ('sgk-l11-c07--bai23-duong-thang-vuong-goc-mat-phang', 'sgk-l11-c07', 'sgk-lop11', 'Bài 23. Đường thẳng vuông góc với mặt phẳng', 23),
  ('sgk-l11-c07--bai24-phep-chieu-vuong-goc', 'sgk-l11-c07', 'sgk-lop11', 'Bài 24. Phép chiếu vuông góc. Góc giữa đường thẳng và mặt phẳng', 24),
  ('sgk-l11-c07--bai25-hai-mat-phang-vuong-goc', 'sgk-l11-c07', 'sgk-lop11', 'Bài 25. Hai mặt phẳng vuông góc', 25),
  ('sgk-l11-c07--bai26-khoang-cach', 'sgk-l11-c07', 'sgk-lop11', 'Bài 26. Khoảng cách', 26),
  ('sgk-l11-c07--bai27-the-tich', 'sgk-l11-c07', 'sgk-lop11', 'Bài 27. Thể tích', 27),
  ('sgk-l11-c07--bai-tap-cuoi-chuong', 'sgk-l11-c07', 'sgk-lop11', 'Bài tập cuối chương VII', 900),
  ('sgk-l11-c08--bai28-bien-co-hop-giao-doc-lap', 'sgk-l11-c08', 'sgk-lop11', 'Bài 28. Biến cố hợp, biến cố giao, biến cố độc lập', 28),
  ('sgk-l11-c08--bai29-cong-thuc-cong-xac-suat', 'sgk-l11-c08', 'sgk-lop11', 'Bài 29. Công thức cộng xác suất', 29),
  ('sgk-l11-c08--bai30-cong-thuc-nhan-xac-suat', 'sgk-l11-c08', 'sgk-lop11', 'Bài 30. Công thức nhân xác suất cho hai biến cố độc lập', 30),
  ('sgk-l11-c08--bai-tap-cuoi-chuong', 'sgk-l11-c08', 'sgk-lop11', 'Bài tập cuối chương VIII', 900),
  ('sgk-l11-c09--bai31-dinh-nghia-va-y-nghia-cua-dao-ham', 'sgk-l11-c09', 'sgk-lop11', 'Bài 31. Định nghĩa và ý nghĩa của đạo hàm', 31),
  ('sgk-l11-c09--bai32-cac-quy-tac-tinh-dao-ham', 'sgk-l11-c09', 'sgk-lop11', 'Bài 32. Các quy tắc tính đạo hàm', 32),
  ('sgk-l11-c09--bai33-dao-ham-cap-hai', 'sgk-l11-c09', 'sgk-lop11', 'Bài 33. Đạo hàm cấp hai', 33),
  ('sgk-l11-c09--bai-tap-cuoi-chuong', 'sgk-l11-c09', 'sgk-lop11', 'Bài tập cuối chương IX', 900),
  ('sgk-l12-c01-tinh-don-dieu-cua-ham-so-w2k0', 'sgk-l12-c01', 'sgk-lop12', 'Bài 1. Tính đơn điệu và cực trị của hàm số', 1),
  ('sgk-l12-c01-bai04', 'sgk-l12-c01', 'sgk-lop12', 'Bài 2. Giá trị lớn nhất và giá trị nhỏ nhất của hàm số', 2),
  ('sgk-l12-c01--bai05-duong-tiem-can-cua-do-thi-ham-so', 'sgk-l12-c01', 'sgk-lop12', 'Bài 3. Đường tiệm cận của đồ thị hàm số', 3),
  ('sgk-l12-c01--bai06-khao-sat-su-bien-thien-va-ve-do-thi-ham-so', 'sgk-l12-c01', 'sgk-lop12', 'Bài 4. Khảo sát sự biến thiên và vẽ đồ thị của hàm số', 4),
  ('sgk-l12-c01--bai07-ung-dung-dao-ham-giai-bai-toan-thuc-te', 'sgk-l12-c01', 'sgk-lop12', 'Bài 5. Ứng dụng đạo hàm để giải quyết một số vấn đề liên quan đến thực tiễn', 5),
  ('sgk-l12-c01--bai-tap-cuoi-chuong', 'sgk-l12-c01', 'sgk-lop12', 'Bài tập cuối chương I', 900),
  ('sgk-l12-c02--bai01-vecto-trong-khong-gian', 'sgk-l12-c02', 'sgk-lop12', 'Bài 6. Vectơ trong không gian', 6),
  ('sgk-l12-c02--bai02-he-truc-toa-do-trong-khong-gian', 'sgk-l12-c02', 'sgk-lop12', 'Bài 7. Hệ trục toạ độ trong không gian', 7),
  ('sgk-l12-c02--bai03-bieu-thuc-toa-do-cua-cac-phep-toan-vecto', 'sgk-l12-c02', 'sgk-lop12', 'Bài 8. Biểu thức toạ độ của các phép toán vectơ', 8),
  ('sgk-l12-c02--bai04-bai-tap-cuoi-chuong', 'sgk-l12-c02', 'sgk-lop12', 'Bài tập cuối chương II', 900),
  ('sgk-l12-c03--bai01-khoang-bien-thien-va-khoang-tu-phan-vi', 'sgk-l12-c03', 'sgk-lop12', 'Bài 9. Khoảng biến thiên và khoảng tứ phân vị', 9),
  ('sgk-l12-c03--bai02-phuong-sai-va-do-lech-chuan', 'sgk-l12-c03', 'sgk-lop12', 'Bài 10. Phương sai và độ lệch chuẩn', 10),
  ('sgk-l12-c03--bai03-bai-tap-cuoi-chuong', 'sgk-l12-c03', 'sgk-lop12', 'Bài tập cuối chương III', 900),
  ('sgk-l12-c04--bai11-nguyen-ham', 'sgk-l12-c04', 'sgk-lop12', 'Bài 11. Nguyên hàm', 11),
  ('sgk-l12-c04--bai12-tich-phan', 'sgk-l12-c04', 'sgk-lop12', 'Bài 12. Tích phân', 12),
  ('sgk-l12-c04--bai13-ung-dung-hinh-hoc-cua-tich-phan', 'sgk-l12-c04', 'sgk-lop12', 'Bài 13. Ứng dụng hình học của tích phân', 13),
  ('sgk-l12-c04--bai-tap-cuoi-chuong', 'sgk-l12-c04', 'sgk-lop12', 'Bài tập cuối chương IV', 900),
  ('sgk-l12-c05--bai14-phuong-trinh-mat-phang', 'sgk-l12-c05', 'sgk-lop12', 'Bài 14. Phương trình mặt phẳng', 14),
  ('sgk-l12-c05--bai15-phuong-trinh-duong-thang', 'sgk-l12-c05', 'sgk-lop12', 'Bài 15. Phương trình đường thẳng trong không gian', 15),
  ('sgk-l12-c05--bai16-cong-thuc-tinh-goc', 'sgk-l12-c05', 'sgk-lop12', 'Bài 16. Công thức tính góc trong không gian', 16),
  ('sgk-l12-c05--bai17-phuong-trinh-mat-cau', 'sgk-l12-c05', 'sgk-lop12', 'Bài 17. Phương trình mặt cầu', 17),
  ('sgk-l12-c05--bai-tap-cuoi-chuong', 'sgk-l12-c05', 'sgk-lop12', 'Bài tập cuối chương V', 900),
  ('sgk-l12-c06--bai18-xac-suat-co-dieu-kien', 'sgk-l12-c06', 'sgk-lop12', 'Bài 18. Xác suất có điều kiện', 18),
  ('sgk-l12-c06--bai19-xac-suat-toan-phan-bayes', 'sgk-l12-c06', 'sgk-lop12', 'Bài 19. Công thức xác suất toàn phần và công thức Bayes', 19),
  ('sgk-l12-c06--bai-tap-cuoi-chuong', 'sgk-l12-c06', 'sgk-lop12', 'Bài tập cuối chương VI', 900),
  ('sgk-l12-cd--cd01-bien-ngau-nhien-roi-rac', 'sgk-l12-cd', 'sgk-lop12', 'Chuyên đề 1. Biến ngẫu nhiên rời rạc. Các số đặc trưng của biến ngẫu nhiên rời rạc', 1),
  ('sgk-l12-cd--cd02-bai-toan-toi-uu', 'sgk-l12-cd', 'sgk-lop12', 'Chuyên đề 2. Ứng dụng toán học để giải quyết một số bài toán tối ưu', 2),
  ('sgk-l12-cd--cd03-van-de-tai-chinh', 'sgk-l12-cd', 'sgk-lop12', 'Chuyên đề 3. Ứng dụng toán học trong một số vấn đề liên quan đến tài chính', 3)
ON CONFLICT (id) DO UPDATE
  SET name = EXCLUDED.name, category_id = EXCLUDED.category_id,
      topic_id = EXCLUDED.topic_id, order_index = EXCLUDED.order_index;

-- SGK gộp đơn điệu và cực trị vào Bài 1: hai bài giảng có sẵn về chung một mục.
UPDATE public.theories
SET section_id = 'sgk-l12-c01-tinh-don-dieu-cua-ham-so-w2k0'
WHERE section_id = 'sgk-l12-c01-bai03';

DELETE FROM public.sections s
WHERE s.id = 'sgk-l12-c01-bai03'
  AND NOT EXISTS (SELECT 1 FROM public.theories t WHERE t.section_id = s.id)
  AND NOT EXISTS (SELECT 1 FROM public.subsections ss WHERE ss.section_id = s.id)
  AND NOT EXISTS (SELECT 1 FROM public.question_taxonomy qt WHERE qt.section_id = s.id);

-- "Ôn tập đạo hàm" không phải một bài của Toán 12: chuyển sang phụ lục.
UPDATE public.sections
SET category_id = 'sgk-l12-pl', name = 'Ôn tập đạo hàm', order_index = 5
WHERE id = 'sgk-l12-c01-bai01';

-- Ba mục phụ lục viết HOA cho giống tên file LaTeX; giờ đứng cạnh tên bài trong sách.
UPDATE public.sections SET name = 'Hình học THCS cần nhớ' WHERE id = 'sgk-l12-pl--phu-luc-a-hinh-hoc-thcs';
UPDATE public.sections SET name = 'Hệ thức lượng, hệ phương trình và tối ưu lớp 10' WHERE id = 'sgk-l12-pl--phu-luc-b-dai-so-toi-uu-lop10';
UPDATE public.sections SET name = 'Ba đường conic lớp 10' WHERE id = 'sgk-l12-pl--phu-luc-c-conic-lop10';

-- ── 2. Khung bài cho những bài chưa có nội dung ──────────────────────────
-- Tách thành hàm vì nút "Gắn lại" cũng dùng: xoá bài giảng duy nhất của một mục thì
-- khung phải được dựng lại, nếu không mục đó rơi khỏi cây.
CREATE FUNCTION public.sgk_ensure_outlines()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count integer;
BEGIN
  INSERT INTO public.theories (id, section_id, title, slug, content_md, difficulty_level, order_index, is_published)
  SELECT 'outline-' || s.id, s.id,
         regexp_replace(s.name, '^(Bài|Chuyên đề)\s+\d+\.\s*', ''),
         'khung-' || s.id, NULL, 3, 0, false
  FROM public.sections s
  WHERE s.id LIKE 'sgk-%'
    AND NOT EXISTS (SELECT 1 FROM public.theories t WHERE t.section_id = s.id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.sgk_ensure_outlines() FROM PUBLIC, anon, authenticated;

DO $$ BEGIN PERFORM public.sgk_ensure_outlines(); END $$;

-- ── 3. Bảng quy tắc ──────────────────────────────────────────────────────
CREATE TABLE public.sgk_taxonomy_map (
  node_id    text PRIMARY KEY,
  section_id text REFERENCES public.sections(id) ON DELETE CASCADE,
  theory_id  text REFERENCES public.theories(id) ON DELETE SET NULL,
  ruleset    text,
  confidence numeric(4,2) NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  CHECK (section_id IS NOT NULL OR ruleset IS NOT NULL)
);
COMMENT ON TABLE public.sgk_taxonomy_map IS
  'Nút cây cũ (subsection, section hoặc category) -> bài SGK. Có ruleset thì thử sgk_content_rules trước, không khớp mới dùng section_id.';

CREATE TABLE public.sgk_content_rules (
  ruleset    text NOT NULL,
  priority   integer NOT NULL,
  pattern    text NOT NULL,
  section_id text NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
  theory_id  text REFERENCES public.theories(id) ON DELETE SET NULL,
  confidence numeric(4,2) NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  PRIMARY KEY (ruleset, priority)
);
COMMENT ON TABLE public.sgk_content_rules IS
  'Biểu thức đọc nội dung câu hỏi, thử theo priority tăng dần, khớp trước thắng. Bộ "global" dành cho câu chưa có trong question_taxonomy. Văn bản đem so: xem sgk_question_document().';

INSERT INTO public.sgk_taxonomy_map (node_id, section_id, theory_id, ruleset, confidence) VALUES
  ('55ef095f-ed04-4279-b602-3da6095c7689', 'sgk-l10-c09--bai-tap-cuoi-chuong', NULL, 'xs-tong-hop', 0.6),
  ('93856fce-55ce-4595-9863-85838bff3dbb', 'sgk-l10-c09--bai27-thuc-hanh-tinh-xac-suat', NULL, 'xs-co-dien', 0.8),
  ('4db1d4cd-9ef1-4c9d-8dfa-5103213c6811', 'sgk-l11-c08--bai-tap-cuoi-chuong', NULL, 'bien-co', 0.6),
  ('c0a70591-f1d9-4a28-bbcf-e1e492421cf2', 'sgk-l12-c06--bai19-xac-suat-toan-phan-bayes', NULL, NULL, 0.95),
  ('f99608c3-c0d0-4ffa-b405-6ed601d4c071', 'sgk-l12-c06--bai19-xac-suat-toan-phan-bayes', NULL, NULL, 0.95),
  ('95794cf9-ad2e-440b-b2fa-46a7360e005d', 'sgk-l12-c06--bai18-xac-suat-co-dieu-kien', NULL, NULL, 0.95),
  ('c2aa9a16-b29e-4958-8242-6460c6bafe99', 'sgk-l12-c06--bai18-xac-suat-co-dieu-kien', NULL, NULL, 0.95),
  ('56bc2b0a-f827-4071-b663-504b60709d66', 'sgk-l12-c06--bai-tap-cuoi-chuong', NULL, NULL, 0.8),
  ('197284de-3a69-4cd3-9749-370b5ef41fc4', 'sgk-l12-c06--bai-tap-cuoi-chuong', NULL, NULL, 0.8),
  ('492d4ac0-923c-408a-988f-558830b3dd39', 'sgk-l12-cd--cd01-bien-ngau-nhien-roi-rac', NULL, NULL, 0.95),
  ('8f1cbf49-76a6-4d7d-bb4a-65763ee4bdcf', 'sgk-l12-cd--cd01-bien-ngau-nhien-roi-rac', NULL, NULL, 0.95),
  ('71d2f4d0-c687-4824-8c4b-3bbb44f71244', 'sgk-l12-cd--cd01-bien-ngau-nhien-roi-rac', NULL, NULL, 0.95),
  ('a474d265-0b39-47b3-86a2-eed336c603a9', 'sgk-l12-cd--cd02-bai-toan-toi-uu', NULL, NULL, 0.95),
  ('09d4c799-fc1d-4ec3-9dae-13a38425993e', 'sgk-l12-cd--cd02-bai-toan-toi-uu', NULL, NULL, 0.95),
  ('4c315c06-cded-4c1d-a35c-e570af7b947c', 'sgk-l12-cd--cd03-van-de-tai-chinh', NULL, NULL, 0.95),
  ('1b2be08c-1226-4390-b11d-2d6f6a84d1ee', 'sgk-l12-cd--cd03-van-de-tai-chinh', NULL, NULL, 0.95),
  ('3cc96016-ca6f-4b50-8dd4-a32d9e109bae', 'sgk-l10-c02--bai-tap-cuoi-chuong', NULL, NULL, 0.8),
  ('5f326892-dd44-438d-ab7d-0da345c2ef2d', 'sgk-l10-c02--bai03-bat-phuong-trinh-bac-nhat-hai-an', NULL, NULL, 0.95),
  ('59657e27-f713-4872-aa46-265f8ef08cd4', 'sgk-l10-c02--bai04-he-bat-phuong-trinh-bac-nhat-hai-an', NULL, NULL, 0.95),
  ('9aff6d37-72d4-4bc8-9a50-4553e4716f49', 'sgk-l10-c02--bai04-he-bat-phuong-trinh-bac-nhat-hai-an', NULL, NULL, 0.95),
  ('5bbb4dbe-df45-450e-bf2b-22eb963d31eb', 'sgk-l11-c02--bai06-cap-so-cong', NULL, NULL, 0.95),
  ('97270c22-2b27-4ede-bc01-57219b1c4493', 'sgk-l11-c02--bai07-cap-so-nhan', NULL, NULL, 0.95),
  ('cat-day-so', 'sgk-l11-c02--bai05-day-so', NULL, NULL, 0.95),
  ('4a4291a4-022a-41fb-8977-64f7208924e5', 'sgk-l11-c06--bai-tap-cuoi-chuong', NULL, NULL, 0.8),
  ('6f1a426d-6624-49c7-a553-7aa3c3b303cb', 'sgk-l11-c06--bai20-ham-so-mu-va-ham-so-logarit', NULL, NULL, 0.95),
  ('3141ad9a-f48c-42c9-81ff-c2baa6ef1b68', 'sgk-l11-c06--bai18-luy-thua-voi-so-mu-thuc', NULL, NULL, 0.95),
  ('ac302947-b20a-44e7-8021-4f191e6614cd', 'sgk-l11-c06--bai19-logarit', NULL, NULL, 0.95),
  ('eab24762-b947-4d02-8c0f-fdf84f9ba799', 'sgk-l11-c06--bai21-phuong-trinh-bat-phuong-trinh-mu-logarit', NULL, NULL, 0.95),
  ('739243e0-291e-41a0-ac8f-966cde91b4ec', 'sgk-l11-c06--bai-tap-cuoi-chuong', NULL, 'mu-logarit', 0.5),
  ('20d33121-8d18-413c-91b6-60b5c1ad5cf9', 'sgk-l10-c06--bai17-dau-cua-tam-thuc-bac-hai', NULL, NULL, 0.95),
  ('461040a8-bc00-4a4e-bf65-9f341ba3f279', 'sgk-l10-c06--bai17-dau-cua-tam-thuc-bac-hai', NULL, NULL, 0.95),
  ('2f9ada86-8460-4255-a289-87a2216dd9a6', 'sgk-l10-c06--bai16-ham-so-bac-hai', NULL, NULL, 0.95),
  ('1036aaaa-96da-4d7b-a5e3-255d75b220e3', 'sgk-l10-c06--bai15-ham-so', NULL, NULL, 0.95),
  ('7aba9544-b6b2-4d54-89c8-dad4269caf5b', 'sgk-l10-c06--bai18-phuong-trinh-quy-ve-bac-hai', NULL, NULL, 0.95),
  ('5b58f19a-a5d3-43cf-8fdb-2deabf6e4c6f', 'sgk-l10-c06--bai-tap-cuoi-chuong', NULL, NULL, 0.5),
  ('dfa30433-9eee-44e9-bacd-a02cfbc6f3d8', 'sgk-l11-c01--bai-tap-cuoi-chuong', NULL, NULL, 0.8),
  ('11ec37c1-ca38-459b-b134-4edda9135d08', 'sgk-l11-c01--bai01-gia-tri-luong-giac-cua-goc-luong-giac', NULL, 'luong-giac-gt', 0.7),
  ('a387d904-509a-4183-9757-85d0b3fc201a', 'sgk-l11-c01--bai01-gia-tri-luong-giac-cua-goc-luong-giac', NULL, NULL, 0.95),
  ('5401f623-fb42-40ef-8b2b-d06ddd1bf382', 'sgk-l11-c01--bai03-ham-so-luong-giac-va-do-thi', NULL, NULL, 0.95),
  ('9618fb73-fc54-4e44-9a86-b70caef7fc04', 'sgk-l11-c01--bai04-phuong-trinh-luong-giac-co-ban', NULL, NULL, 0.95),
  ('e8c12fb3-efd9-479a-8be4-e1c1cebe47e3', 'sgk-l11-c01--bai-tap-cuoi-chuong', NULL, 'luong-giac', 0.5),
  ('14cfc21d-248c-4674-9f43-533fc6d5847c', 'sgk-l10-c01--bai-tap-cuoi-chuong', NULL, NULL, 0.8),
  ('bbca0024-b46a-46ab-8b0e-0cd50503757b', 'sgk-l10-c01--bai01-menh-de', NULL, NULL, 0.95),
  ('37a00bb7-7ccb-423f-82e6-04089e8d5877', 'sgk-l10-c01--bai01-menh-de', NULL, NULL, 0.95),
  ('dfaa394b-acdf-4803-a437-9803b6eb3dfe', 'sgk-l10-c01--bai02-tap-hop-va-cac-phep-toan', NULL, NULL, 0.95),
  ('00b1fe57-ed5f-4f8e-8913-4c25868527d1', 'sgk-l10-c01--bai02-tap-hop-va-cac-phep-toan', NULL, NULL, 0.95),
  ('c47ddc17-1381-4a17-894c-9050d6a17501', 'sgk-l10-c01--bai-tap-cuoi-chuong', NULL, 'menh-de-tap-hop', 0.5),
  ('31aea849-ef7d-477f-a8f6-f8914585e01a', 'sgk-l10-c08--bai25-nhi-thuc-newton', NULL, NULL, 0.95),
  ('a74fbadd-ea03-4bb0-86c9-9f9f8e4c4bc3', 'sgk-l10-c08--bai23-quy-tac-dem', NULL, NULL, 0.95),
  ('c02edae7-7fc3-4118-a1f0-d844043da187', 'sgk-l10-c08--bai24-hoan-vi-chinh-hop-to-hop', NULL, NULL, 0.95),
  ('577da12f-da91-4549-ab18-a4c968a448bb', 'sgk-l11-c09--bai32-cac-quy-tac-tinh-dao-ham', NULL, 'dao-ham', 0.8),
  ('3a7974f0-ab22-4659-bdb4-1d7f691aad1a', 'sgk-l11-c09--bai32-cac-quy-tac-tinh-dao-ham', NULL, 'dao-ham', 0.8),
  ('2b2a8dcf-4df4-4ae3-9506-f8886c7f1c0e', 'sgk-l11-c09--bai31-dinh-nghia-va-y-nghia-cua-dao-ham', NULL, NULL, 0.95),
  ('856e4a2b-a610-44f0-8444-9c468c0f76bc', 'sgk-l11-c09--bai31-dinh-nghia-va-y-nghia-cua-dao-ham', NULL, NULL, 0.95),
  ('1077350c-e06e-4493-9e03-a11bda2545db', 'sgk-l11-c09--bai-tap-cuoi-chuong', NULL, 'dao-ham', 0.5),
  ('0c32bfd6-58cb-408e-9ca2-44a1e1cda158', 'sgk-l11-c07--bai22-hai-duong-thang-vuong-goc', NULL, NULL, 0.95),
  ('ee7a03c2-8fb3-4a68-a1f6-194eedf44d49', 'sgk-l11-c07--bai25-hai-mat-phang-vuong-goc', NULL, NULL, 0.85),
  ('1b26e0a1-9405-4f86-9007-fa69a22ce1ac', 'sgk-l11-c07--bai27-the-tich', NULL, NULL, 0.95),
  ('d4f72746-0fef-48da-9acc-a333164acd37', 'sgk-l11-c07--bai27-the-tich', NULL, NULL, 0.95),
  ('c7b32108-7009-404c-bc01-8336c0364492', 'sgk-l11-c07--bai24-phep-chieu-vuong-goc', NULL, NULL, 0.95),
  ('945a73dc-20c9-4df4-95e0-40930eeb38bf', 'sgk-l11-c07--bai25-hai-mat-phang-vuong-goc', NULL, NULL, 0.95),
  ('638d0c34-af09-4561-8c67-99edc2c15806', 'sgk-l11-c07--bai26-khoang-cach', NULL, NULL, 0.95),
  ('2dd07105-d9d2-4efc-b68a-3fddd87b3c42', 'sgk-l11-c07--bai-tap-cuoi-chuong', NULL, 'vuong-goc', 0.5),
  ('d3aea553-0ed2-4d81-a696-b09072444ad2', 'sgk-l11-c04--bai13-hai-mat-phang-song-song', NULL, NULL, 0.9),
  ('a89fd279-a7fe-4526-8025-a933126e3eb8', 'sgk-l11-c04--bai10-duong-thang-va-mat-phang', NULL, 'song-song', 0.8),
  ('dd0bc553-4fba-442c-b035-363aecc006fc', NULL, NULL, 'hinh-11', 0.5),
  ('a4fe6938-3847-4dfd-9068-183b5cf4097c', 'sgk-l12-c05--bai-tap-cuoi-chuong', NULL, NULL, 0.8),
  ('e3a9c3ce-a811-410c-9b66-d5e59f5e3b4f', 'sgk-l12-c02--bai04-bai-tap-cuoi-chuong', NULL, NULL, 0.8),
  ('189c4f47-df0e-41d2-b6cb-d487fbfaa897', 'sgk-l12-c02--bai03-bieu-thuc-toa-do-cua-cac-phep-toan-vecto', NULL, NULL, 0.95),
  ('c8cd8399-f65b-4fe1-87ef-dc5e07407a7f', 'sgk-l12-c02--bai01-vecto-trong-khong-gian', NULL, NULL, 0.95),
  ('053f8b66-e14b-465d-aff8-92ae6e052042', 'sgk-l12-c02--bai02-he-truc-toa-do-trong-khong-gian', NULL, NULL, 0.95),
  ('758147f4-a831-4900-8382-8f22595aa826', 'sgk-l12-c05--bai17-phuong-trinh-mat-cau', NULL, NULL, 0.95),
  ('64f36143-4412-4026-b29d-834cae509db9', 'sgk-l12-c05--bai17-phuong-trinh-mat-cau', NULL, NULL, 0.95),
  ('65333047-b7e7-4e75-80b1-690a0eac1ac4', 'sgk-l12-c05--bai17-phuong-trinh-mat-cau', NULL, NULL, 0.95),
  ('7d8d0cae-851e-402f-9048-1534ad6b58b7', 'sgk-l12-c05--bai14-phuong-trinh-mat-phang', NULL, NULL, 0.95),
  ('c557d09f-d852-4450-8b51-ee4d075b3517', 'sgk-l12-c05--bai14-phuong-trinh-mat-phang', NULL, NULL, 0.95),
  ('e3288a05-7d41-46ca-b4c4-6ec01e30ff4e', 'sgk-l12-c05--bai15-phuong-trinh-duong-thang', NULL, NULL, 0.95),
  ('020c0aef-7489-4c1a-9e04-541dd721cbb1', 'sgk-l12-c05--bai15-phuong-trinh-duong-thang', NULL, NULL, 0.95),
  ('87d26d3a-ff43-43ca-86eb-8a7c8e3d1362', 'sgk-l12-c05--bai-tap-cuoi-chuong', NULL, 'oxyz', 0.6),
  ('961529ea-9871-474f-b2bb-924abcf77d03', 'sgk-l12-c05--bai-tap-cuoi-chuong', NULL, 'oxyz', 0.5),
  ('03e9fedc-0d0d-42cb-82f7-a36569f8d159', 'sgk-l10-c07--bai19-phuong-trinh-duong-thang', NULL, NULL, 0.95),
  ('9bf1bca3-9c2c-4b12-9d30-d29f74f9529e', 'sgk-l10-c07--bai19-phuong-trinh-duong-thang', NULL, NULL, 0.95),
  ('45e2fb43-2ae8-484c-b9f2-8ec5aa76a2e3', 'sgk-l10-c04--bai10-vecto-trong-mat-phang-toa-do', NULL, NULL, 0.95),
  ('11d7f8a8-1f11-4442-83fb-24c600ea7d56', 'sgk-l10-c07--bai20-vi-tri-tuong-doi-goc-khoang-cach', NULL, NULL, 0.95),
  ('13642ee7-5176-4d30-93e5-e5d27c6169c5', 'sgk-l10-c07--bai20-vi-tri-tuong-doi-goc-khoang-cach', NULL, NULL, 0.95),
  ('1cc6b826-7276-414b-9a05-cdf78fde164b', 'sgk-l10-c07--bai21-duong-tron', NULL, NULL, 0.95),
  ('66f62f0e-d4b7-434a-b173-88a8c8cd3216', 'sgk-l10-c07--bai-tap-cuoi-chuong', NULL, NULL, 0.5),
  ('ab4f09ce-489b-496e-a667-5d605db3f93e', 'sgk-l10-c04--bai-tap-cuoi-chuong', NULL, 'vecto', 0.5),
  ('d3e29b68-a474-444f-9b69-88b1d67676f9', NULL, NULL, 'vecto', 0.5),
  ('b3648c97-cc87-4d21-8d07-400157f5dd34', 'sgk-l12-c01--bai-tap-cuoi-chuong', NULL, NULL, 0.8),
  ('746b63f6-4a5a-48b2-af86-73ae409ee0cf', 'sgk-l12-c01-bai04', NULL, NULL, 0.95),
  ('16d3b8f4-a408-4be5-9618-cd6e23980727', 'sgk-l12-c01-bai04', NULL, NULL, 0.95),
  ('c36c2176-6d31-4c6b-835a-78e43d4161ff', 'sgk-l12-c01--bai06-khao-sat-su-bien-thien-va-ve-do-thi-ham-so', NULL, 'khao-sat', 0.9),
  ('c063cd0e-c52c-459b-b738-a3009e971949', 'sgk-l12-c01--bai06-khao-sat-su-bien-thien-va-ve-do-thi-ham-so', NULL, NULL, 0.95),
  ('6ccaa906-3bd5-439f-8960-9f21b86c2413', 'sgk-l12-c01--bai06-khao-sat-su-bien-thien-va-ve-do-thi-ham-so', NULL, 'khao-sat', 0.9),
  ('15f6b8ec-62ba-4d83-adc3-343297d97c76', 'sgk-l12-c01--bai06-khao-sat-su-bien-thien-va-ve-do-thi-ham-so', NULL, NULL, 0.95),
  ('f0ba5a07-22f5-4cd7-93e9-cf26c24da5c5', 'sgk-l12-c01--bai05-duong-tiem-can-cua-do-thi-ham-so', NULL, NULL, 0.95),
  ('aa8ec040-103e-4768-944e-ac532b08d331', 'sgk-l12-c01-tinh-don-dieu-cua-ham-so-w2k0', 'bc322da6-2aaa-41fc-82d0-8df821fa639c', 'don-dieu-cuc-tri', 0.8),
  ('6035debf-7564-4e98-8028-35405ea4dd50', 'sgk-l12-c01-tinh-don-dieu-cua-ham-so-w2k0', 'bc322da6-2aaa-41fc-82d0-8df821fa639c', NULL, 0.95),
  ('00f3a98a-9698-4ba4-9eaf-a881c00699c6', 'sgk-l12-c01-tinh-don-dieu-cua-ham-so-w2k0', 'bc322da6-2aaa-41fc-82d0-8df821fa639c', NULL, 0.95),
  ('96f86b59-cd57-42e5-8606-cf454c78b95b', 'sgk-l12-c01-tinh-don-dieu-cua-ham-so-w2k0', 'd880b731-d9f4-46c1-8e05-3099c77a418a', NULL, 0.95),
  ('5a566266-1bea-455c-b504-9f53d46f4079', 'sgk-l12-c01--bai07-ung-dung-dao-ham-giai-bai-toan-thuc-te', NULL, NULL, 0.95),
  ('2d90023c-4d7c-47c6-bb86-25d467669d08', 'sgk-l12-c01--bai07-ung-dung-dao-ham-giai-bai-toan-thuc-te', NULL, NULL, 0.95),
  ('e2ef087b-2914-4d5a-93de-674fe5687832', 'sgk-l12-c01--bai07-ung-dung-dao-ham-giai-bai-toan-thuc-te', NULL, NULL, 0.95),
  ('bc022833-5914-4caf-92a8-d1886bdfebd2', 'sgk-l12-c01--bai07-ung-dung-dao-ham-giai-bai-toan-thuc-te', NULL, NULL, 0.95),
  ('71563f6a-71d3-45f1-b41b-4e7afd5bed05', 'sgk-l12-c01--bai07-ung-dung-dao-ham-giai-bai-toan-thuc-te', NULL, NULL, 0.95),
  ('f4c4d33f-d961-445e-99b6-0eccddbca9ca', 'sgk-l12-c01--bai-tap-cuoi-chuong', NULL, 'giai-tich-12', 0.5),
  ('edd410f0-916a-4b9a-ac29-e129666ad4d4', 'sgk-l12-c04--bai11-nguyen-ham', NULL, NULL, 0.95),
  ('37ec4dad-1e26-4b63-ae4c-8582145cb7e3', 'sgk-l12-c04--bai11-nguyen-ham', NULL, NULL, 0.95),
  ('08e5bba6-8a9c-4a37-b698-0828fbabd538', 'sgk-l12-c04--bai11-nguyen-ham', NULL, NULL, 0.95),
  ('58d96416-e87d-4b2c-a18f-4ceeafd8faf6', 'sgk-l12-c04--bai11-nguyen-ham', NULL, NULL, 0.95),
  ('8fef82b7-4521-4263-8513-8cfe55e221e5', 'sgk-l12-c04--bai11-nguyen-ham', NULL, NULL, 0.95),
  ('db06ac88-2033-4e1f-8504-945d7e11e4b5', 'sgk-l12-c04--bai13-ung-dung-hinh-hoc-cua-tich-phan', NULL, NULL, 0.95),
  ('1ecfbffc-39c1-4e41-8816-ff633ad14d57', 'sgk-l12-c04--bai12-tich-phan', NULL, NULL, 0.95),
  ('7cba18e8-0501-49f9-9f2b-14485d8b45db', 'sgk-l12-c04--bai12-tich-phan', NULL, 'nguyen-ham-tich-phan', 0.7),
  ('3e29f363-f8f1-40dc-a923-bdcd008cce35', 'sgk-l12-c04--bai12-tich-phan', NULL, 'nguyen-ham-tich-phan', 0.7),
  ('a4afd233-c7da-43fe-9dde-8b9ddf70ab88', 'sgk-l12-c04--bai-tap-cuoi-chuong', NULL, 'nguyen-ham-tich-phan', 0.5),
  ('8b115463-ad80-49ec-9d64-6dcb30273a97', 'sgk-l11-c03--bai-tap-cuoi-chuong', NULL, 'thong-ke-ghep-nhom', 0.5),
  ('1c51e98a-7ae0-47d8-95ad-8556b26bf32a', 'sgk-l11-c03--bai-tap-cuoi-chuong', NULL, 'thong-ke-ghep-nhom', 0.5),
  ('f0e9773b-53cb-4282-97b5-8c710e1e9b67', 'sgk-l11-c03--bai08-mau-so-lieu-ghep-nhom', NULL, NULL, 0.95),
  ('1160f0e1-65b3-4219-93be-14d0a2dd2b21', 'sgk-l11-c03--bai-tap-cuoi-chuong', NULL, 'thong-ke-ghep-nhom', 0.5),
  ('cefdec4b-eaf5-48cf-880f-e82c374dcdeb', 'sgk-l10-c05--bai-tap-cuoi-chuong', NULL, NULL, 0.8),
  ('5e0843a9-76df-400e-8c0e-f06d3581b985', 'sgk-l10-c05--bai13-xu-the-trung-tam', NULL, NULL, 0.95),
  ('17661fa1-d04f-429e-a2f2-5ca1d40a42d0', 'sgk-l10-c05--bai14-do-phan-tan', NULL, NULL, 0.95),
  ('74a8f817-5ef1-4bfa-8726-65c93c366e2c', 'sgk-l10-c05--bai12-so-gan-dung-va-sai-so', NULL, NULL, 0.95),
  ('4c13d0d5-1bbd-44a0-b68d-4451b0066fb5', 'sgk-l10-c05--bai12-so-gan-dung-va-sai-so', NULL, NULL, 0.95),
  ('ad0600d9-89f7-44d8-bc39-30f15aaf961d', 'sgk-l10-c05--bai12-so-gan-dung-va-sai-so', NULL, NULL, 0.95),
  ('7cec62de-7537-40af-90a8-4956d8075bc2', 'sgk-l10-c05--bai12-so-gan-dung-va-sai-so', NULL, NULL, 0.95),
  ('sgk-l12-pl--phu-luc-c-conic-lop10', 'sgk-l10-c07--bai22-ba-duong-conic', NULL, NULL, 0.95),
  ('sgk-l12-pl--phu-luc-b-dai-so-toi-uu-lop10', NULL, NULL, 'global', 0.5);

INSERT INTO public.sgk_content_rules (ruleset, priority, pattern, section_id, theory_id, confidence) VALUES
  ('thong-ke-ghep-nhom', 10, '^(?=.*(phương sai|độ lệch chuẩn))(?=.*(khoảng tứ phân vị|khoảng biến thiên))', 'sgk-l12-c03--bai03-bai-tap-cuoi-chuong', NULL, 0.8),
  ('thong-ke-ghep-nhom', 20, 'phương sai|độ lệch (tiêu )?chuẩn|mức độ phân tán', 'sgk-l12-c03--bai02-phuong-sai-va-do-lech-chuan', NULL, 0.9),
  ('thong-ke-ghep-nhom', 30, 'khoảng tứ phân vị|khoảng biến thiên|giá trị ngoại lệ|\\delta\s*_?\{?q', 'sgk-l12-c03--bai01-khoang-bien-thien-va-khoang-tu-phan-vi', NULL, 0.9),
  ('thong-ke-ghep-nhom', 40, 'tứ phân vị|trung vị|mốt|trung bình|m_[oe]\y|\\overline\{?x', 'sgk-l11-c03--bai09-xu-the-trung-tam-ghep-nhom', NULL, 0.9),
  ('thong-ke-ghep-nhom', 50, 'giá trị đại diện|độ dài (của )?(mỗi )?nhóm|tần số|nhóm', 'sgk-l11-c03--bai08-mau-so-lieu-ghep-nhom', NULL, 0.7),
  ('bien-co', 10, 'độc lập|cùng bắn|bắn (vào|trúng)', 'sgk-l11-c08--bai30-cong-thuc-nhan-xac-suat', NULL, 0.85),
  ('bien-co', 20, 'xung khắc|\\cup|biến cố hợp|đối nhau|\\overline', 'sgk-l11-c08--bai29-cong-thuc-cong-xac-suat', NULL, 0.85),
  ('bien-co', 30, 'gieo|xúc xắc|súc sắc|đồng xu|không gian mẫu', 'sgk-l10-c09--bai26-bien-co-va-xac-suat-co-dien', NULL, 0.8),
  ('xs-co-dien', 10, 'biến cố độc lập|độc lập với nhau', 'sgk-l11-c08--bai30-cong-thuc-nhan-xac-suat', NULL, 0.8),
  ('xs-co-dien', 20, 'gieo|xúc xắc|súc sắc|đồng xu|không gian mẫu là', 'sgk-l10-c09--bai26-bien-co-va-xac-suat-co-dien', NULL, 0.85),
  ('giai-tich-12', 10, 'nguyên hàm|\\int', 'sgk-l12-c04--bai-tap-cuoi-chuong', NULL, 0.6),
  ('giai-tich-12', 20, '^(?=.*((triệu|nghìn|ngàn|tỉ|tỷ) đồng|sản phẩm|công ty|nhà máy|xí nghiệp|cửa hàng|người ta|\y(ông|bác|bạn|anh|chị|em)\y|vận tốc|tốc độ|quãng đường|lợi nhuận|chi phí|doanh thu|dân số|nồng độ|nhiệt độ|vi khuẩn|bệnh|\ykm\y|\ymét\y|giây|\yphút\y|\ygiờ\y|\d\s*\$?\s*(\\text\s*\{\s*|\\mathrm\s*\{\s*|\\,\s*|\(\s*)?(cm|dm|m)\y|tấm (bìa|tôn|nhôm)|máy bay|con thuyền|hòn đảo|hồ nước|mô hình ho[áa]|bể |hộp|mảnh đất|cây cầu))(?=.*((lớn|nhỏ|cao|thấp|dài|ngắn|nhanh|chậm|ít|nhiều|muộn|sớm|rẻ|xa|gần|bé) nhất|tối (đa|thiểu|ưu)|tốn ít|tốc độ|vận tốc|mô hình|mô phỏng|xấp xỉ|ước tính|hàm số|bao nhiêu))', 'sgk-l12-c01--bai07-ung-dung-dao-ham-giai-bai-toan-thuc-te', NULL, 0.8),
  ('giai-tich-12', 30, '^true_false§(?=.*tiệm cận)(?=.*(đồng biến|nghịch biến|đơn điệu|cực trị|cực đại|cực tiểu))', 'sgk-l12-c01--bai06-khao-sat-su-bien-thien-va-ve-do-thi-ham-so', NULL, 0.85),
  ('giai-tich-12', 40, 'tâm đối xứng|trục đối xứng', 'sgk-l12-c01--bai06-khao-sat-su-bien-thien-va-ve-do-thi-ham-so', NULL, 0.8),
  ('giai-tich-12', 50, 'tiệm cận', 'sgk-l12-c01--bai05-duong-tiem-can-cua-do-thi-ham-so', NULL, 0.9),
  ('giai-tich-12', 60, '^true_false§(?=.*(đồng biến|nghịch biến|đơn điệu|cực trị|cực đại|cực tiểu))(?=.*((giá trị|gtln|gtnn|điểm).{0,25}(lớn nhất|nhỏ nhất)|gtln|gtnn|\\(min|max)|\ymaxi?|\ymin))', 'sgk-l12-c01--bai-tap-cuoi-chuong', NULL, 0.8),
  ('giai-tich-12', 70, '(giá trị|gtln|gtnn|điểm).{0,25}(lớn nhất|nhỏ nhất)|gtln|gtnn|\\(min|max)|\ymaxi?|\ymin|(lớn|nhỏ) nhất', 'sgk-l12-c01-bai04', NULL, 0.9),
  ('giai-tich-12', 80, 'cực trị|cực đại|cực tiểu', 'sgk-l12-c01-tinh-don-dieu-cua-ham-so-w2k0', 'd880b731-d9f4-46c1-8e05-3099c77a418a', 0.9),
  ('giai-tich-12', 90, 'đồng biến|nghịch biến|đơn điệu', 'sgk-l12-c01-tinh-don-dieu-cua-ham-so-w2k0', 'bc322da6-2aaa-41fc-82d0-8df821fa639c', 0.9),
  ('giai-tich-12', 100, '\\lim', 'sgk-l12-c01--bai05-duong-tiem-can-cua-do-thi-ham-so', NULL, 0.6),
  ('giai-tich-12', 110, 'đồ thị|bảng biến thiên|đường cong|cắt trục|giao điểm', 'sgk-l12-c01--bai06-khao-sat-su-bien-thien-va-ve-do-thi-ham-so', NULL, 0.7),
  ('don-dieu-cuc-tri', 10, 'cực trị|cực đại|cực tiểu', 'sgk-l12-c01-tinh-don-dieu-cua-ham-so-w2k0', 'd880b731-d9f4-46c1-8e05-3099c77a418a', 0.95),
  ('don-dieu-cuc-tri', 20, 'đồng biến|nghịch biến|đơn điệu', 'sgk-l12-c01-tinh-don-dieu-cua-ham-so-w2k0', 'bc322da6-2aaa-41fc-82d0-8df821fa639c', 0.95),
  ('nguyen-ham-tich-phan', 10, 'diện tích|thể tích|tròn xoay|quay (quanh|hình|xung)|hình phẳng|khối (nón|trụ|cầu)|dung tích|giới hạn bởi', 'sgk-l12-c04--bai13-ung-dung-hinh-hoc-cua-tich-phan', NULL, 0.85),
  ('nguyen-ham-tich-phan', 20, '\\int\s*(\\limits)?\s*_|tích phân|\\displaystyle\s*\\int_', 'sgk-l12-c04--bai12-tich-phan', NULL, 0.9),
  ('nguyen-ham-tich-phan', 30, 'nguyên hàm|\\int|họ các hàm', 'sgk-l12-c04--bai11-nguyen-ham', NULL, 0.9),
  ('nguyen-ham-tich-phan', 40, 'vận tốc|quãng đường|gia tốc|m/s|tốc độ', 'sgk-l12-c04--bai12-tich-phan', NULL, 0.75),
  ('oxyz', 10, 'trong mặt phẳng.{0,30}oxy(?!z)', 'sgk-l10-c07--bai-tap-cuoi-chuong', NULL, 0.6),
  ('oxyz', 20, '^true_false§(?=.*mặt cầu)(?=.*(phương trình (tổng quát |của )?(mặt phẳng|đường thẳng)|vectơ (chỉ phương|pháp tuyến)|vecto (chỉ phương|pháp tuyến)))', 'sgk-l12-c05--bai-tap-cuoi-chuong', NULL, 0.75),
  ('oxyz', 30, 'mặt cầu|(hình|khối|quả) cầu|bán kính|vùng phủ sóng|phạm vi', 'sgk-l12-c05--bai17-phuong-trinh-mat-cau', NULL, 0.85),
  ('oxyz', 40, 'góc (giữa|tạo bởi|hợp bởi|nhị diện)|số đo (của )?góc|tạo với .{0,40} góc', 'sgk-l12-c05--bai16-cong-thuc-tinh-goc', NULL, 0.8),
  ('oxyz', 50, '^true_false§(?=.*(đường thẳng|chỉ phương))(?=.*(phương trình.{0,30}mặt phẳng|pháp tuyến))', 'sgk-l12-c05--bai-tap-cuoi-chuong', NULL, 0.75),
  ('oxyz', 60, 'đường thẳng|chỉ phương|bay thẳng|chuyển động thẳng|tia (sáng|laser)|\\frac\{x|\\begin\{cases\}\s*x\s*=', 'sgk-l12-c05--bai15-phuong-trinh-duong-thang', NULL, 0.8),
  ('oxyz', 70, 'phương trình.{0,30}mặt phẳng|pháp tuyến|mặt phẳng(?!\s*(toạ độ|tọa độ)?\s*\$?\s*\(?\s*oxy)', 'sgk-l12-c05--bai14-phuong-trinh-mat-phang', NULL, 0.75),
  ('oxyz', 80, 'lực|toạ độ|tọa độ|oxyz|\(\s*-?\d+\s*;\s*-?\d+\s*;', 'sgk-l12-c02--bai03-bieu-thuc-toa-do-cua-cac-phep-toan-vecto', NULL, 0.7),
  ('vecto', 10, 'oxyz|\(\s*-?\d+\s*;\s*-?\d+\s*;\s*-?\d+\s*\)', 'sgk-l12-c02--bai03-bieu-thuc-toa-do-cua-cac-phep-toan-vecto', NULL, 0.8),
  ('vecto', 20, 'không gian|hình hộp|tứ diện|lập phương|hình chóp|lăng trụ|s\.\s*abc', 'sgk-l12-c02--bai01-vecto-trong-khong-gian', NULL, 0.9),
  ('vecto', 30, 'oxy|toạ độ|tọa độ|\(\s*-?\d+\s*;\s*-?\d+\s*\)', 'sgk-l10-c04--bai10-vecto-trong-mat-phang-toa-do', NULL, 0.85),
  ('vecto', 40, 'tích vô hướng|góc giữa|\\cdot\s*\\(vec|overrightarrow)\s*\{?|\\cos|công (sinh|của|thực)|vuông góc', 'sgk-l10-c04--bai11-tich-vo-huong-cua-hai-vecto', NULL, 0.85),
  ('vecto', 50, '\d\s*\\(vec|overrightarrow)\s*\{?|\\frac.{0,14}\\(vec|overrightarrow)\s*\{?|\yk\s*\\(vec|overrightarrow)\s*\{?|[mxy]\s*\\(vec|overrightarrow)\s*\{?|trọng tâm|thẳng hàng', 'sgk-l10-c04--bai09-tich-cua-mot-vecto-voi-mot-so', NULL, 0.85),
  ('vecto', 60, 'tổng|hiệu|lực|[+-]\s*\\(vec|overrightarrow)\s*\{?|trung điểm|quy tắc', 'sgk-l10-c04--bai08-tong-va-hieu-cua-hai-vecto', NULL, 0.85),
  ('vecto', 70, 'cùng hướng|ngược hướng|cùng phương|bằng nhau|khác vectơ|vectơ|vecto', 'sgk-l10-c04--bai07-cac-khai-niem-mo-dau', NULL, 0.7),
  ('luong-giac', 10, '^(?!.*đồ thị)(?=.*(tam giác|\\triangle))(?=.*(diện tích|bán kính|\ycm\y|\y(ab|bc|ac)\s*=))', 'sgk-l10-c03--bai06-he-thuc-luong-trong-tam-giac', NULL, 0.75),
  ('luong-giac', 20, '^(?=.*(đạo hàm|f\s*\''\s*\())(?=.*(lớn nhất|nhỏ nhất))', 'sgk-l12-c01-bai04', NULL, 0.8),
  ('luong-giac', 30, 'đạo hàm|f\s*\''\s*\(|cực trị', 'sgk-l12-c01--bai-tap-cuoi-chuong', NULL, 0.7),
  ('luong-giac', 40, 'ăng-ten|tam giác abc.{0,40}(cạnh|biết)|định l[íý] (sin|côsin)', 'sgk-l10-c03--bai06-he-thuc-luong-trong-tam-giac', NULL, 0.6),
  ('luong-giac', 50, 'phương trình|nghiệm', 'sgk-l11-c01--bai04-phuong-trinh-luong-giac-co-ban', NULL, 0.9),
  ('luong-giac', 60, 'hàm số|tuần hoàn|chu k[ìỳ]|tập xác định|tập giá trị|y\s*=\s*\\?(sin|cos|tan|cot)|dao động|sóng', 'sgk-l11-c01--bai03-ham-so-luong-giac-va-do-thi', NULL, 0.8),
  ('luong-giac', 70, 'nhân đôi|công thức (cộng|biến đổi|hạ bậc)|tổng thành tích|tích thành tổng', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.95),
  ('luong-giac', 80, '\\?(sin|cos|tan|cot)\s*(\^\s*\{?\d\}?)?\s*(\\left)?\s*[({]*\s*[2-9]\s*(\\?(alpha|beta|varphi|gamma)|x|a|b|u)\y', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.85),
  ('luong-giac', 90, '\\?(sin|cos|tan|cot)\s*(\^\s*\{?\d\}?)?\s*(\\left)?\s*\{?\(\s*(\\?(alpha|beta|varphi|gamma)|x|a|b|u)\s*[+-]\s*((\\?(alpha|beta|varphi|gamma)|x|a|b|u)\y|\\d?frac\s*\{\s*\d?\s*\\pi\s*\}\s*\{\s*[346]\s*\}|(30|45|60|120|150)\s*\^)', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.85),
  ('luong-giac', 100, '\\?(sin|cos|tan|cot)\s*(\\left)?\s*\{?\(\s*(\\d?frac\s*\{\s*\d?\s*\\pi\s*\}\s*\{\s*[346]\s*\}|(30|45|60|120|135|150)\s*\^\s*\{?\\circ\}?)\s*[+-]\s*(\\?(alpha|beta|varphi|gamma)|x|a|b|u)', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.85),
  ('luong-giac', 110, '\\?(sin|cos|tan|cot)\s*(\\?(alpha|beta|varphi|gamma)|x|a|b|u)\s*(\\cdot|\.|\s)?\s*\\?(sin|cos|tan|cot)\s*\\?(beta|b|y)\y|\\?(sin|cos|tan|cot)\s*\\?(alpha|a|x)\s*[+-]\s*\\?(sin|cos|tan|cot)\s*\\?(beta|b|y)\y|\\d?frac\s*\{\s*\\?(alpha|x|a)\s*\}\s*\{\s*2\s*\}', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.85),
  ('luong-giac', 120, '\\(sin|cos|tan|cot)|\y(sin|cos|tan|cot)|\\pi|radian|đường tròn lượng giác|góc lượng giác', 'sgk-l11-c01--bai01-gia-tri-luong-giac-cua-goc-luong-giac', NULL, 0.8),
  ('dao-ham', 10, 'đạo hàm cấp (hai|2|ii)|f\s*''''|y\s*''''|f\^\{\\prime\s*\\prime\}|gia tốc', 'sgk-l11-c09--bai33-dao-ham-cap-hai', NULL, 0.9),
  ('dao-ham', 20, 'tiếp tuyến|hệ số góc|định nghĩa|tức thời|\\lim', 'sgk-l11-c09--bai31-dinh-nghia-va-y-nghia-cua-dao-ham', NULL, 0.85),
  ('dao-ham', 30, 'đạo hàm|y\s*''|f\s*''', 'sgk-l11-c09--bai32-cac-quy-tac-tinh-dao-ham', NULL, 0.85),
  ('mu-logarit', 10, 'phương trình|nghiệm', 'sgk-l11-c06--bai21-phuong-trinh-bat-phuong-trinh-mu-logarit', NULL, 0.9),
  ('mu-logarit', 20, 'hàm số|tập xác định|đồ thị|\yph\y|richter|cường độ âm', 'sgk-l11-c06--bai20-ham-so-mu-va-ham-so-logarit', NULL, 0.85),
  ('mu-logarit', 30, '\\log|\\ln|\\lg|lôgarit|logarit', 'sgk-l11-c06--bai19-logarit', NULL, 0.9),
  ('mu-logarit', 40, '\^|lũy thừa|luỹ thừa|căn bậc|\\sqrt', 'sgk-l11-c06--bai18-luy-thua-voi-so-mu-thuc', NULL, 0.8),
  ('global', 10, '^(?=.*(nguyên hàm|tích phân|\\int|tròn xoay|hình phẳng))(?=.*(diện tích|thể tích|tròn xoay|quay (quanh|hình|xung)|hình phẳng|khối (nón|trụ|cầu)|dung tích|giới hạn bởi))', 'sgk-l12-c04--bai13-ung-dung-hinh-hoc-cua-tich-phan', NULL, 0.65),
  ('global', 20, '^(?=.*(nguyên hàm|tích phân|\\int|tròn xoay|hình phẳng))(?=.*(\\int\s*(\\limits)?\s*_|tích phân|\\displaystyle\s*\\int_))', 'sgk-l12-c04--bai12-tich-phan', NULL, 0.65),
  ('global', 30, '^(?=.*(nguyên hàm|tích phân|\\int|tròn xoay|hình phẳng))(?=.*(nguyên hàm|\\int|họ các hàm))', 'sgk-l12-c04--bai11-nguyen-ham', NULL, 0.65),
  ('global', 40, '^(?=.*(nguyên hàm|tích phân|\\int|tròn xoay|hình phẳng))(?=.*(vận tốc|quãng đường|gia tốc|m/s|tốc độ))', 'sgk-l12-c04--bai12-tich-phan', NULL, 0.65),
  ('global', 50, '^(?=.*(oxyz|không gian với hệ))(?=.*(\\overrightarrow|\\vec\y))(?!.*(mặt phẳng|đường thẳng|mặt cầu))', 'sgk-l12-c02--bai03-bieu-thuc-toa-do-cua-cac-phep-toan-vecto', NULL, 0.65),
  ('global', 60, '^(?=.*(oxyz|không gian với hệ))(?=.*(trong mặt phẳng.{0,30}oxy(?!z)))', 'sgk-l10-c07--bai-tap-cuoi-chuong', NULL, 0.5),
  ('global', 70, '^true_false§(?=.*(oxyz|không gian với hệ))(?=.*mặt cầu)(?=.*(phương trình (tổng quát |của )?(mặt phẳng|đường thẳng)|vectơ (chỉ phương|pháp tuyến)|vecto (chỉ phương|pháp tuyến)))', 'sgk-l12-c05--bai-tap-cuoi-chuong', NULL, 0.65),
  ('global', 80, '^(?=.*(oxyz|không gian với hệ))(?=.*(mặt cầu|(hình|khối|quả) cầu|bán kính|vùng phủ sóng|phạm vi))', 'sgk-l12-c05--bai17-phuong-trinh-mat-cau', NULL, 0.65),
  ('global', 90, '^(?=.*(oxyz|không gian với hệ))(?=.*(góc (giữa|tạo bởi|hợp bởi|nhị diện)|số đo (của )?góc|tạo với .{0,40} góc))', 'sgk-l12-c05--bai16-cong-thuc-tinh-goc', NULL, 0.65),
  ('global', 100, '^true_false§(?=.*(oxyz|không gian với hệ))(?=.*(đường thẳng|chỉ phương))(?=.*(phương trình.{0,30}mặt phẳng|pháp tuyến))', 'sgk-l12-c05--bai-tap-cuoi-chuong', NULL, 0.65),
  ('global', 110, '^(?=.*(oxyz|không gian với hệ))(?=.*(đường thẳng|chỉ phương|bay thẳng|chuyển động thẳng|tia (sáng|laser)|\\frac\{x|\\begin\{cases\}\s*x\s*=))', 'sgk-l12-c05--bai15-phuong-trinh-duong-thang', NULL, 0.65),
  ('global', 120, '^(?=.*(oxyz|không gian với hệ))(?=.*(phương trình.{0,30}mặt phẳng|pháp tuyến|mặt phẳng(?!\s*(toạ độ|tọa độ)?\s*\$?\s*\(?\s*oxy)))', 'sgk-l12-c05--bai14-phuong-trinh-mat-phang', NULL, 0.65),
  ('global', 130, '^(?=.*(oxyz|không gian với hệ))(?=.*(lực|toạ độ|tọa độ|oxyz|\(\s*-?\d+\s*;\s*-?\d+\s*;))', 'sgk-l12-c02--bai03-bieu-thuc-toa-do-cua-cac-phep-toan-vecto', NULL, 0.6),
  ('global', 140, 'cấp số cộng.*cấp số nhân|cấp số nhân.*cấp số cộng', 'sgk-l11-c02--bai-tap-cuoi-chuong02', NULL, 0.65),
  ('global', 150, 'cấp số cộng|công sai', 'sgk-l11-c02--bai06-cap-so-cong', NULL, 0.65),
  ('global', 160, '^(?!.*vô hạn)(?=.*(cấp số nhân|công bội))', 'sgk-l11-c02--bai07-cap-so-nhan', NULL, 0.65),
  ('global', 170, '^(?!.*(\\lim|giới hạn))(?=.*dãy số.{0,40}\(?\s*u_)', 'sgk-l11-c02--bai05-day-so', NULL, 0.65),
  ('global', 180, '^(?=.*(ghép nhóm|\[\s*\d+([.,{}]*\d+)?\s*;\s*\d+([.,{}]*\d+)?\s*\).{0,40}\[\s*\d+))(?=.*(phương sai|độ lệch chuẩn))(?=.*(khoảng tứ phân vị|khoảng biến thiên))', 'sgk-l12-c03--bai03-bai-tap-cuoi-chuong', NULL, 0.65),
  ('global', 190, '^(?=.*(ghép nhóm|\[\s*\d+([.,{}]*\d+)?\s*;\s*\d+([.,{}]*\d+)?\s*\).{0,40}\[\s*\d+))(?=.*(phương sai|độ lệch (tiêu )?chuẩn|mức độ phân tán))', 'sgk-l12-c03--bai02-phuong-sai-va-do-lech-chuan', NULL, 0.65),
  ('global', 200, '^(?=.*(ghép nhóm|\[\s*\d+([.,{}]*\d+)?\s*;\s*\d+([.,{}]*\d+)?\s*\).{0,40}\[\s*\d+))(?=.*(khoảng tứ phân vị|khoảng biến thiên|giá trị ngoại lệ|\\delta\s*_?\{?q))', 'sgk-l12-c03--bai01-khoang-bien-thien-va-khoang-tu-phan-vi', NULL, 0.65),
  ('global', 210, '^(?=.*(ghép nhóm|\[\s*\d+([.,{}]*\d+)?\s*;\s*\d+([.,{}]*\d+)?\s*\).{0,40}\[\s*\d+))(?=.*(tứ phân vị|trung vị|mốt|trung bình|m_[oe]\y|\\overline\{?x))', 'sgk-l11-c03--bai09-xu-the-trung-tam-ghep-nhom', NULL, 0.65),
  ('global', 220, '^(?=.*(ghép nhóm|\[\s*\d+([.,{}]*\d+)?\s*;\s*\d+([.,{}]*\d+)?\s*\).{0,40}\[\s*\d+))(?=.*(giá trị đại diện|độ dài (của )?(mỗi )?nhóm|tần số|nhóm))', 'sgk-l11-c03--bai08-mau-so-lieu-ghep-nhom', NULL, 0.6),
  ('global', 230, 'xác suất (toàn phần|có điều kiện)|bayes|p\s*\(\s*\w\s*(\\mid|\|)', 'sgk-l12-c06--bai-tap-cuoi-chuong', NULL, 0.65),
  ('global', 240, '^(?=.*(xác suất|biến cố|gieo|ngẫu nhiên))(?=.*(biến cố độc lập|độc lập với nhau))', 'sgk-l11-c08--bai30-cong-thuc-nhan-xac-suat', NULL, 0.65),
  ('global', 250, '^(?=.*(xác suất|biến cố|gieo|ngẫu nhiên))(?=.*(gieo|xúc xắc|súc sắc|đồng xu|không gian mẫu là))', 'sgk-l10-c09--bai26-bien-co-va-xac-suat-co-dien', NULL, 0.65),
  ('global', 260, '^(?=.*(\\log|\\ln\y|lôgarit|logarit))(?=.*(phương trình|nghiệm))', 'sgk-l11-c06--bai21-phuong-trinh-bat-phuong-trinh-mu-logarit', NULL, 0.65),
  ('global', 270, '^(?=.*(\\log|\\ln\y|lôgarit|logarit))(?=.*(hàm số|tập xác định|đồ thị|\yph\y|richter|cường độ âm))', 'sgk-l11-c06--bai20-ham-so-mu-va-ham-so-logarit', NULL, 0.65),
  ('global', 280, '^(?=.*(\\log|\\ln\y|lôgarit|logarit))(?=.*(\\log|\\ln|\\lg|lôgarit|logarit))', 'sgk-l11-c06--bai19-logarit', NULL, 0.65),
  ('global', 290, '^(?=.*(\\log|\\ln\y|lôgarit|logarit))(?=.*(\^|lũy thừa|luỹ thừa|căn bậc|\\sqrt))', 'sgk-l11-c06--bai18-luy-thua-voi-so-mu-thuc', NULL, 0.65),
  ('global', 300, 'tiệm cận', 'sgk-l12-c01--bai05-duong-tiem-can-cua-do-thi-ham-so', NULL, 0.65),
  ('global', 310, '^(?=.*(hàm số|đồ thị))(?=.*(cực trị|cực đại|cực tiểu))', 'sgk-l12-c01-tinh-don-dieu-cua-ham-so-w2k0', 'd880b731-d9f4-46c1-8e05-3099c77a418a', 0.65),
  ('global', 320, '^(?=.*(hàm số|đồ thị))(?=.*(đồng biến|nghịch biến|đơn điệu))', 'sgk-l12-c01-tinh-don-dieu-cua-ham-so-w2k0', 'bc322da6-2aaa-41fc-82d0-8df821fa639c', 0.65),
  ('global', 330, '^(?=.*(hàm số|đồ thị))(?=.*bảng biến thiên)', 'sgk-l12-c01--bai06-khao-sat-su-bien-thien-va-ve-do-thi-ham-so', NULL, 0.65),
  ('global', 340, '^(?=.*(giá trị (lớn|nhỏ) nhất))(?=.*(hàm số|f\s*\(\s*x))(?!.*\\(sin|cos))', 'sgk-l12-c01-bai04', NULL, 0.65),
  ('global', 350, 'hoán vị|chỉnh hợp|tổ hợp|nhị thức', 'sgk-l10-c08--bai-tap-cuoi-chuong', NULL, 0.65),
  ('global', 360, '^(?=.*bất phương trình)(?=.*hai ẩn)|miền nghiệm', 'sgk-l10-c02--bai-tap-cuoi-chuong', NULL, 0.65),
  ('global', 370, '(phủ định|mệnh đề).{0,60}(\\forall|\\exists)|(là|không phải là) (một )?mệnh đề|mệnh đề (đảo|kéo theo|chứa biến)|phủ định của mệnh đề', 'sgk-l10-c01--bai01-menh-de', NULL, 0.65),
  ('global', 380, 'tập con|\\setminus|hai tập hợp|tập hợp [a-z$]', 'sgk-l10-c01--bai02-tap-hop-va-cac-phep-toan', NULL, 0.65),
  ('global', 390, 'liên tục (tại|trên)|gián đoạn|hàm số.{0,60}liên tục|tính liên tục', 'sgk-l11-c05--bai17-ham-so-lien-tuc', NULL, 0.85),
  ('global', 400, '\\lim.{0,30}n\s*\\(to|rightarrow).*\\lim.{0,30}x\s*\\(to|rightarrow)', 'sgk-l11-c05--bai-tap-cuoi-chuong', NULL, 0.7),
  ('global', 410, '\\lim.{0,30}[xth]\s*\\(to|rightarrow)|giới hạn hữu hạn khi \$?x', 'sgk-l11-c05--bai16-gioi-han-cua-ham-so', NULL, 0.9),
  ('global', 420, '\\lim|giới hạn là|dãy số.{0,40}giới hạn|lùi vô hạn|số thập phân vô hạn|\\dots.{0,6}bằng', 'sgk-l11-c05--bai15-gioi-han-cua-day-so', NULL, 0.8),
  ('global', 430, 'elip|hypebol|hyperbol|đường chuẩn|tiêu cự|đường conic|tiêu điểm', 'sgk-l10-c07--bai22-ba-duong-conic', NULL, 0.85),
  ('global', 440, '(phép|hình) chiếu song song|hình chiếu.{0,80}theo phương|biểu diễn (cho |của )?hình', 'sgk-l11-c04--bai14-phep-chieu-song-song', NULL, 0.9),
  ('global', 450, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ))(?=.*(xác định.{0,20}mặt phẳng|bao nhiêu mặt|số cạnh|số mặt|đi qua (cả )?ba điểm))', 'sgk-l11-c04--bai10-duong-thang-va-mat-phang', NULL, 0.8),
  ('global', 460, '\\(in|notin)\s*\(\s*[a-z]{3,}\s*\)', 'sgk-l11-c04--bai10-duong-thang-va-mat-phang', NULL, 0.75),
  ('global', 470, '^(?=.*(trong không gian))(?=.*vị trí tương đối)', 'sgk-l11-c04--bai11-hai-duong-thang-song-song', NULL, 0.8),
  ('global', 480, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(\\overrightarrow|\\vec\y))', 'sgk-l12-c02--bai01-vecto-trong-khong-gian', NULL, 0.75),
  ('global', 490, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(mặt phẳng.{0,12}oxy(?!z)))', 'sgk-l10-c07--bai-tap-cuoi-chuong', NULL, 0.5),
  ('global', 500, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(\([a-z\'']{3,}\)\s*\$?\s*(\\perp|\\bot|vuông góc với \$?\s*\([a-z\'']{3,}\))\s*\$?\s*\())', 'sgk-l11-c07--bai25-hai-mat-phang-vuong-goc', NULL, 0.7),
  ('global', 510, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(nhị diện|góc giữa hai mặt phẳng|hai mặt phẳng.{0,30}vuông góc|mặt phẳng.{0,40}vuông góc với mặt phẳng))', 'sgk-l11-c07--bai25-hai-mat-phang-vuong-goc', NULL, 0.75),
  ('global', 520, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(góc giữa.{0,60}(mặt phẳng|mp|đáy|\(\s*[a-z\'']{3,})|tạo với.{0,40}(đáy|mặt phẳng).{0,30}góc|góc tạo bởi.{0,50}(đáy|mặt phẳng)))', 'sgk-l11-c07--bai24-phep-chieu-vuong-goc', NULL, 0.75),
  ('global', 530, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(góc giữa|góc tạo bởi))', 'sgk-l11-c07--bai22-hai-duong-thang-vuong-goc', NULL, 0.7),
  ('global', 540, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(khoảng cách|đường vuông góc chung))', 'sgk-l11-c07--bai26-khoang-cach', NULL, 0.8),
  ('global', 550, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(thể tích|dung tích))', 'sgk-l11-c07--bai27-the-tich', NULL, 0.8),
  ('global', 560, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(phép chiếu song song|hình chiếu song song|hình biểu diễn))', 'sgk-l11-c04--bai14-phep-chieu-song-song', NULL, 0.8),
  ('global', 570, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(hình chiếu (vuông góc)?))', 'sgk-l11-c07--bai24-phep-chieu-vuong-goc', NULL, 0.6),
  ('global', 580, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(vuông góc với (mặt phẳng|mp|\(|\$?\s*\(|đáy)|\\(perp|bot)\s*(\\left)?\s*\(|trục của đường tròn|mặt phẳng.{0,30}vuông góc với đường))', 'sgk-l11-c07--bai23-duong-thang-vuong-goc-mat-phang', NULL, 0.75),
  ('global', 590, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(vuông góc|\\perp|\\bot))', 'sgk-l11-c07--bai22-hai-duong-thang-vuong-goc', NULL, 0.6),
  ('global', 600, '^true_false§(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(giao tuyến|giao điểm))(?=.*song song)', 'sgk-l11-c04--bai-tap-cuoi-chuong', NULL, 0.65),
  ('global', 610, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(hai mặt phẳng.{0,40}song song|\)\s*(\\right\)?)?\s*(\\parallel|//|\\?/\s*/)\s*(\\left)?\s*\(|mặt phẳng.{0,30}song song với (mặt phẳng|mp)|(mặt|mâm|tầng|\([a-z]{4,}\)).{0,60}song song với nhau|thales|ta-lét))', 'sgk-l11-c04--bai13-hai-mat-phang-song-song', NULL, 0.7),
  ('global', 620, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*((\\parallel|//|/\s*/)\s*(\\left)?\s*\(|song song với (mặt phẳng|mp|\$?\s*\()|đường thẳng.{0,40}song song.{0,30}mặt phẳng))', 'sgk-l11-c04--bai12-duong-thang-song-song-mat-phang', NULL, 0.75),
  ('global', 630, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(giao tuyến.{0,80}song song|chéo nhau|hai đường thẳng.{0,40}song song|song song với (đường thẳng|cạnh)|song song|\\parallel|//))', 'sgk-l11-c04--bai11-hai-duong-thang-song-song', NULL, 0.7),
  ('global', 640, '^(?=.*(mặt phẳng|hình chóp|tứ diện|lăng trụ|hình hộp|\([a-z]{3,4}\)\s*\\parallel|trong không gian))(?=.*(giao tuyến|giao điểm|thiết diện|đồng phẳng|xác định.{0,20}mặt phẳng|điểm chung|mặt phẳng|tứ diện|hình chóp|chóp))', 'sgk-l11-c04--bai10-duong-thang-va-mat-phang', NULL, 0.65),
  ('global', 650, 'trên cung tròn|cung tròn.{0,80}bán kính|đường giao thông|tòa nhà|tam giác|\\delta\s*abc|\\triangle|\\widehat\s*\{\s*(xoy|[abc]{3})|không thể đo|đo khoảng cách|đo trực tiếp|chiều cao|hướng \$?[ns]\s*\d+|trạm phát sóng|mảnh đất|trắc địa', 'sgk-l10-c03--bai06-he-thuc-luong-trong-tam-giac', NULL, 0.75),
  ('global', 660, '^(?=.*((hàm số|phương trình|tập xác định|chu k[ìỳ]|nghiệm).{0,80}\\(sin|cos|tan|cot)))(?!.*đồ thị)(?=.*(tam giác|\\triangle))(?=.*(diện tích|bán kính|\ycm\y|\y(ab|bc|ac)\s*=))', 'sgk-l10-c03--bai06-he-thuc-luong-trong-tam-giac', NULL, 0.65),
  ('global', 670, '^(?=.*((hàm số|phương trình|tập xác định|chu k[ìỳ]|nghiệm).{0,80}\\(sin|cos|tan|cot)))(?=.*(đạo hàm|f\s*\''\s*\())(?=.*(lớn nhất|nhỏ nhất))', 'sgk-l12-c01-bai04', NULL, 0.7),
  ('global', 680, '^(?=.*((hàm số|phương trình|tập xác định|chu k[ìỳ]|nghiệm).{0,80}\\(sin|cos|tan|cot)))(?=.*(đạo hàm|f\s*\''\s*\(|cực trị))', 'sgk-l12-c01--bai-tap-cuoi-chuong', NULL, 0.6),
  ('global', 690, '^(?=.*((hàm số|phương trình|tập xác định|chu k[ìỳ]|nghiệm).{0,80}\\(sin|cos|tan|cot)))(?=.*(ăng-ten|tam giác abc.{0,40}(cạnh|biết)|định l[íý] (sin|côsin)))', 'sgk-l10-c03--bai06-he-thuc-luong-trong-tam-giac', NULL, 0.5),
  ('global', 700, '^(?=.*((hàm số|phương trình|tập xác định|chu k[ìỳ]|nghiệm).{0,80}\\(sin|cos|tan|cot)))(?=.*(phương trình|nghiệm))', 'sgk-l11-c01--bai04-phuong-trinh-luong-giac-co-ban', NULL, 0.8),
  ('global', 710, '^(?=.*((hàm số|phương trình|tập xác định|chu k[ìỳ]|nghiệm).{0,80}\\(sin|cos|tan|cot)))(?=.*(hàm số|tuần hoàn|chu k[ìỳ]|tập xác định|tập giá trị|y\s*=\s*\\?(sin|cos|tan|cot)|dao động|sóng))', 'sgk-l11-c01--bai03-ham-so-luong-giac-va-do-thi', NULL, 0.7),
  ('global', 720, '^(?=.*((hàm số|phương trình|tập xác định|chu k[ìỳ]|nghiệm).{0,80}\\(sin|cos|tan|cot)))(?=.*(nhân đôi|công thức (cộng|biến đổi|hạ bậc)|tổng thành tích|tích thành tổng))', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.85),
  ('global', 730, '^(?=.*((hàm số|phương trình|tập xác định|chu k[ìỳ]|nghiệm).{0,80}\\(sin|cos|tan|cot)))(?=.*(\\?(sin|cos|tan|cot)\s*(\^\s*\{?\d\}?)?\s*(\\left)?\s*[({]*\s*[2-9]\s*(\\?(alpha|beta|varphi|gamma)|x|a|b|u)\y))', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.75),
  ('global', 740, '^(?=.*((hàm số|phương trình|tập xác định|chu k[ìỳ]|nghiệm).{0,80}\\(sin|cos|tan|cot)))(?=.*(\\?(sin|cos|tan|cot)\s*(\^\s*\{?\d\}?)?\s*(\\left)?\s*\{?\(\s*(\\?(alpha|beta|varphi|gamma)|x|a|b|u)\s*[+-]\s*((\\?(alpha|beta|varphi|gamma)|x|a|b|u)\y|\\d?frac\s*\{\s*\d?\s*\\pi\s*\}\s*\{\s*[346]\s*\}|(30|45|60|120|150)\s*\^)))', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.75),
  ('global', 750, '^(?=.*((hàm số|phương trình|tập xác định|chu k[ìỳ]|nghiệm).{0,80}\\(sin|cos|tan|cot)))(?=.*(\\?(sin|cos|tan|cot)\s*(\\left)?\s*\{?\(\s*(\\d?frac\s*\{\s*\d?\s*\\pi\s*\}\s*\{\s*[346]\s*\}|(30|45|60|120|135|150)\s*\^\s*\{?\\circ\}?)\s*[+-]\s*(\\?(alpha|beta|varphi|gamma)|x|a|b|u)))', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.75),
  ('global', 760, '^(?=.*((hàm số|phương trình|tập xác định|chu k[ìỳ]|nghiệm).{0,80}\\(sin|cos|tan|cot)))(?=.*(\\?(sin|cos|tan|cot)\s*(\\?(alpha|beta|varphi|gamma)|x|a|b|u)\s*(\\cdot|\.|\s)?\s*\\?(sin|cos|tan|cot)\s*\\?(beta|b|y)\y|\\?(sin|cos|tan|cot)\s*\\?(alpha|a|x)\s*[+-]\s*\\?(sin|cos|tan|cot)\s*\\?(beta|b|y)\y|\\d?frac\s*\{\s*\\?(alpha|x|a)\s*\}\s*\{\s*2\s*\}))', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.75),
  ('global', 770, '^(?=.*((hàm số|phương trình|tập xác định|chu k[ìỳ]|nghiệm).{0,80}\\(sin|cos|tan|cot)))(?=.*(\\(sin|cos|tan|cot)|\y(sin|cos|tan|cot)|\\pi|radian|đường tròn lượng giác|góc lượng giác))', 'sgk-l11-c01--bai01-gia-tri-luong-giac-cua-goc-luong-giac', NULL, 0.7),
  ('global', 780, 'nửa đường tròn đơn vị|^(?=.*\\(sin|cos|tan|cot))(?=.*\\circ)', 'sgk-l10-c03--bai05-gia-tri-luong-giac-0-180', NULL, 0.85),
  ('global', 790, '^(?=.*\\(sin|cos|tan|cot))(?=.*\\pi)', 'sgk-l11-c01--bai01-gia-tri-luong-giac-cua-goc-luong-giac', NULL, 0.6),
  ('global', 800, '\\(sin|cos|tan|cot)', 'sgk-l10-c03--bai05-gia-tri-luong-giac-0-180', NULL, 0.5),
  ('xs-tong-hop', 10, 'độc lập|cùng bắn|bắn (vào|trúng)', 'sgk-l11-c08--bai30-cong-thuc-nhan-xac-suat', NULL, 0.85),
  ('xs-tong-hop', 20, 'xung khắc|\\cup|biến cố hợp|đối nhau|\\overline', 'sgk-l11-c08--bai29-cong-thuc-cong-xac-suat', NULL, 0.85),
  ('luong-giac-gt', 10, '^(?!.*đồ thị)(?=.*(tam giác|\\triangle))(?=.*(diện tích|bán kính|\ycm\y|\y(ab|bc|ac)\s*=))', 'sgk-l10-c03--bai06-he-thuc-luong-trong-tam-giac', NULL, 0.75),
  ('luong-giac-gt', 20, '^(?=.*(đạo hàm|f\s*\''\s*\())(?=.*(lớn nhất|nhỏ nhất))', 'sgk-l12-c01-bai04', NULL, 0.8),
  ('luong-giac-gt', 30, 'đạo hàm|f\s*\''\s*\(|cực trị', 'sgk-l12-c01--bai-tap-cuoi-chuong', NULL, 0.7),
  ('luong-giac-gt', 40, 'ăng-ten|tam giác abc.{0,40}(cạnh|biết)|định l[íý] (sin|côsin)', 'sgk-l10-c03--bai06-he-thuc-luong-trong-tam-giac', NULL, 0.6),
  ('luong-giac-gt', 50, 'hàm số|tuần hoàn|chu k[ìỳ]|tập xác định|tập giá trị|y\s*=\s*\\?(sin|cos|tan|cot)|dao động|sóng', 'sgk-l11-c01--bai03-ham-so-luong-giac-va-do-thi', NULL, 0.8),
  ('luong-giac-gt', 60, 'nhân đôi|công thức (cộng|biến đổi|hạ bậc)|tổng thành tích|tích thành tổng', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.95),
  ('luong-giac-gt', 70, '\\?(sin|cos|tan|cot)\s*(\^\s*\{?\d\}?)?\s*(\\left)?\s*[({]*\s*[2-9]\s*(\\?(alpha|beta|varphi|gamma)|x|a|b|u)\y', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.85),
  ('luong-giac-gt', 80, '\\?(sin|cos|tan|cot)\s*(\^\s*\{?\d\}?)?\s*(\\left)?\s*\{?\(\s*(\\?(alpha|beta|varphi|gamma)|x|a|b|u)\s*[+-]\s*((\\?(alpha|beta|varphi|gamma)|x|a|b|u)\y|\\d?frac\s*\{\s*\d?\s*\\pi\s*\}\s*\{\s*[346]\s*\}|(30|45|60|120|150)\s*\^)', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.85),
  ('luong-giac-gt', 90, '\\?(sin|cos|tan|cot)\s*(\\left)?\s*\{?\(\s*(\\d?frac\s*\{\s*\d?\s*\\pi\s*\}\s*\{\s*[346]\s*\}|(30|45|60|120|135|150)\s*\^\s*\{?\\circ\}?)\s*[+-]\s*(\\?(alpha|beta|varphi|gamma)|x|a|b|u)', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.85),
  ('luong-giac-gt', 100, '\\?(sin|cos|tan|cot)\s*(\\?(alpha|beta|varphi|gamma)|x|a|b|u)\s*(\\cdot|\.|\s)?\s*\\?(sin|cos|tan|cot)\s*\\?(beta|b|y)\y|\\?(sin|cos|tan|cot)\s*\\?(alpha|a|x)\s*[+-]\s*\\?(sin|cos|tan|cot)\s*\\?(beta|b|y)\y|\\d?frac\s*\{\s*\\?(alpha|x|a)\s*\}\s*\{\s*2\s*\}', 'sgk-l11-c01--bai02-cong-thuc-luong-giac', NULL, 0.85),
  ('luong-giac-gt', 110, '\\(sin|cos|tan|cot)|\y(sin|cos|tan|cot)|\\pi|radian|đường tròn lượng giác|góc lượng giác', 'sgk-l11-c01--bai01-gia-tri-luong-giac-cua-goc-luong-giac', NULL, 0.8),
  ('menh-de-tap-hop', 10, 'tập hợp|tập con|\\cap|\\cup|\\setminus|phần tử', 'sgk-l10-c01--bai02-tap-hop-va-cac-phep-toan', NULL, 0.85),
  ('menh-de-tap-hop', 20, 'mệnh đề|\\forall|\\exists|phủ định', 'sgk-l10-c01--bai01-menh-de', NULL, 0.85),
  ('vuong-goc', 10, '\\overrightarrow|\\vec\y', 'sgk-l12-c02--bai01-vecto-trong-khong-gian', NULL, 0.85),
  ('vuong-goc', 20, '\([a-z\'']{3,}\)\s*\$?\s*(\\perp|\\bot|vuông góc với \$?\s*\([a-z\'']{3,}\))\s*\$?\s*\(', 'sgk-l11-c07--bai25-hai-mat-phang-vuong-goc', NULL, 0.8),
  ('vuong-goc', 30, 'nhị diện|góc giữa hai mặt phẳng|hai mặt phẳng.{0,30}vuông góc|mặt phẳng.{0,40}vuông góc với mặt phẳng', 'sgk-l11-c07--bai25-hai-mat-phang-vuong-goc', NULL, 0.85),
  ('vuong-goc', 40, 'góc giữa.{0,60}(mặt phẳng|mp|đáy|\(\s*[a-z\'']{3,})|tạo với.{0,40}(đáy|mặt phẳng).{0,30}góc|góc tạo bởi.{0,50}(đáy|mặt phẳng)', 'sgk-l11-c07--bai24-phep-chieu-vuong-goc', NULL, 0.85),
  ('vuong-goc', 50, 'góc giữa|góc tạo bởi', 'sgk-l11-c07--bai22-hai-duong-thang-vuong-goc', NULL, 0.8),
  ('vuong-goc', 60, 'khoảng cách|đường vuông góc chung', 'sgk-l11-c07--bai26-khoang-cach', NULL, 0.9),
  ('vuong-goc', 70, 'thể tích|dung tích', 'sgk-l11-c07--bai27-the-tich', NULL, 0.9),
  ('vuong-goc', 80, 'hình chiếu (vuông góc)?', 'sgk-l11-c07--bai24-phep-chieu-vuong-goc', NULL, 0.7),
  ('vuong-goc', 90, 'vuông góc với (mặt phẳng|mp|\(|\$?\s*\(|đáy)|\\(perp|bot)\s*(\\left)?\s*\(|trục của đường tròn|mặt phẳng.{0,30}vuông góc với đường', 'sgk-l11-c07--bai23-duong-thang-vuong-goc-mat-phang', NULL, 0.85),
  ('vuong-goc', 100, 'vuông góc|\\perp|\\bot', 'sgk-l11-c07--bai22-hai-duong-thang-vuong-goc', NULL, 0.7),
  ('hinh-11', 10, '(lớn|nhỏ|ngắn|ít|bé) nhất(?! trong các)', 'sgk-l12-c01--bai07-ung-dung-dao-ham-giai-bai-toan-thuc-te', NULL, 0.6),
  ('hinh-11', 20, '\\overrightarrow|\\vec\y', 'sgk-l12-c02--bai01-vecto-trong-khong-gian', NULL, 0.85),
  ('hinh-11', 30, 'mặt phẳng.{0,12}oxy(?!z)', 'sgk-l10-c07--bai-tap-cuoi-chuong', NULL, 0.6),
  ('hinh-11', 40, '\([a-z\'']{3,}\)\s*\$?\s*(\\perp|\\bot|vuông góc với \$?\s*\([a-z\'']{3,}\))\s*\$?\s*\(', 'sgk-l11-c07--bai25-hai-mat-phang-vuong-goc', NULL, 0.8),
  ('hinh-11', 50, 'nhị diện|góc giữa hai mặt phẳng|hai mặt phẳng.{0,30}vuông góc|mặt phẳng.{0,40}vuông góc với mặt phẳng', 'sgk-l11-c07--bai25-hai-mat-phang-vuong-goc', NULL, 0.85),
  ('hinh-11', 60, 'góc giữa.{0,60}(mặt phẳng|mp|đáy|\(\s*[a-z\'']{3,})|tạo với.{0,40}(đáy|mặt phẳng).{0,30}góc|góc tạo bởi.{0,50}(đáy|mặt phẳng)', 'sgk-l11-c07--bai24-phep-chieu-vuong-goc', NULL, 0.85),
  ('hinh-11', 70, 'góc giữa|góc tạo bởi', 'sgk-l11-c07--bai22-hai-duong-thang-vuong-goc', NULL, 0.8),
  ('hinh-11', 80, 'khoảng cách|đường vuông góc chung', 'sgk-l11-c07--bai26-khoang-cach', NULL, 0.9),
  ('hinh-11', 90, 'thể tích|dung tích', 'sgk-l11-c07--bai27-the-tich', NULL, 0.9),
  ('hinh-11', 100, 'phép chiếu song song|hình chiếu song song|hình biểu diễn', 'sgk-l11-c04--bai14-phep-chieu-song-song', NULL, 0.9),
  ('hinh-11', 110, 'hình chiếu (vuông góc)?', 'sgk-l11-c07--bai24-phep-chieu-vuong-goc', NULL, 0.7),
  ('hinh-11', 120, 'vuông góc với (mặt phẳng|mp|\(|\$?\s*\(|đáy)|\\(perp|bot)\s*(\\left)?\s*\(|trục của đường tròn|mặt phẳng.{0,30}vuông góc với đường', 'sgk-l11-c07--bai23-duong-thang-vuong-goc-mat-phang', NULL, 0.85),
  ('hinh-11', 130, 'vuông góc|\\perp|\\bot', 'sgk-l11-c07--bai22-hai-duong-thang-vuong-goc', NULL, 0.7),
  ('hinh-11', 140, '^true_false§(?=.*(giao tuyến|giao điểm))(?=.*song song)', 'sgk-l11-c04--bai-tap-cuoi-chuong', NULL, 0.75),
  ('hinh-11', 150, 'hai mặt phẳng.{0,40}song song|\)\s*(\\right\)?)?\s*(\\parallel|//|\\?/\s*/)\s*(\\left)?\s*\(|mặt phẳng.{0,30}song song với (mặt phẳng|mp)|(mặt|mâm|tầng|\([a-z]{4,}\)).{0,60}song song với nhau|thales|ta-lét', 'sgk-l11-c04--bai13-hai-mat-phang-song-song', NULL, 0.8),
  ('hinh-11', 160, '(\\parallel|//|/\s*/)\s*(\\left)?\s*\(|song song với (mặt phẳng|mp|\$?\s*\()|đường thẳng.{0,40}song song.{0,30}mặt phẳng', 'sgk-l11-c04--bai12-duong-thang-song-song-mat-phang', NULL, 0.85),
  ('hinh-11', 170, 'giao tuyến.{0,80}song song|chéo nhau|hai đường thẳng.{0,40}song song|song song với (đường thẳng|cạnh)|song song|\\parallel|//', 'sgk-l11-c04--bai11-hai-duong-thang-song-song', NULL, 0.8),
  ('hinh-11', 180, 'giao tuyến|giao điểm|thiết diện|đồng phẳng|xác định.{0,20}mặt phẳng|điểm chung|mặt phẳng|tứ diện|hình chóp|chóp', 'sgk-l11-c04--bai10-duong-thang-va-mat-phang', NULL, 0.75),
  ('song-song', 10, 'thể tích|dung tích|bơm nước|lít/phút', 'sgk-l11-c07--bai27-the-tich', NULL, 0.75),
  ('song-song', 20, 'phép chiếu song song|hình chiếu song song|hình biểu diễn', 'sgk-l11-c04--bai14-phep-chieu-song-song', NULL, 0.9),
  ('song-song', 30, '^true_false§(?=.*(giao tuyến|giao điểm))(?=.*song song)', 'sgk-l11-c04--bai-tap-cuoi-chuong', NULL, 0.75),
  ('song-song', 40, 'hai mặt phẳng.{0,40}song song|\)\s*(\\right\)?)?\s*(\\parallel|//|\\?/\s*/)\s*(\\left)?\s*\(|mặt phẳng.{0,30}song song với (mặt phẳng|mp)|(mặt|mâm|tầng|\([a-z]{4,}\)).{0,60}song song với nhau|thales|ta-lét', 'sgk-l11-c04--bai13-hai-mat-phang-song-song', NULL, 0.8),
  ('song-song', 50, '(\\parallel|//|/\s*/)\s*(\\left)?\s*\(|song song với (mặt phẳng|mp|\$?\s*\()|đường thẳng.{0,40}song song.{0,30}mặt phẳng', 'sgk-l11-c04--bai12-duong-thang-song-song-mat-phang', NULL, 0.85),
  ('song-song', 60, 'giao tuyến.{0,80}song song|chéo nhau|hai đường thẳng.{0,40}song song|song song với (đường thẳng|cạnh)|song song|\\parallel|//', 'sgk-l11-c04--bai11-hai-duong-thang-song-song', NULL, 0.8),
  ('song-song', 70, 'giao tuyến|giao điểm|thiết diện|đồng phẳng|xác định.{0,20}mặt phẳng|điểm chung|mặt phẳng|tứ diện|hình chóp|chóp', 'sgk-l11-c04--bai10-duong-thang-va-mat-phang', NULL, 0.75),
  ('khao-sat', 10, '^(?!.*(bảng biến thiên|đồng biến|nghịch biến|cực trị|cực đại|cực tiểu|đường cong|hình (vẽ|bên|dưới)|tâm đối xứng|khảo sát))(?=.*tiệm cận)', 'sgk-l12-c01--bai05-duong-tiem-can-cua-do-thi-ham-so', NULL, 0.85);

ALTER TABLE public.sgk_taxonomy_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sgk_content_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sgk_taxonomy_map, public.sgk_content_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sgk_taxonomy_map, public.sgk_content_rules TO authenticated;
CREATE POLICY "Staff manage sgk_taxonomy_map" ON public.sgk_taxonomy_map
  FOR ALL TO authenticated
  USING (public.is_question_bank_staff()) WITH CHECK (public.is_question_bank_staff());
CREATE POLICY "Staff manage sgk_content_rules" ON public.sgk_content_rules
  FOR ALL TO authenticated
  USING (public.is_question_bank_staff()) WITH CHECK (public.is_question_bank_staff());

-- ── 4. Xếp câu vào bài ───────────────────────────────────────────────────
-- "<loại câu>§ <nội dung> ¦ <các phương án>", chữ thường, NFC. Chú thích
-- [HÌNH: ...] bị bỏ: lời tả hình không được quyết định chủ đề
-- (docs/CLASSIFICATION_RULES.md).
CREATE FUNCTION public.sgk_question_document(p_type text, p_content text, p_answers text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(p_type, '') || '§ ' || btrim(regexp_replace(
    regexp_replace(
      lower(normalize(COALESCE(p_content, '') || ' ¦ ' || COALESCE(p_answers, ''), NFC)),
      '\[hình[^\]]*\]', ' ', 'g'),
    '\s+', ' ', 'g'));
$$;

-- NULL = cả ngân hàng. theory_id NULL = không đủ căn cứ, để trống.
CREATE FUNCTION public.sgk_classify_questions(p_question_ids text[] DEFAULT NULL)
RETURNS TABLE (question_id text, theory_id text, confidence numeric)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH doc AS (
    SELECT q.id, public.sgk_question_document(q.question_type::text, q.content, a.txt) AS t
    FROM public.questions q
    LEFT JOIN LATERAL (
      SELECT string_agg(x.content, ' ¦ ' ORDER BY x.order_index, x.id) AS txt
      FROM public.answers x WHERE x.question_id = q.id
    ) a ON true
    WHERE p_question_ids IS NULL OR q.id = ANY (p_question_ids)
  ), node AS (
    SELECT d.id, d.t, m.section_id, m.theory_id, m.confidence,
           CASE WHEN m.node_id IS NULL THEN 'global' ELSE m.ruleset END AS ruleset
    FROM doc d
    LEFT JOIN public.question_taxonomy qt ON qt.question_id = d.id
    LEFT JOIN LATERAL (
      SELECT tm.*
      FROM (VALUES (1, qt.subsection_id), (2, qt.section_id), (3, qt.category_id)) AS v(depth, node_id)
      JOIN public.sgk_taxonomy_map tm ON tm.node_id = v.node_id
      ORDER BY v.depth
      LIMIT 1
    ) m ON true
  ), target AS (
    SELECT n.id,
           COALESCE(r.section_id, n.section_id) AS section_id,
           CASE WHEN r.section_id IS NOT NULL THEN r.theory_id ELSE n.theory_id END AS theory_id,
           COALESCE(r.confidence, n.confidence) AS confidence
    FROM node n
    LEFT JOIN LATERAL (
      SELECT cr.section_id, cr.theory_id, cr.confidence
      FROM public.sgk_content_rules cr
      WHERE cr.ruleset = n.ruleset AND n.t ~ cr.pattern
      ORDER BY cr.priority
      LIMIT 1
    ) r ON true
  )
  SELECT t.id, COALESCE(t.theory_id, first_theory.id), t.confidence
  FROM target t
  LEFT JOIN LATERAL (
    SELECT th.id FROM public.theories th
    WHERE th.section_id = t.section_id
    -- Bài có nội dung thắng khung trống, để câu đi theo bài giáo viên tự tạo thêm.
    ORDER BY (th.id LIKE 'outline-%' AND th.content_md IS NULL), th.order_index NULLS LAST, th.created_at, th.id
    LIMIT 1
  ) first_theory ON true;
$$;

-- Trả về số câu có liên kết vừa thêm, đổi hoặc gỡ.
CREATE FUNCTION public.sgk_apply_question_links(p_question_ids text[] DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
SET client_min_messages = warning
AS $$
DECLARE
  v_removed integer;
  v_added integer;
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS sgk_link_target (
    question_id text PRIMARY KEY, theory_id text, confidence numeric
  ) ON COMMIT DROP;
  TRUNCATE pg_temp.sgk_link_target;
  INSERT INTO pg_temp.sgk_link_target
  SELECT c.question_id, c.theory_id, c.confidence FROM public.sgk_classify_questions(p_question_ids) c;

  -- Chỉ đụng liên kết do chính quy tắc sinh ra.
  DELETE FROM public.question_knowledge_links l
  USING pg_temp.sgk_link_target t
  WHERE l.question_id = t.question_id
    AND l.link_type = 'primary' AND l.source = 'taxonomy_rule'
    AND (l.theory_id, l.confidence) IS DISTINCT FROM (t.theory_id, t.confidence::numeric(4,2));
  GET DIAGNOSTICS v_removed = ROW_COUNT;

  INSERT INTO public.question_knowledge_links (question_id, theory_id, link_type, weight, source, confidence)
  SELECT t.question_id, t.theory_id, 'primary', 1, 'taxonomy_rule', t.confidence
  FROM pg_temp.sgk_link_target t
  WHERE t.theory_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.question_knowledge_links l
      WHERE l.question_id = t.question_id AND l.link_type = 'primary'
    )
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_added = ROW_COUNT;

  RETURN GREATEST(v_removed, v_added);
END;
$$;

-- Nút "Gắn lại" ở /admin/knowledge-links. Chạy từng lô vì vai trò `authenticated`
-- có statement_timeout = 8 giây; màn hình gọi lặp với `last_id` tới khi `done`.
CREATE FUNCTION public.sync_sgk_question_links(p_after_id text DEFAULT NULL, p_limit integer DEFAULT 500)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 500), 1), 1000);
  v_ids text[];
  v_changed integer := 0;
BEGIN
  IF NOT public.is_question_bank_staff() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_after_id IS NULL THEN
    PERFORM public.sgk_ensure_outlines();
  END IF;
  SELECT array_agg(b.id ORDER BY b.id) INTO v_ids
  FROM (
    SELECT q.id FROM public.questions q
    WHERE p_after_id IS NULL OR q.id > p_after_id
    ORDER BY q.id
    LIMIT v_limit
  ) b;
  IF v_ids IS NOT NULL THEN
    v_changed := public.sgk_apply_question_links(v_ids);
  END IF;
  RETURN jsonb_build_object(
    'processed', COALESCE(cardinality(v_ids), 0),
    'changed', v_changed,
    'last_id', v_ids[cardinality(v_ids)],
    'done', COALESCE(cardinality(v_ids), 0) < v_limit
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sgk_question_document(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sgk_classify_questions(text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sgk_apply_question_links(text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_sgk_question_links(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_sgk_question_links(text, integer) TO authenticated;

-- ── 5. Trigger ───────────────────────────────────────────────────────────
-- Lỗi xếp bài KHÔNG được chặn việc nhập câu (kho `question-bank` ghi cùng
-- database), nên hàm trigger chỉ cảnh báo. Nút "Gắn lại" dọn phần còn sót.
CREATE FUNCTION public.sgk_links_after_rows()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ids text[];
BEGIN
  BEGIN
    IF TG_TABLE_NAME = 'questions' THEN
      SELECT array_agg(DISTINCT c.id) INTO v_ids FROM changed c;
    ELSE
      SELECT array_agg(DISTINCT c.question_id) INTO v_ids FROM changed c;
    END IF;
    IF v_ids IS NOT NULL THEN
      PERFORM public.sgk_apply_question_links(v_ids);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'sgk_links_after_rows(%): %', TG_TABLE_NAME, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

CREATE FUNCTION public.sgk_links_after_question_edit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  BEGIN
    PERFORM public.sgk_apply_question_links(ARRAY[NEW.id]);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'sgk_links_after_question_edit(%): %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.sgk_links_after_rows() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sgk_links_after_question_edit() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_sgk_links_taxonomy_ins AFTER INSERT ON public.question_taxonomy
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.sgk_links_after_rows();
CREATE TRIGGER trg_sgk_links_taxonomy_upd AFTER UPDATE ON public.question_taxonomy
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.sgk_links_after_rows();
CREATE TRIGGER trg_sgk_links_taxonomy_del AFTER DELETE ON public.question_taxonomy
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.sgk_links_after_rows();
CREATE TRIGGER trg_sgk_links_question_ins AFTER INSERT ON public.questions
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.sgk_links_after_rows();
CREATE TRIGGER trg_sgk_links_answers_ins AFTER INSERT ON public.answers
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.sgk_links_after_rows();
CREATE TRIGGER trg_sgk_links_question_upd AFTER UPDATE OF content, question_type ON public.questions
  FOR EACH ROW
  WHEN (OLD.content IS DISTINCT FROM NEW.content OR OLD.question_type IS DISTINCT FROM NEW.question_type)
  EXECUTE FUNCTION public.sgk_links_after_question_edit();

-- `map_question_knowledge_link` hạ `primary` cũ xuống `supporting` khi giáo viên chọn bài
-- khác. Đúng với liên kết gắn tay, nhưng liên kết máy gắn mà bị thay thì nghĩa là máy
-- sai: giữ lại là chia một phần bằng chứng năng lực cho bài sai.
CREATE FUNCTION public.sgk_drop_demoted_link()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.question_knowledge_links WHERE id = NEW.id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.sgk_drop_demoted_link() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_sgk_links_drop_demoted AFTER UPDATE OF link_type ON public.question_knowledge_links
  FOR EACH ROW
  WHEN (OLD.link_type = 'primary' AND NEW.link_type <> 'primary' AND NEW.source = 'taxonomy_rule')
  EXECUTE FUNCTION public.sgk_drop_demoted_link();

DO $$ BEGIN PERFORM public.sgk_apply_question_links(NULL); END $$;

-- ── 6. Quyền ─────────────────────────────────────────────────────────────
-- Cây cũ: học sinh chỉ đọc được nhánh sgk-*. Quyền đọc, ghi của quản trị đi qua
-- policy "Admins can manage ..." có sẵn.
DROP POLICY IF EXISTS "Anyone authenticated can read topics" ON public.topics;
DROP POLICY IF EXISTS "Anyone authenticated can read categories" ON public.categories;
DROP POLICY IF EXISTS "Anyone authenticated can read sections" ON public.sections;
DROP POLICY IF EXISTS "Anyone authenticated can read subsections" ON public.subsections;
DROP POLICY IF EXISTS "Anyone authenticated can read question_taxonomy" ON public.question_taxonomy;
DROP POLICY IF EXISTS "Authenticated users can read question taxonomy" ON public.question_taxonomy;

CREATE POLICY "Read sgk topics" ON public.topics
  FOR SELECT TO authenticated USING (id LIKE 'sgk-%' OR public.is_question_bank_staff());
CREATE POLICY "Read sgk categories" ON public.categories
  FOR SELECT TO authenticated USING (id LIKE 'sgk-%' OR public.is_question_bank_staff());
CREATE POLICY "Read sgk sections" ON public.sections
  FOR SELECT TO authenticated USING (id LIKE 'sgk-%' OR public.is_question_bank_staff());
CREATE POLICY "Staff read subsections" ON public.subsections
  FOR SELECT TO authenticated USING (public.is_question_bank_staff());
CREATE POLICY "Staff read question_taxonomy" ON public.question_taxonomy
  FOR SELECT TO authenticated USING (public.is_question_bank_staff());

-- Bài học: ai đăng nhập cũng đọc được bài đã xuất bản; chỉ quản trị ghi.
CREATE FUNCTION public.can_read_theory(p_theory_id text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.is_question_bank_staff()
      OR EXISTS (SELECT 1 FROM public.theories t WHERE t.id = p_theory_id AND t.is_published);
$$;
REVOKE ALL ON FUNCTION public.can_read_theory(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_theory(text) TO authenticated;

DROP POLICY IF EXISTS "Allow all theories" ON public.theories;
DROP POLICY IF EXISTS "Allow all knowledge_blocks" ON public.knowledge_blocks;
DROP POLICY IF EXISTS "Allow all theory_edges" ON public.theory_edges;
DROP POLICY IF EXISTS "Allow all knowledge_block_edges" ON public.knowledge_block_edges;
DROP POLICY IF EXISTS "Allow all question_knowledge_links" ON public.question_knowledge_links;
DROP POLICY IF EXISTS "Allow all question_theories" ON public.question_theories;

-- Khung bài chưa có nội dung thì cho đọc tên, để phần năng lực gọi đúng tên bài.
-- Có content_md mà chưa xuất bản là bản nháp: ẩn.
CREATE POLICY "Read published theories" ON public.theories
  FOR SELECT TO authenticated
  USING (is_published OR (id LIKE 'outline-%' AND content_md IS NULL) OR public.is_question_bank_staff());
CREATE POLICY "Read blocks of readable theories" ON public.knowledge_blocks
  FOR SELECT TO authenticated USING (public.can_read_theory(theory_id));
CREATE POLICY "Read theory_edges" ON public.theory_edges
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Read knowledge_block_edges" ON public.knowledge_block_edges
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Read question_knowledge_links" ON public.question_knowledge_links
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Read question_theories" ON public.question_theories
  FOR SELECT TO authenticated USING (true);

DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['theories', 'knowledge_blocks', 'theory_edges',
    'knowledge_block_edges', 'question_knowledge_links', 'question_theories'] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon', v_table);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_question_bank_staff())',
      'Staff insert ' || v_table, v_table);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.is_question_bank_staff()) WITH CHECK (public.is_question_bank_staff())',
      'Staff update ' || v_table, v_table);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.is_question_bank_staff())',
      'Staff delete ' || v_table, v_table);
  END LOOP;
END $$;

-- Trang chủ đếm số bài khi chưa đăng nhập: chỉ mở đúng hai cột phép đếm cần.
GRANT SELECT (id, is_published) ON public.theories TO anon;
CREATE POLICY "Anon count published theories" ON public.theories
  FOR SELECT TO anon USING (is_published);

-- Hai view đếm chạy bằng quyền chủ sở hữu nên lách RLS ở trên.
ALTER VIEW public.v_theory_question_coverage SET (security_invoker = true);
ALTER VIEW public.v_block_question_coverage SET (security_invoker = true);
REVOKE ALL ON public.v_theory_question_coverage, public.v_block_question_coverage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_theory_question_coverage, public.v_block_question_coverage TO authenticated;

-- ── 7. RPC ───────────────────────────────────────────────────────────────
-- Cả cây SGK trong một lần gọi, gồm cả bài chưa có nội dung (is_published = false).
-- KHÔNG trả content_md: bản nháp không được lộ qua đây. Số câu chỉ trả cho quản trị.
CREATE FUNCTION public.get_sgk_tree()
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
REVOKE ALL ON FUNCTION public.get_sgk_tree() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sgk_tree() TO authenticated;

-- Lớp / chương / bài SGK của một câu, theo liên kết `primary`.
CREATE FUNCTION public.sgk_place_of_question(p_question_id text)
RETURNS TABLE (topic_id text, topic_name text, category_id text, category_name text, section_id text, section_name text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT tp.id, tp.name, c.id, c.name, s.id, s.name
  FROM public.question_knowledge_links l
  JOIN public.theories t ON t.id = l.theory_id
  JOIN public.sections s ON s.id = t.section_id
  JOIN public.categories c ON c.id = s.category_id
  JOIN public.topics tp ON tp.id = c.topic_id AND tp.id LIKE 'sgk-%'
  WHERE l.question_id = p_question_id AND l.link_type = 'primary';
$$;
REVOKE ALL ON FUNCTION public.sgk_place_of_question(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_exam_answer_metadata(p_attempt_id text DEFAULT NULL::text)
RETURNS TABLE(attempt_id text, question_id text, is_correct boolean, difficulty integer, cognitive_level text, topic_id text, topic_name text, category_id text, category_name text, section_id text, section_name text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    sa.attempt_id,
    sa.question_id,
    sa.is_correct,
    q.difficulty,
    q.cognitive_level,
    place.topic_id,
    place.topic_name,
    place.category_id,
    place.category_name,
    place.section_id,
    place.section_name
  FROM public.student_answers sa
  JOIN public.exam_attempts ea ON ea.id = sa.attempt_id
  JOIN public.exams e ON e.id = ea.exam_id
  JOIN public.questions q ON q.id = sa.question_id
  LEFT JOIN LATERAL public.sgk_place_of_question(sa.question_id) place ON true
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
$function$;

CREATE OR REPLACE FUNCTION public.get_my_safe_bookmarks()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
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
      'topic', jsonb_build_object('id', place.topic_id, 'name', place.topic_name),
      'category', jsonb_build_object('id', place.category_id, 'name', place.category_name)
    )), '[]'::jsonb)
    INTO v_taxonomy
    FROM public.sgk_place_of_question(bookmark_row.question_id) place;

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
$function$;

-- ── Hậu kiểm ─────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_empty integer;
  v_total integer;
  v_linked integer;
BEGIN
  SELECT count(*) INTO v_empty
  FROM public.sections s
  WHERE s.id LIKE 'sgk-%' AND NOT EXISTS (SELECT 1 FROM public.theories t WHERE t.section_id = s.id);
  IF v_empty > 0 THEN
    RAISE EXCEPTION 'HAU_KIEM: % mục SGK không có bài', v_empty;
  END IF;

  SELECT count(*) INTO v_total FROM public.questions;
  SELECT count(DISTINCT question_id) INTO v_linked FROM public.question_knowledge_links WHERE link_type = 'primary';
  IF v_linked < v_total * 0.98 THEN
    RAISE EXCEPTION 'HAU_KIEM: chỉ %/% câu có bài SGK', v_linked, v_total;
  END IF;
  RAISE NOTICE 'Đã gắn %/% câu vào cây SGK', v_linked, v_total;
END $$;

COMMIT;
