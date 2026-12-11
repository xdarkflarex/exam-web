-- 20261211_public_exams_simulation_only_preflight.sql
--
-- Chạy TRƯỚC supabase/migrations/20261211_public_exams_simulation_only.sql. Chỉ đọc.
-- Cả file là MỘT câu lệnh, một bảng: SQL Editor chỉ hiện bảng của câu lệnh cuối.
--
-- CÁCH ĐỌC: `chan_*` phải bằng 0, khác 0 là dừng (migration cũng tự dừng ở đúng
-- chỗ đó). `xac_nhan_*` phải bằng 1. `canh_bao_*` không chặn nhưng phải đọc: đó
-- là học sinh bị ảnh hưởng ngay lúc chạy. `thong_tin_*` để biết.

WITH ids AS (
  SELECT unnest(ARRAY[
    'E9da5we0RTn7IVSJTZuFn', '-97WMyEVuiXTvDvBpW4e7', 'QH6S99-DLniOt27nD0GVL',
    'uazhfNotQX8aWccss9hqR', 'BZ3BTMVQuhepNa-Sv9mUC', '0VFY9IyB-bTj0f9qF8v_R',
    'f5DXNP57pt_IlopctNKQv', 'cmU3okAQHCDZVW7_5-PCV', '5gbcaOdRKxrImi0mCtDWn',
    'Ht9zih82JGRY-0nkaLg3E', 'ZSQHWifbFqcRdstocNq41', '3sJRYEyTd78m5f_R7FwXv',
    'KVLPz2FCvgF1foNqQIubo', 'VYKrOIUjEo-tsvRNim1ms', 'AtfIt16imbmzaL3n7YmbQ',
    'z5huVHzvg8Rv2smwDIfox', 'ieNWJGepqO_0gzN8qZslb', 'UaokfXuBxGrLzRodRUJg5',
    'cizsE8sZ-6AhfNqZGOvrA', 'VAOpuZuXyvkUh7Mv_Q08N', 'FWb5QWkOxGw0CJePdwz-X',
    'UttYD3D6nuo_6o2dBvie1', 'IM8exCMGrom7mAk6um7Na', '4K7udbvY7MZhpY1VWG1Tw',
    'Pr2Y57HVk7P3D4blA9TP6', 'GxVdXcpdsrOFR0hwwPJd_', 'BsFLNKL1CiSHNqoQTAQUB',
    'x1GpSZOIcCeBnqPYYbpJN', 'LS8y0zvbtht6T4Djd3sSK', 'yzOHi4xbNIh1jxP7cowvY'
  ]::text[]) AS id
),
completed_per_student AS (
  SELECT a.student_id, a.exam_id, count(*) AS so_bai
  FROM public.exam_attempts a
  JOIN ids ON ids.id = a.exam_id
  WHERE a.status IN ('submitted', 'graded')
  GROUP BY a.student_id, a.exam_id
)
SELECT check_name, gia_tri, ky_vong FROM (
  SELECT 1 AS thu_tu, 'chan_chua_nap_20261210' AS check_name,
         (NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'public' AND table_name = 'exams'
                        AND column_name = 'is_public'))::int::bigint AS gia_tri,
         'phải = 0' AS ky_vong
  UNION ALL
  SELECT 2, 'chan_da_co_rang_buoc',
         (SELECT count(*) FROM pg_constraint
          WHERE conrelid = 'public.exams'::regclass AND conname = 'exams_practice_never_public'),
         'phải = 0 (= 1 là đã nạp rồi)'
  UNION ALL
  SELECT 3, 'chan_de_khong_dung_trang_thai',
         30 - (SELECT count(*) FROM public.exams e JOIN ids ON ids.id = e.id
               WHERE e.is_public AND COALESCE(e.is_published, false) AND e.exam_mode = 'practice'),
         'phải = 0 (30 đề đều Công khai, đã xuất bản, ôn tập)'
  UNION ALL
  SELECT 4, 'chan_tap_cong_khai_da_doi',
         ((SELECT md5(string_agg(id, ',' ORDER BY id COLLATE "C")) FROM public.exams WHERE is_public)
          IS DISTINCT FROM '2fa02757b3e1426fe5d77e1f074da897')::int::bigint,
         'phải = 0 (tập đề Công khai đúng 30 đề trường)'
  UNION ALL
  SELECT 5, 'chan_co_cau_tu_luan',
         (SELECT count(*) FROM public.exam_questions eq JOIN ids ON ids.id = eq.exam_id
          JOIN public.questions q ON q.id = eq.question_id
          WHERE eq.question_type = 'essay' OR q.question_type = 'essay'),
         'phải = 0'
  UNION ALL
  SELECT 5, 'chan_diem_cau_khong_hop_le',
         (SELECT count(*) FROM public.exam_questions eq JOIN ids ON ids.id = eq.exam_id
          WHERE eq.score IS NULL OR eq.score <= 0),
         'phải = 0 (nộp bài thi thử từ chối câu có điểm NULL hoặc <= 0)'
  UNION ALL
  SELECT 5, 'chan_de_khong_co_cau',
         (SELECT count(*) FROM ids
          WHERE NOT EXISTS (SELECT 1 FROM public.exam_questions eq WHERE eq.exam_id = ids.id)),
         'phải = 0'
  UNION ALL
  SELECT 6, 'chan_ket_qua_cu_se_bi_an',
         (SELECT count(*) FROM public.exam_attempts a JOIN ids ON ids.id = a.exam_id
          WHERE a.status IN ('submitted', 'graded')
            AND a.grading_status IS DISTINCT FROM 'completed'),
         'phải = 0'
  UNION ALL
  SELECT 7, 'xac_nhan_dang_co_de_on_tap_cong_khai',
         (EXISTS (SELECT 1 FROM public.exams WHERE is_public AND exam_mode = 'practice'))::int::bigint,
         'kỳ vọng = 1'
  UNION ALL
  SELECT 8, 'canh_bao_bai_dang_lam_do_se_bo',
         (SELECT count(*) FROM public.exam_attempts a JOIN ids ON ids.id = a.exam_id
          WHERE a.status = 'in_progress'),
         'bài ôn tập đang làm dở sẽ chuyển sang abandoned'
  UNION ALL
  SELECT 9, 'canh_bao_hoc_sinh_het_luot_ngay',
         (SELECT count(DISTINCT student_id) FROM completed_per_student WHERE so_bai >= 2),
         'em đã nộp >= 2 bài một đề sẽ hết lượt thi thử đề đó'
  UNION ALL
  SELECT 10, 'thong_tin_bai_da_nop_thanh_thi_thu',
         (SELECT coalesce(sum(so_bai), 0)::bigint FROM completed_per_student),
         'bài ôn tập đã nộp, từ nay tính như bài thi thử'
  UNION ALL
  SELECT 11, 'thong_tin_hoc_sinh_da_lam',
         (SELECT count(DISTINCT student_id) FROM completed_per_student),
         'để biết'
  UNION ALL
  SELECT 12, 'thong_tin_de_on_tap_rieng_con_lai',
         (SELECT count(*) FROM public.exams
          WHERE exam_mode = 'practice' AND COALESCE(is_published, false)
            AND id NOT IN (SELECT id FROM ids)),
         'để biết'
) AS ket_luan
ORDER BY thu_tu;
