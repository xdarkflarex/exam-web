-- 20261224_sgk_knowledge_tree_postflight.sql
--
-- Chạy SAU supabase/migrations/20261224_sgk_knowledge_tree.sql. Chỉ đọc.
-- Bảng kết luận là câu lệnh CUỐI file. Mọi `chan_*` phải = 0.

-- Số câu theo bài: nhìn lướt để thấy bài nào trống hoặc phình bất thường
SELECT tp.name AS lop, c.name AS chuong, s.name AS bai,
       COUNT(l.id) AS so_cau, COUNT(l.id) FILTER (WHERE l.confidence < 0.7) AS can_xem_lai
FROM public.sections s
JOIN public.categories c ON c.id = s.category_id
JOIN public.topics tp ON tp.id = c.topic_id AND tp.id LIKE 'sgk-%'
JOIN public.theories t ON t.section_id = s.id
LEFT JOIN public.question_knowledge_links l ON l.theory_id = t.id AND l.link_type = 'primary'
GROUP BY tp.order_index, tp.name, c.order_index, c.name, s.order_index, s.name
ORDER BY tp.order_index, c.order_index, s.order_index;

-- KẾT LUẬN: phải là câu lệnh cuối cùng
SELECT 'chan_muc_khong_co_bai' AS check_name, COUNT(*)::bigint AS gia_tri, 'phải = 0' AS ky_vong
FROM public.sections s
WHERE s.id LIKE 'sgk-%' AND NOT EXISTS (SELECT 1 FROM public.theories t WHERE t.section_id = s.id)
UNION ALL
SELECT 'chan_khung_bai_bi_xuat_ban', COUNT(*)::bigint, 'phải = 0'
FROM public.theories WHERE id LIKE 'outline-%' AND is_published AND content_md IS NULL
UNION ALL
SELECT 'chan_policy_mo_cho_moi_nguoi', COUNT(*)::bigint, 'phải = 0'
FROM pg_policies
WHERE schemaname = 'public' AND policyname LIKE 'Allow all%'
  AND tablename IN ('theories', 'knowledge_blocks', 'theory_edges', 'knowledge_block_edges', 'question_knowledge_links', 'question_theories')
UNION ALL
SELECT 'chan_anon_con_quyen', COUNT(*)::bigint, 'phải = 0'
FROM unnest(ARRAY['theories', 'knowledge_blocks', 'theory_edges', 'knowledge_block_edges', 'question_knowledge_links',
                  'question_theories', 'sgk_taxonomy_map', 'sgk_content_rules']) AS t(name)
CROSS JOIN unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) AS p(priv)
WHERE has_table_privilege('anon', 'public.' || t.name, p.priv)
UNION ALL
SELECT 'chan_cay_cu_con_mo', COUNT(*)::bigint, 'phải = 0'
FROM pg_policies
WHERE schemaname = 'public' AND qual = 'true' AND 'authenticated' = ANY (roles)
  AND tablename IN ('topics', 'categories', 'sections', 'subsections', 'question_taxonomy')
UNION ALL
SELECT 'chan_ham_noi_bo_goi_duoc', COUNT(*)::bigint, 'phải = 0'
FROM unnest(ARRAY['sgk_question_document(text,text,text)', 'sgk_classify_questions(text[])', 'sgk_apply_question_links(text[])',
                  'sgk_place_of_question(text)', 'sgk_ensure_outlines()', 'sgk_drop_demoted_link()', 'sgk_links_after_rows()', 'sgk_links_after_question_edit()']) AS f(sig)
WHERE has_function_privilege('anon', 'public.' || f.sig, 'EXECUTE')
   OR has_function_privilege('authenticated', 'public.' || f.sig, 'EXECUTE')
UNION ALL
SELECT 'chan_thieu_trigger', (7 - COUNT(*))::bigint, 'phải = 0'
FROM pg_trigger WHERE tgname LIKE 'trg_sgk_links_%' AND NOT tgisinternal
UNION ALL
SELECT 'thong_tin_lien_ket_gan_tay', COUNT(*)::bigint, 'bằng số ở preflight'
FROM public.question_knowledge_links WHERE source <> 'taxonomy_rule'
UNION ALL
SELECT 'thong_tin_cau_da_gan', COUNT(*)::bigint, 'ghi lại'
FROM public.question_knowledge_links WHERE link_type = 'primary'
UNION ALL
SELECT 'thong_tin_cau_can_xem_lai', COUNT(*)::bigint, 'ghi lại'
FROM public.question_knowledge_links WHERE link_type = 'primary' AND confidence < 0.7
UNION ALL
SELECT 'thong_tin_cau_chua_gan', COUNT(*)::bigint, 'ghi lại'
FROM public.questions q
WHERE NOT EXISTS (SELECT 1 FROM public.question_knowledge_links l WHERE l.question_id = q.id AND l.link_type = 'primary');
