-- 20261211_public_exams_simulation_only_postflight.sql
--
-- Chạy SAU supabase/migrations/20261211_public_exams_simulation_only.sql. Chỉ đọc.
-- Một câu lệnh, một bảng. `chan_*` phải bằng 0; `thong_tin_*` để biết.
--
-- Catalog không chứng minh được RLS: sau bước này vẫn phải thử bằng anon key
-- (RUNBOOK mục 8duovicies).

SELECT check_name, gia_tri, ky_vong FROM (
  SELECT 1 AS thu_tu, 'chan_thieu_rang_buoc' AS check_name,
         (NOT EXISTS (SELECT 1 FROM pg_constraint
                      WHERE conrelid = 'public.exams'::regclass
                        AND conname = 'exams_practice_never_public'
                        AND contype = 'c'))::int::bigint AS gia_tri,
         'phải = 0' AS ky_vong
  UNION ALL
  SELECT 2, 'chan_con_de_on_tap_cong_khai',
         (SELECT count(*) FROM public.exams WHERE is_public AND exam_mode = 'practice'),
         'phải = 0'
  UNION ALL
  SELECT 3, 'chan_de_thi_thu_cong_khai_khac_30',
         abs(30 - (SELECT count(*) FROM public.exams
                   WHERE is_public AND exam_mode = 'simulation' AND COALESCE(is_published, false))),
         'phải = 0 (lúc vừa nạp; thầy mở thêm đề sau thì con số này đổi là đúng)'
  UNION ALL
  SELECT 4, 'chan_de_cong_khai_sai_cau_hinh',
         (SELECT count(*) FROM public.exams
          WHERE is_public
            AND (duration IS DISTINCT FROM 90
                 OR max_attempts IS DISTINCT FROM 2
                 OR start_time IS NOT NULL
                 OR end_time IS NOT NULL
                 OR NOT COALESCE(show_results_immediately, false)
                 OR NOT COALESCE(allow_review, false))),
         'phải = 0 (lúc vừa nạp)'
  UNION ALL
  SELECT 5, 'chan_de_thi_thu_khong_co_dong_ho',
         (SELECT count(*) FROM public.exams
          WHERE is_public AND exam_mode = 'simulation' AND COALESCE(duration, 0) <= 0),
         'phải = 0'
  UNION ALL
  SELECT 6, 'thong_tin_bai_bo_do_tren_de_cong_khai',
         (SELECT count(*) FROM public.exam_attempts a JOIN public.exams e ON e.id = a.exam_id
          WHERE e.is_public AND a.status = 'abandoned'),
         'bài ôn tập đang làm dở đã chuyển sang abandoned'
  UNION ALL
  SELECT 7, 'thong_tin_de_on_tap_rieng',
         (SELECT count(*) FROM public.exams
          WHERE exam_mode = 'practice' AND COALESCE(is_published, false)),
         'để biết'
) AS ket_luan
ORDER BY thu_tu;
