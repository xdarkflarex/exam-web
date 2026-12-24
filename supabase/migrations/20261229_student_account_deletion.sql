-- 20261229_student_account_deletion.sql
--
-- Học sinh tự xoá tài khoản của mình.
--
-- VÌ SAO CẦN. Google Play và App Store đều bắt app có tạo tài khoản phải cho
-- người dùng tự xoá tài khoản ngay trong app (và Google Play còn đòi một trang
-- web làm được việc đó ngoài app). Trước file này hệ thống không có đường nào:
-- chỉ admin tạo/đặt lại mật khẩu được, không ai xoá được tài khoản.
--
-- PHẠM VI: CHỈ HỌC SINH. Giáo viên/admin có dữ liệu người khác dựa vào (lớp
-- `classes.teacher_id`, đề `exams.created_by`, bài viết, thông báo, lượt chấm
-- `essay_grading_reviews.reviewer_id`). Tự xoá họ là làm mồ côi dữ liệu của cả
-- lớp, nên hàm từ chối với `ACCOUNT_DELETE_ONLY_STUDENT`.
--
-- CÁCH XOÁ: TƯỜNG MINH TỪNG BẢNG, TRONG MỘT TRANSACTION.
--
-- Không dựa vào `ON DELETE CASCADE`. Bảng tạo bằng migration trong kho này khai
-- CASCADE rõ ràng, nhưng bảng gốc (`exam_attempts`, `question_bookmarks`,
-- `user_badges`, `user_goals`, `theory_mastery`, `exam_assignments`...) đến từ
-- bản schema dựng tay trên Dashboard, và `database/SUPABASE_SCHEMA.sql` KHÔNG
-- ghi hành vi ON DELETE của chúng. Không biết thì không đoán: xoá tay theo thứ
-- tự con trước cha.
--
-- Nếu còn sót một khoá ngoại NO ACTION nào trỏ vào hồ sơ, lệnh xoá `profiles`
-- cuối cùng raise 23503 và CẢ hàm rollback — không có trạng thái xoá một nửa.
-- Hàm bắt lỗi đó và raise lại `ACCOUNT_DELETE_BLOCKED` kèm tên ràng buộc, để
-- người vận hành biết phải thêm bảng nào vào danh sách.
--
-- KHÔNG XOÁ Ở ĐÂY, VÀ VÌ SAO:
--   - Tệp ảnh bài làm trong bucket `essay-uploads`: SQL không xoá được tệp trên
--     Storage. Route `POST /api/account/delete` xoá tệp TRƯỚC khi gọi hàm này —
--     xem lý do thứ tự ở route.
--   - Người dùng trong `auth.users`: route xoá bằng `auth.admin.deleteUser` SAU
--     khi hàm này xong.
--   - Đơn đăng ký học `enrollment_registrations`: đó là hồ sơ tuyển sinh của
--     trung tâm, có trước tài khoản. Cột `created_account_id` là SET NULL nên đơn
--     tự gỡ liên kết và ở lại; họ tên, email, số điện thoại trên đơn vẫn còn.
--     Muốn xoá thì làm theo yêu cầu riêng — trang `/xoa-tai-khoan` nói rõ.
--
-- QUYỀN GỌI: CHỈ `service_role`. Hàm này không tự xoá được người dùng trong
-- `auth.users` và không xoá được tệp, nên nếu học sinh gọi thẳng được thì sẽ còn
-- lại một tài khoản đăng nhập được nhưng trống trơn. Lối vào duy nhất là route,
-- nơi làm đủ ba bước theo đúng thứ tự.
--
-- TRIGGER BẢO VỆ BÀI LÀM. `protect_student_exam_*_writes`,
-- `protect_simulation_*_grades`, `protect_student_homework_*_writes` đều chặn
-- xoá bài thi thử từ trình duyệt, nhưng cho qua khi `auth.uid() IS NULL` (và trả
-- `OLD` cho DELETE). Gọi bằng service key thì `auth.uid()` là NULL nên lệnh xoá
-- đi qua. Nếu sau này ai sửa một trigger mà quên trả `OLD`, lệnh xoá bảng đó bị
-- BỎ QUA LẶNG LẼ; khoá ngoại NO ACTION sẽ chặn ở bước xoá hồ sơ và cả hàm rollback.
--
-- ĐÃ THỬ 2026-12-24 trên PostgreSQL 16 trong máy, schema và trigger lấy từ repo
-- (tới 20261228), khoá ngoại của bảng gốc để NO ACTION: 25 bảng có dấu vết của học
-- sinh thử về 0, học sinh thứ hai còn nguyên 25, giáo viên bị từ chối, khoá ngoại
-- lạ và trigger nuốt lệnh xoá đều rollback trọn vẹn. CHƯA thử trên database thật.
--
-- PREFLIGHT:  supabase/preflight/20261229_student_account_deletion_preflight.sql
-- POSTFLIGHT: supabase/preflight/20261229_student_account_deletion_postflight.sql
-- ROLLBACK:   supabase/rollback/20261229_student_account_deletion_rollback.sql

BEGIN;

-- ---------------------------------------------------------------------------
-- 0. Cổng chặn
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL OR to_regclass('public.exam_attempts') IS NULL THEN
    RAISE EXCEPTION 'THIEU_BANG: profiles hoặc exam_attempts không tồn tại';
  END IF;
  IF to_regrole('service_role') IS NULL THEN
    RAISE EXCEPTION 'KHONG_CO_ROLE: vai trò service_role không tồn tại';
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. Hàm xoá dữ liệu của một học sinh
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.delete_student_account_data(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role text;
  v_found boolean;
  v_target record;
  v_count bigint;
  v_counts jsonb := '{}'::jsonb;
  v_constraint text;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'ACCOUNT_DELETE_NO_USER' USING ERRCODE = '22004';
  END IF;

  SELECT TRUE, profile.role
  INTO v_found, v_role
  FROM public.profiles profile
  WHERE profile.id = p_user_id;

  -- Không có hồ sơ: có thể đã xoá ở lần trước (route gọi lại sau khi bước xoá
  -- `auth.users` hỏng), hoặc tài khoản Google chưa hoàn tất hồ sơ. Cả hai đều
  -- không còn gì trong `public` để xoá — trả kết quả để route đi tiếp.
  IF v_found IS NULL THEN
    RETURN jsonb_build_object('profile_found', false, 'deleted', '{}'::jsonb);
  END IF;

  IF v_role IS DISTINCT FROM 'student' THEN
    RAISE EXCEPTION 'ACCOUNT_DELETE_ONLY_STUDENT' USING ERRCODE = '42501';
  END IF;

  -- Con trước, cha sau. `via` = 'exam_attempt' nghĩa là bảng khoá theo
  -- `attempt_id` của các lượt thi của học sinh này.
  --
  -- Bảng nào chưa có trên database (migration chưa nạp) thì bỏ qua: danh sách
  -- này phải đúng cho mọi database đang chạy repo này, không chỉ bản đầy đủ.
  --
  -- `guest_exam_links` phải xoá tay dù khoá ngoại là SET NULL: bài làm lúc còn là
  -- khách chuyển sang tài khoản (20261227) thì dòng link vẫn giữ `guest_name`, và
  -- SET NULL sẽ để lại đúng cái họ tên mà người dùng đang yêu cầu xoá.
  FOR v_target IN
    SELECT *
    FROM (VALUES
      (1,  'question_feedbacks',             'student_id',    'direct'),
      (2,  'guest_exam_links',               'bound_user_id', 'direct'),
      (3,  'anti_cheat_logs',                'attempt_id',    'exam_attempt'),
      (4,  'student_answers',                'attempt_id',    'exam_attempt'),
      (5,  'essay_answer_uploads',           'student_id',    'direct'),
      (6,  'exam_attempts',                  'student_id',    'direct'),
      (7,  'homework_answer_uploads',        'student_id',    'direct'),
      (8,  'homework_attempts',              'student_id',    'direct'),
      (9,  'homework_assignment_recipients', 'student_id',    'direct'),
      (10, 'mastery_evidence',               'student_id',    'direct'),
      (11, 'knowledge_block_mastery',        'student_id',    'direct'),
      (12, 'theory_mastery_by_level',        'student_id',    'direct'),
      (13, 'theory_mastery',                 'student_id',    'direct'),
      (14, 'lesson_practice_results',        'student_id',    'direct'),
      (15, 'exam_assignments',               'student_id',    'direct'),
      (16, 'question_bookmarks',             'user_id',       'direct'),
      (17, 'user_badges',                    'user_id',       'direct'),
      (18, 'user_goals',                     'user_id',       'direct')
    ) AS t(ord, tbl, col, via)
    ORDER BY ord
  LOOP
    IF to_regclass('public.' || v_target.tbl) IS NULL THEN
      CONTINUE;
    END IF;

    IF v_target.via = 'exam_attempt' THEN
      EXECUTE format(
        'DELETE FROM public.%I WHERE %I IN (SELECT attempt.id FROM public.exam_attempts attempt WHERE attempt.student_id = $1)',
        v_target.tbl, v_target.col
      ) USING p_user_id;
    ELSE
      EXECUTE format('DELETE FROM public.%I WHERE %I = $1', v_target.tbl, v_target.col)
        USING p_user_id;
    END IF;

    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object(v_target.tbl, v_count);
  END LOOP;

  BEGIN
    DELETE FROM public.profiles WHERE id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
  EXCEPTION WHEN foreign_key_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    RAISE EXCEPTION 'ACCOUNT_DELETE_BLOCKED: %', v_constraint
      USING ERRCODE = '23503',
            DETAIL = 'Còn một khoá ngoại trỏ vào hồ sơ mà danh sách xoá chưa có. '
                  || 'Không có gì bị xoá: cả hàm đã rollback.';
  END;

  -- Trigger BEFORE DELETE trả NULL sẽ bỏ qua lệnh xoá mà không báo lỗi. Đếm lại
  -- để chắc hồ sơ thật sự đã đi — nếu không thì dừng và rollback tất cả.
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'ACCOUNT_DELETE_PROFILE_NOT_DELETED: xoá được % dòng hồ sơ', v_count
      USING ERRCODE = 'P0001';
  END IF;

  v_counts := v_counts || jsonb_build_object('profiles', v_count);
  RETURN jsonb_build_object('profile_found', true, 'deleted', v_counts);
END;
$$;

COMMENT ON FUNCTION public.delete_student_account_data(uuid) IS
  'Xoá toàn bộ dữ liệu trong public của MỘT học sinh, rồi xoá hồ sơ. Chỉ '
  'service_role gọi được, qua POST /api/account/delete (route còn xoá tệp ảnh '
  'và auth.users). Từ chối mọi vai trò khác student. Một transaction: hoặc xoá '
  'hết, hoặc không xoá gì.';

REVOKE ALL ON FUNCTION public.delete_student_account_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_student_account_data(uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- 2. Tự kiểm trong transaction
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_fn regprocedure := to_regprocedure('public.delete_student_account_data(uuid)');
BEGIN
  IF v_fn IS NULL THEN
    RAISE EXCEPTION 'HAM_THIEU: delete_student_account_data(uuid)';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_fn) THEN
    RAISE EXCEPTION 'HAM_SAI: delete_student_account_data không phải SECURITY DEFINER';
  END IF;
  IF has_function_privilege('anon', v_fn, 'EXECUTE')
     OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'QUYEN_THUA: anon/authenticated gọi được hàm xoá tài khoản'
      USING DETAIL = 'Học sinh gọi thẳng được thì còn lại tài khoản đăng nhập được nhưng trống.';
  END IF;
  IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'THIEU_QUYEN: service_role không gọi được hàm xoá tài khoản';
  END IF;
END;
$$;

COMMIT;

-- ---------------------------------------------------------------------------
-- SAU MIGRATION — postflight đọc catalog không đủ (AGENTS.md mục 4)
-- ---------------------------------------------------------------------------
--
-- Phép thử thật, chỉ chạm vào một tài khoản thử do chính script tạo ra:
--
--   node --env-file=.env scripts/account-deletion-check.mjs --base-url <url-web>
--
-- Không có `--write`: chỉ thử các nhánh phải bị chặn (401 không token, 401 token
-- rác, 400 thiếu xác nhận). Có `--write`: tạo một học sinh thử bằng service key,
-- ghi cho nó vài dòng dữ liệu, gọi route bằng chính token của nó, rồi ĐẾM LẠI:
-- hồ sơ, bài làm, bookmark và người dùng auth đều phải về 0.
