-- =============================================================================
-- 20261211 — Đề Công khai là đề THI THỬ; đề ôn tập luôn Riêng
-- =============================================================================
--
-- Thầy chốt 2026-12-11: thi thử (đồng hồ đếm ngược, giới hạn lượt) là thứ mở cho
-- mọi người; ôn tập (không đồng hồ, làm lại không giới hạn) giữ cho học sinh của
-- thầy. Lý do là dữ liệu: đề ôn tập không có trần số lượt, mở cho đông người thì
-- số bài làm — và dung lượng — cứ thế tăng. Thi thử thì mỗi em có số lượt cố định.
--
-- Hôm 2026-12-11 đã mở Công khai 30 đề trường, nhưng cả 30 đều là đề ÔN TẬP. File
-- này sửa đúng chỗ đó, trong MỘT giao dịch:
--
--   1. Chuyển 30 đề đó sang thi thử: 90 phút, 2 lượt, luôn mở (bỏ khung ngày),
--      nộp xong xem điểm và đáp án ngay. Vẫn Công khai.
--      Bài ôn tập ĐANG LÀM DỞ trên 30 đề chuyển sang `abandoned`: hàm nộp bài ôn
--      tập (`submit_practice_attempt`) từ chối đề không còn là ôn tập, còn trang
--      thi thử thì tính giờ từ lúc bắt đầu bài cũ — để nguyên là để học sinh kẹt
--      một bài không nộp được, hoặc bị nộp hộ ngay khi mở.
--      Bài đã nộp giữ nguyên, và TÍNH vào 2 lượt (`start_exam_attempt` đếm mọi bài
--      `submitted`/`graded` của đề, không phân biệt làm lúc đề còn là ôn tập).
--   2. Ràng buộc `exams_practice_never_public`: database từ chối mọi đề ôn tập
--      Công khai, kể cả khi bấm nhầm ở trang quản trị.
--
-- KHÔNG định nghĩa lại hàm hay policy nào. Policy danh mục của khách và
-- `student_can_open_exam` vẫn đúng nguyên văn, vì sau ràng buộc này không còn đề
-- ôn tập nào có `is_public = true`.
--
-- Vì sao trang quản trị không tự làm được bước 1: `exam_mode` cố ý không nằm
-- trong danh sách cột `authenticated` được UPDATE (xem RUNBOOK mục 9).
--
-- Cần `20261210` đã nạp. Chạy preflight trước, postflight sau.
-- Rollback: supabase/rollback/20261211_public_exams_simulation_only_rollback.sql
-- =============================================================================

BEGIN;

-- Bảng đang bận thì bỏ cuộc sau 5 giây, không xếp hàng chặn học sinh.
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 0. Điều kiện chạy
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'exams' AND column_name = 'is_public'
  ) THEN
    RAISE EXCEPTION 'CHUA_NAP_20261210: chưa có cột exams.is_public';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.exams'::regclass AND conname = 'exams_practice_never_public'
  ) THEN
    RAISE EXCEPTION 'DA_NAP_ROI: ràng buộc exams_practice_never_public đã có';
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. Chuyển 30 đề trường sang thi thử
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  -- 30 đề trường thầy duyệt mở Công khai ngày 2026-12-11 (tên đều có "THPT").
  v_ids constant text[] := ARRAY[
    'E9da5we0RTn7IVSJTZuFn',
    '-97WMyEVuiXTvDvBpW4e7',
    'QH6S99-DLniOt27nD0GVL',
    'uazhfNotQX8aWccss9hqR',
    'BZ3BTMVQuhepNa-Sv9mUC',
    '0VFY9IyB-bTj0f9qF8v_R',
    'f5DXNP57pt_IlopctNKQv',
    'cmU3okAQHCDZVW7_5-PCV',
    '5gbcaOdRKxrImi0mCtDWn',
    'Ht9zih82JGRY-0nkaLg3E',
    'ZSQHWifbFqcRdstocNq41',
    '3sJRYEyTd78m5f_R7FwXv',
    'KVLPz2FCvgF1foNqQIubo',
    'VYKrOIUjEo-tsvRNim1ms',
    'AtfIt16imbmzaL3n7YmbQ',
    'z5huVHzvg8Rv2smwDIfox',
    'ieNWJGepqO_0gzN8qZslb',
    'UaokfXuBxGrLzRodRUJg5',
    'cizsE8sZ-6AhfNqZGOvrA',
    'VAOpuZuXyvkUh7Mv_Q08N',
    'FWb5QWkOxGw0CJePdwz-X',
    'UttYD3D6nuo_6o2dBvie1',
    'IM8exCMGrom7mAk6um7Na',
    '4K7udbvY7MZhpY1VWG1Tw',
    'Pr2Y57HVk7P3D4blA9TP6',
    'GxVdXcpdsrOFR0hwwPJd_',
    'BsFLNKL1CiSHNqoQTAQUB',
    'x1GpSZOIcCeBnqPYYbpJN',
    'LS8y0zvbtht6T4Djd3sSK',
    'yzOHi4xbNIh1jxP7cowvY'
  ];
  -- md5 của 30 id nối bằng dấu phẩy, xếp theo thứ tự byte (COLLATE "C") để không
  -- phụ thuộc collation của database.
  v_fingerprint constant text := '2fa02757b3e1426fe5d77e1f074da897';
  v_found integer;
  v_public_fp text;
  v_essays integer;
  v_bad_scores integer;
  v_empty integer;
  v_unreleased integer;
  v_abandoned integer;
  v_changed integer;
BEGIN
  IF cardinality(v_ids) <> 30
     OR (SELECT count(DISTINCT x) FROM unnest(v_ids) AS x) <> 30
     OR (SELECT md5(string_agg(x, ',' ORDER BY x COLLATE "C")) FROM unnest(v_ids) AS x)
        IS DISTINCT FROM v_fingerprint THEN
    RAISE EXCEPTION 'SAI_DANH_SACH: danh sách id trong file đã bị sửa';
  END IF;

  -- Đúng 30 đề, đều đang Công khai + đã xuất bản + ôn tập.
  SELECT count(*) INTO v_found
  FROM public.exams
  WHERE id = ANY (v_ids)
    AND is_public
    AND COALESCE(is_published, false)
    AND exam_mode = 'practice';
  IF v_found <> 30 THEN
    RAISE EXCEPTION 'DANH_SACH_LECH: chỉ % / 30 đề đang Công khai, đã xuất bản và là ôn tập', v_found;
  END IF;

  -- Tập đề Công khai phải ĐÚNG 30 đề này: có đề Công khai nào khác là thầy đã đổi
  -- gì đó sau khi file này được viết — dừng để xem lại, không tự quyết thay.
  SELECT md5(string_agg(id, ',' ORDER BY id COLLATE "C")) INTO v_public_fp
  FROM public.exams
  WHERE is_public;
  IF v_public_fp IS DISTINCT FROM v_fingerprint THEN
    RAISE EXCEPTION 'TAP_CONG_KHAI_DA_DOI: tập đề Công khai không còn đúng 30 đề trường';
  END IF;

  -- Câu tự luận: đề thi thử chỉ hiện điểm khi chấm xong, nên đề có tự luận sẽ
  -- chờ chấm tay / AI. Đề ôn tập vốn không cho tự luận; có thì dừng để thầy quyết.
  -- Hàm nộp bài chấm theo `exam_questions.question_type`; xét cả hai cột cho chắc.
  SELECT count(*) INTO v_essays
  FROM public.exam_questions eq
  JOIN public.questions q ON q.id = eq.question_id
  WHERE eq.exam_id = ANY (v_ids)
    AND (eq.question_type = 'essay' OR q.question_type = 'essay');
  IF v_essays > 0 THEN
    RAISE EXCEPTION 'CO_CAU_TU_LUAN: % câu tự luận trong 30 đề', v_essays;
  END IF;

  -- Hàm nộp bài thi thử (`submit_exam_attempt_trusted_internal`) từ chối cả bài
  -- nếu một câu có điểm NULL hoặc <= 0 (`INVALID_EXAM_QUESTION_SCORE`); hàm nộp
  -- bài ôn tập thì không xét. Chặn ở đây để không có đề nào ai cũng nộp hỏng.
  SELECT count(*) INTO v_bad_scores
  FROM public.exam_questions
  WHERE exam_id = ANY (v_ids)
    AND (score IS NULL OR score <= 0);
  IF v_bad_scores > 0 THEN
    RAISE EXCEPTION 'DIEM_CAU_KHONG_HOP_LE: % câu trong 30 đề có điểm NULL hoặc <= 0', v_bad_scores;
  END IF;

  SELECT count(*) INTO v_empty
  FROM unnest(v_ids) AS x
  WHERE NOT EXISTS (SELECT 1 FROM public.exam_questions eq WHERE eq.exam_id = x);
  IF v_empty > 0 THEN
    RAISE EXCEPTION 'DE_KHONG_CO_CAU: % / 30 đề không có câu nào', v_empty;
  END IF;

  -- Kết quả cũ phải còn xem được: với đề thi thử, `get_exam_attempt_questions`
  -- chỉ trả kết quả khi `grading_status = 'completed'`. Bài ôn tập nộp qua
  -- `submit_practice_attempt` đều là 'completed'; bài nào khác là bài sẽ bị ẩn.
  SELECT count(*) INTO v_unreleased
  FROM public.exam_attempts
  WHERE exam_id = ANY (v_ids)
    AND status IN ('submitted', 'graded')
    AND grading_status IS DISTINCT FROM 'completed';
  IF v_unreleased > 0 THEN
    RAISE EXCEPTION 'KET_QUA_CU_SE_BI_AN: % bài đã nộp không ở trạng thái chấm xong', v_unreleased;
  END IF;

  -- Bài ôn tập đang làm dở -> abandoned (xem đầu file). Làm TRƯỚC khi đổi loại
  -- đề, lúc đề còn là ôn tập.
  UPDATE public.exam_attempts
  SET status = 'abandoned'
  WHERE exam_id = ANY (v_ids)
    AND status = 'in_progress';
  GET DIAGNOSTICS v_abandoned = ROW_COUNT;

  UPDATE public.exams
  SET exam_mode = 'simulation',
      duration = 90,
      max_attempts = 2,
      start_time = NULL,
      end_time = NULL,
      show_results_immediately = true,
      allow_review = true
  WHERE id = ANY (v_ids);
  GET DIAGNOSTICS v_changed = ROW_COUNT;
  IF v_changed <> 30 THEN
    RAISE EXCEPTION 'DOI_THIEU: chỉ đổi được % / 30 đề', v_changed;
  END IF;

  RAISE NOTICE 'Đã chuyển % đề sang thi thử; % bài ôn tập đang làm dở chuyển sang abandoned',
    v_changed, v_abandoned;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Đề ôn tập không bao giờ Công khai
-- ---------------------------------------------------------------------------
ALTER TABLE public.exams
  ADD CONSTRAINT exams_practice_never_public
  CHECK (NOT (is_public AND exam_mode = 'practice'));

COMMENT ON CONSTRAINT exams_practice_never_public ON public.exams IS
  '20261211: đề ôn tập (không đồng hồ, không giới hạn lượt) luôn Riêng. Muốn mở cho mọi người thì làm đề thi thử.';

-- ---------------------------------------------------------------------------
-- 3. Tự kiểm trong giao dịch
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_practice_id text;
BEGIN
  IF (SELECT count(*) FROM public.exams
      WHERE is_public AND exam_mode = 'simulation' AND COALESCE(is_published, false)) <> 30 THEN
    RAISE EXCEPTION 'TU_KIEM: không còn đúng 30 đề thi thử Công khai đã xuất bản';
  END IF;

  IF EXISTS (SELECT 1 FROM public.exams WHERE is_public AND exam_mode = 'practice') THEN
    RAISE EXCEPTION 'TU_KIEM: còn đề ôn tập Công khai';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.exams
    WHERE is_public
      AND (duration IS DISTINCT FROM 90
           OR max_attempts IS DISTINCT FROM 2
           OR start_time IS NOT NULL
           OR end_time IS NOT NULL
           OR NOT COALESCE(show_results_immediately, false)
           OR NOT COALESCE(allow_review, false))
  ) THEN
    RAISE EXCEPTION 'TU_KIEM: có đề Công khai không đúng cấu hình 90 phút / 2 lượt / luôn mở / xem kết quả';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.exam_attempts a
    JOIN public.exams e ON e.id = a.exam_id
    WHERE e.is_public AND a.status = 'in_progress'
  ) THEN
    RAISE EXCEPTION 'TU_KIEM: còn bài đang làm dở trên đề vừa chuyển';
  END IF;

  -- Ràng buộc phải chặn thật: thử mở Công khai một đề ôn tập trong một khối con,
  -- khối con bị huỷ nên không đổi gì.
  SELECT id INTO v_practice_id FROM public.exams WHERE exam_mode = 'practice' LIMIT 1;
  IF v_practice_id IS NOT NULL THEN
    BEGIN
      UPDATE public.exams SET is_public = true WHERE id = v_practice_id;
      RAISE EXCEPTION 'TU_KIEM: ràng buộc không chặn đề ôn tập Công khai';
    EXCEPTION WHEN check_violation THEN
      NULL;
    END;
  END IF;
END;
$$;

COMMIT;
