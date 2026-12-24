-- 20261227_account_gate_and_class_access_preflight.sql
--
-- Chạy TRƯỚC supabase/migrations/20261227_account_gate_and_class_access.sql. Chỉ đọc.
-- `chan_*` phải = 0. Ghi lại các dòng `ghi_lai_*` để so với `so_*` của postflight.

SELECT 'chan_ham_khac_ban_da_doc' AS check_name, COUNT(*)::text AS gia_tri, 'phải = 0' AS ky_vong
  FROM (VALUES
    ('public.exam_attempt_bundle_internal(text)', '731814d68d859b91c04f4b58666691be'),
    ('public.essay_answer_uploads_guard()',       '4a3562974405ad55c9960d058fc7df7d'),
    ('public.student_can_open_exam(boolean)',     'b2fc717f921d40e77d1b69260cf801fd'),
    ('public.student_has_feature(text)',          'c743413be95b6d6861bd142510e484b1')
  ) AS t(sig, want)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(t.sig)
  WHERE p.oid IS NULL OR md5(translate(p.prosrc, E' \t\r\n', '')) <> t.want
UNION ALL
SELECT 'chan_da_nap_roi', (to_regprocedure('public.claim_guest_result(text, text)') IS NOT NULL)::int::text, 'phải = 0'
UNION ALL
SELECT 'ghi_lai_hoc_sinh_trong_lop_goi_thuong', COUNT(*)::text, 'số em sẽ mở được đề Riêng ngay sau khi nạp'
FROM public.profiles p
WHERE p.role = 'student' AND p.access_tier IS DISTINCT FROM 'full'
  AND EXISTS (SELECT 1 FROM public.classes c WHERE c.id = p.class_id)
UNION ALL
SELECT 'ghi_lai_lop_khong_ton_tai', COUNT(*)::text, 'xếp lại lớp thì mới có quyền theo lớp'
FROM public.profiles p
WHERE p.role = 'student' AND p.class_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.classes c WHERE c.id = p.class_id)
UNION ALL
SELECT 'ghi_lai_dau_van_tay_luot',
  md5(string_agg(concat_ws('|', ea.id, ea.student_id, ea.status, ea.score, ea.grading_status), ',' ORDER BY ea.id COLLATE "C")),
  'so với postflight'
FROM public.exam_attempts ea;
