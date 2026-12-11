-- 20261211_public_exams_simulation_only_rollback.sql
--
-- Gỡ supabase/migrations/20261211_public_exams_simulation_only.sql:
--   - bỏ ràng buộc `exams_practice_never_public`;
--   - đưa 30 đề trường về ôn tập (không đồng hồ, không giới hạn lượt).
--
-- KHÔNG khôi phục được:
--   - bài ôn tập đang làm dở đã chuyển sang `abandoned` (học sinh làm lượt mới);
--   - khung ngày mở / đóng cũ của 30 đề (migration đặt NULL). Cần thì đặt lại ở
--     trang xuất bản.
-- Bài thi thử làm SAU khi nạp vẫn giữ nguyên, từ nay hiện như bài ôn tập.
-- 30 đề vẫn Công khai sau khi gỡ: nếu muốn Riêng thì chuyển ở /admin/exams.

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.exams DROP CONSTRAINT IF EXISTS exams_practice_never_public;

DO $$
DECLARE
  v_ids constant text[] := ARRAY[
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
  ];
  v_changed integer;
BEGIN
  UPDATE public.exams
  SET exam_mode = 'practice',
      duration = 0,
      max_attempts = 0
  WHERE id = ANY (v_ids)
    AND exam_mode = 'simulation';
  GET DIAGNOSTICS v_changed = ROW_COUNT;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.exams'::regclass AND conname = 'exams_practice_never_public'
  ) THEN
    RAISE EXCEPTION 'GO_CHUA_XONG: ràng buộc vẫn còn';
  END IF;

  IF EXISTS (SELECT 1 FROM public.exams WHERE id = ANY (v_ids) AND exam_mode <> 'practice') THEN
    RAISE EXCEPTION 'GO_CHUA_XONG: còn đề trường chưa về ôn tập';
  END IF;

  RAISE NOTICE 'Đã đưa % đề về ôn tập và bỏ ràng buộc', v_changed;
END;
$$;

COMMIT;
