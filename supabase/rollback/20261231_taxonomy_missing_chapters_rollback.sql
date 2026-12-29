-- Hoàn tác `supabase/migrations/20261231_taxonomy_missing_chapters.sql`.
-- Dừng nếu còn câu nằm trong mục sắp xoá: phải xếp các câu đó sang chỗ khác trước.

BEGIN;

DO $$
DECLARE
  v_cau integer;
BEGIN
  SELECT count(*) INTO v_cau FROM public.question_taxonomy
   WHERE category_id IN ('cat-he-thuc-luong', 'cat-gioi-han', 'cat-he-ba-an', 'cat-do-thi')
      OR section_id IN ('sec-he-thuc-luong-dung-sai', 'sec-he-thuc-luong-goc', 'sec-he-thuc-luong-tam-giac', 'sec-gioi-han-tong-hop', 'sec-gioi-han-day-so', 'sec-gioi-han-ham-so', 'sec-gioi-han-lien-tuc', 'sec-he-ba-an', 'sec-do-thi-euler', 'sec-do-thi-hamilton', 'sec-toa-do-phang-conic')
      OR subsection_id IN ('sub-he-thuc-luong-cosin-sin', 'sub-he-thuc-luong-dien-tich', 'sub-he-thuc-luong-thuc-te', 'sub-song-song-mat-phang', 'sub-song-song-hai-duong', 'sub-song-song-duong-mat', 'sub-song-song-hai-mat', 'sub-song-song-phep-chieu', 'sub-song-song-dung-sai', 'sub-vuong-goc-chung-minh', 'sub-vuong-goc-ngan-nhat', 'sub-vuong-goc-dung-sai');
  IF v_cau > 0 THEN RAISE EXCEPTION 'HOAN_TAC: còn % câu nằm trong các mục này', v_cau; END IF;
END;
$$;

DELETE FROM public.sgk_taxonomy_map WHERE node_id IN ('sec-he-thuc-luong-dung-sai', 'sec-he-thuc-luong-goc', 'sec-he-thuc-luong-tam-giac', 'sec-gioi-han-tong-hop', 'sec-gioi-han-day-so', 'sec-gioi-han-ham-so', 'sec-gioi-han-lien-tuc', 'sec-toa-do-phang-conic', 'sub-he-thuc-luong-cosin-sin', 'sub-he-thuc-luong-dien-tich', 'sub-he-thuc-luong-thuc-te', 'sub-song-song-mat-phang', 'sub-song-song-hai-duong', 'sub-song-song-duong-mat', 'sub-song-song-hai-mat', 'sub-song-song-phep-chieu', 'sub-song-song-dung-sai');
DELETE FROM public.subsections WHERE id IN ('sub-he-thuc-luong-cosin-sin', 'sub-he-thuc-luong-dien-tich', 'sub-he-thuc-luong-thuc-te', 'sub-song-song-mat-phang', 'sub-song-song-hai-duong', 'sub-song-song-duong-mat', 'sub-song-song-hai-mat', 'sub-song-song-phep-chieu', 'sub-song-song-dung-sai', 'sub-vuong-goc-chung-minh', 'sub-vuong-goc-ngan-nhat', 'sub-vuong-goc-dung-sai');
DELETE FROM public.sections WHERE id IN ('sec-he-thuc-luong-dung-sai', 'sec-he-thuc-luong-goc', 'sec-he-thuc-luong-tam-giac', 'sec-gioi-han-tong-hop', 'sec-gioi-han-day-so', 'sec-gioi-han-ham-so', 'sec-gioi-han-lien-tuc', 'sec-he-ba-an', 'sec-do-thi-euler', 'sec-do-thi-hamilton', 'sec-toa-do-phang-conic');
DELETE FROM public.categories WHERE id IN ('cat-he-thuc-luong', 'cat-gioi-han', 'cat-he-ba-an', 'cat-do-thi');

COMMIT;
