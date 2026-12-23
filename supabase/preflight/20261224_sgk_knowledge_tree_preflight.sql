-- 20261224_sgk_knowledge_tree_preflight.sql
--
-- Chạy TRƯỚC supabase/migrations/20261224_sgk_knowledge_tree.sql. Chỉ đọc.
-- Bảng kết luận là câu lệnh CUỐI file. `chan_*` phải = 0, khác 0 là dừng.

-- Ảnh chụp policy sẽ bị thay (lưu lại trước khi chạy)
SELECT tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('topics', 'categories', 'sections', 'subsections', 'question_taxonomy', 'theories',
                    'knowledge_blocks', 'theory_edges', 'knowledge_block_edges', 'question_knowledge_links', 'question_theories')
ORDER BY 1, 2;

-- KẾT LUẬN: phải là câu lệnh cuối cùng
SELECT 'chan_ham_khac_repo' AS check_name, COUNT(*)::bigint AS gia_tri, 'phải = 0' AS ky_vong
FROM (VALUES
  ('public.get_my_exam_answer_metadata(text)', '1e0e99a823de12fc4af7bdddd925b753'),
  ('public.get_my_safe_bookmarks()',           '5cf3ac97f2f6fcb3518f0793248de793')
) AS t(sig, want)
LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want
UNION ALL
SELECT 'chan_thieu_goc_sgk', (3 - COUNT(*))::bigint, 'phải = 0'
FROM public.topics WHERE id IN ('sgk-lop10', 'sgk-lop11', 'sgk-lop12')
UNION ALL
SELECT 'chan_da_chay_roi', COUNT(*)::bigint, 'phải = 0'
FROM pg_class WHERE oid IN (to_regclass('public.sgk_taxonomy_map'), to_regclass('public.sgk_content_rules'))
UNION ALL
SELECT 'chan_khong_nhan_chu_tieng_viet', ('không' ~ '\yông\y')::int::bigint, 'phải = 0'
UNION ALL
-- Bài đã nằm sẵn ở mục mà migration sẽ xoá hoặc đổi chương; phải đúng một bài mỗi mục.
SELECT 'chan_muc_cuc_tri_khac_du_kien', (COUNT(*) <> 1)::int::bigint, 'phải = 0'
FROM public.theories WHERE section_id = 'sgk-l12-c01-bai03'
UNION ALL
SELECT 'chan_da_co_lien_ket_tu_dong', COUNT(*)::bigint, 'phải = 0'
FROM public.question_knowledge_links WHERE source = 'taxonomy_rule'
UNION ALL
SELECT 'thong_tin_lien_ket_dang_co', COUNT(*)::bigint, 'ghi lại, postflight phải giữ nguyên'
FROM public.question_knowledge_links
UNION ALL
SELECT 'thong_tin_so_cau', COUNT(*)::bigint, 'ghi lại' FROM public.questions
UNION ALL
SELECT 'thong_tin_so_bai_giang', COUNT(*)::bigint, 'ghi lại' FROM public.theories;
