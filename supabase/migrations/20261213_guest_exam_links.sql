-- 20261213_guest_exam_links.sql
--
-- Link làm bài cho KHÁCH (không cần tài khoản). Mục đích trước mắt: kiểm tra
-- đầu vào cho học sinh mới. Chốt ngày 2026-12-13:
--   * Giáo viên (admin) tạo link cho một học sinh, cho đề thi thử Công khai
--     hoặc Riêng. Học sinh mở link, nhập họ tên, làm bài. Nộp xong link chuyển
--     hẳn sang chế độ xem: ai có link cũng xem được kết quả.
--   * Khách tự vào đề thi thử Công khai cũng đi qua link (kind 'self'); xem
--     kết quả trong 3 ngày sau khi nộp.
--   * Link luôn là khách. Tài khoản thật phải đăng xuất mới nhận link được.
--
-- CÁCH LÀM: Supabase Anonymous Sign-ins. Khách là user ẩn danh, hồ sơ
-- role='student', gói basic, cờ mới profiles.is_guest=true. Giữ role student để
-- mọi trigger chống sửa điểm (chỉ bỏ qua vai trò KHÁC student) vẫn áp dụng, và
-- khoá ngoại exam_attempts → profiles → auth.users vẫn đúng. Khách có đúng
-- quyền của học sinh basic tự đăng ký; thêm đúng một nhánh: link của giáo viên
-- mở được bài làm trên đề Riêng (guest_link_grants_attempt), chỉ cho người đã
-- nhận link và chỉ bài làm của link đó.
--
-- TRƯỚC KHI CHẠY:
--   1. Bật Turnstile cho Supabase Auth (RUNBOOK mục 3bis) rồi bật Anonymous
--      Sign-ins (Dashboard → Authentication → Sign In / Providers).
--   2. Chạy supabase/preflight/20261213_guest_exam_links_preflight.sql. Mọi chan_* = 0.
-- CHẠY THEO THỨ TỰ: preflight → file này → postflight → script JWT → gộp code.
-- Code mới gọi RPC mới, nên gộp code trước migration là trang /l lỗi.
-- HOÀN TÁC: supabase/rollback/20261213_guest_exam_links_rollback.sql (đưa bốn hàm về bản cũ,
-- xoá RPC mới; GIỮ cột is_guest và hai bảng để không mất dữ liệu).
--
-- BỐN HÀM ĐƯỢC ĐỊNH NGHĨA LẠI bằng cách chép NGUYÊN VĂN bản mới nhất trong repo
-- rồi sửa đúng chỗ có chú thích "20261213":
--   * protect_profile_security_fields (20260722): gán is_guest lúc INSERT,
--     cấm tự đổi is_guest lúc UPDATE.
--   * get_simulation_leaderboard (20260722): bỏ khách khỏi bảng xếp hạng.
--   * protect_student_exam_attempt_writes (20261210): cổng nộp bài thêm nhánh
--     link của khách.
--   * get_exam_attempt_questions (20261210): giữ các cổng, thêm nhánh link của
--     khách; phần dựng dữ liệu chuyển NGUYÊN VĂN sang
--     exam_attempt_bundle_internal để trang xem bằng link dùng chung.
-- Cổng ở bước 0 so dấu vân tay thân hàm như 20261210:
-- md5(translate(prosrc, E' \t\r\n', '')).

BEGIN;

-- Bảng đang bận thì bỏ cuộc sau 5 giây, không xếp hàng chặn học sinh.
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 0. Cổng
-- ---------------------------------------------------------------------------
DO $gate$
DECLARE
  v_fn record;
  v_md5 text;
BEGIN
  IF to_regclass('public.profiles') IS NULL
     OR to_regclass('public.exams') IS NULL
     OR to_regclass('public.exam_attempts') IS NULL
     OR to_regclass('public.essay_answer_uploads') IS NULL THEN
    RAISE EXCEPTION 'THIEU_BANG: profiles / exams / exam_attempts / essay_answer_uploads';
  END IF;
  IF to_regprocedure('auth.jwt()') IS NULL THEN
    RAISE EXCEPTION 'THIEU_HAM: auth.jwt()';
  END IF;
  IF to_regprocedure('public.is_system_admin()') IS NULL THEN
    RAISE EXCEPTION 'THIEU_HAM: public.is_system_admin()';
  END IF;
  IF to_regprocedure('public.student_can_open_exam(boolean)') IS NULL THEN
    RAISE EXCEPTION 'THIEU_HAM: public.student_can_open_exam(boolean) — chưa chạy 20261210';
  END IF;
  IF to_regprocedure('public.start_exam_attempt(text)') IS NULL THEN
    RAISE EXCEPTION 'THIEU_HAM: public.start_exam_attempt(text)';
  END IF;

  -- Khách không có email: cột email phải cho phép NULL.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'email' AND is_nullable = 'NO'
  ) THEN
    RAISE EXCEPTION 'PROFILES_EMAIL_NOT_NULL: khách ẩn danh không có email';
  END IF;

  -- Chạy lại: cột đã có thì phải đúng kiểu.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'is_guest'
      AND (data_type <> 'boolean' OR is_nullable <> 'NO')
  ) THEN
    RAISE EXCEPTION 'COT_SAI_KIEU: profiles.is_guest đã có nhưng không phải boolean NOT NULL';
  END IF;

  -- Mỗi hàm phải là bản repo (md5_cu) hoặc bản của chính file này (md5_moi).
  FOR v_fn IN
    SELECT * FROM (VALUES
      ('public.protect_profile_security_fields()', '41b72d6e66573c03f6209bfb5330120b', '004a2448b74d34cd26e7e9910abeedf4'),
      ('public.get_simulation_leaderboard(text, timestamp with time zone)', 'e0bd7529bd63019268723881640c2d8c', '9c63342a2dcbb4a399fc84c4c410c582'),
      ('public.get_exam_attempt_questions(text)', 'a46ed66a2d4ffceb18a5bc5d000039ac', '7df3e40024bb43f3a61d083589ad0f3c'),
      ('public.protect_student_exam_attempt_writes()', '1637f3597a86b26c4123653a828fe3ed', '0b8d838c0ef113aa1689cf565438d25a')
    ) AS t(chu_ky, md5_cu, md5_moi)
  LOOP
    IF to_regprocedure(v_fn.chu_ky) IS NULL THEN
      RAISE EXCEPTION 'THIEU_HAM: %', v_fn.chu_ky;
    END IF;
    SELECT md5(translate(p.prosrc, E' \t\r\n', ''))
    INTO v_md5
    FROM pg_proc p
    WHERE p.oid = to_regprocedure(v_fn.chu_ky);
    IF v_md5 NOT IN (v_fn.md5_cu, v_fn.md5_moi) THEN
      RAISE EXCEPTION 'HAM_KHAC_BAN_REPO: % (md5 %). Database đang có bản khác repo; dừng để không ghi đè. Xem ảnh chụp 1 của preflight.',
        v_fn.chu_ky, v_md5;
    END IF;
  END LOOP;
END;
$gate$;

-- ---------------------------------------------------------------------------
-- 1. Cột profiles.is_guest
-- ---------------------------------------------------------------------------
-- Mặc định hằng số: Postgres 11+ thêm cột không viết lại bảng.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_guest boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.profiles.is_guest IS
  'true = khách (Supabase anonymous sign-in), tạo qua link làm bài. Trigger trg_protect_profile_security_fields gán từ claim is_anonymous của JWT lúc INSERT; chỉ admin đổi được. Xem 20261213_guest_exam_links.sql.';

-- ---------------------------------------------------------------------------
-- 2. Bảng guest_exam_links
-- ---------------------------------------------------------------------------
-- Mỗi dòng là một link làm bài. kind:
--   teacher: admin tạo cho một học sinh, hạn nhận link expires_at; bài nộp
--            giữ lâu dài.
--   self:    khách tự vào đề Công khai; tạo sẵn đã gắn người và bài làm; xem
--            kết quả 3 ngày sau khi nộp.
-- Ghi CHỈ qua RPC bên dưới. Client không có quyền INSERT/UPDATE/DELETE.
CREATE TABLE IF NOT EXISTS public.guest_exam_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL,
  exam_id text NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  kind text NOT NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  student_label text,
  guest_name text,
  bound_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  attempt_id text REFERENCES public.exam_attempts(id) ON DELETE SET NULL,
  claimed_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT guest_exam_links_token_key UNIQUE (token),
  CONSTRAINT guest_exam_links_attempt_key UNIQUE (attempt_id),
  CONSTRAINT guest_exam_links_token_format CHECK (token ~ '^[0-9a-f]{32}$'),
  CONSTRAINT guest_exam_links_kind_check CHECK (kind IN ('teacher', 'self')),
  CONSTRAINT guest_exam_links_label_length
    CHECK (student_label IS NULL OR char_length(student_label) BETWEEN 1 AND 120),
  CONSTRAINT guest_exam_links_name_length
    CHECK (guest_name IS NULL OR char_length(guest_name) BETWEEN 1 AND 120),
  CONSTRAINT guest_exam_links_teacher_expiry
    CHECK (kind <> 'teacher' OR expires_at IS NOT NULL)
);

COMMENT ON TABLE public.guest_exam_links IS
  'Link làm bài cho khách (không cần tài khoản). token (uuid ngẫu nhiên, 122 bit) là quyền truy cập: ai có link xem được kết quả sau khi nộp. Ghi chỉ qua RPC; chỉ admin đọc trực tiếp. Xem 20261213_guest_exam_links.sql.';

CREATE INDEX IF NOT EXISTS guest_exam_links_exam_idx
  ON public.guest_exam_links (exam_id, created_at DESC);
CREATE INDEX IF NOT EXISTS guest_exam_links_bound_user_idx
  ON public.guest_exam_links (bound_user_id)
  WHERE bound_user_id IS NOT NULL;

ALTER TABLE public.guest_exam_links ENABLE ROW LEVEL SECURITY;

-- Bẫy default privileges (AGENTS.md): thu hết trước rồi mới cấp đúng tập cần.
REVOKE ALL ON TABLE public.guest_exam_links FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.guest_exam_links TO authenticated;

DROP POLICY IF EXISTS guest_exam_links_admin_read ON public.guest_exam_links;
CREATE POLICY guest_exam_links_admin_read
  ON public.guest_exam_links FOR SELECT TO authenticated
  USING (public.is_system_admin());

-- ---------------------------------------------------------------------------
-- 3. Bảng guest_ai_usage: hạn mức chấm AI cho khách tự vào
-- ---------------------------------------------------------------------------
-- Một dòng = một bài làm của khách đã được cấp lượt dùng AI (OCR ảnh + chấm
-- tự luận). Chỉ hàm guest_ai_claim_slot ghi; không vai trò client nào đọc.
CREATE TABLE IF NOT EXISTS public.guest_ai_usage (
  attempt_id text PRIMARY KEY REFERENCES public.exam_attempts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  ip_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT guest_ai_usage_ip_hash_format CHECK (ip_hash ~ '^[0-9a-f]{64}$')
);

COMMENT ON TABLE public.guest_ai_usage IS
  'Lượt dùng AI của khách tự vào đề Công khai, một dòng mỗi bài làm. ip_hash là HMAC, không lưu IP. Chỉ guest_ai_claim_slot ghi. Xem 20261213_guest_exam_links.sql.';

CREATE INDEX IF NOT EXISTS guest_ai_usage_user_idx ON public.guest_ai_usage (user_id);
CREATE INDEX IF NOT EXISTS guest_ai_usage_ip_idx ON public.guest_ai_usage (ip_hash, created_at);
CREATE INDEX IF NOT EXISTS guest_ai_usage_created_idx ON public.guest_ai_usage (created_at);

ALTER TABLE public.guest_ai_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.guest_ai_usage FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Hàm phụ
-- ---------------------------------------------------------------------------
-- Phiên hiện tại có phải anonymous sign-in không. Đọc claim của JWT do
-- Supabase Auth ký, client không sửa được.
CREATE OR REPLACE FUNCTION public.current_session_is_anonymous()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE((auth.jwt() ->> 'is_anonymous')::boolean, false);
$$;

-- Link của khách cho phép người gọi làm bài này (kể cả đề Riêng).
-- Chỉ đúng người đã nhận link, và link chưa bị thu hồi.
CREATE OR REPLACE FUNCTION public.guest_link_grants_attempt(p_attempt_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.guest_exam_links link
    WHERE link.attempt_id = p_attempt_id
      AND link.bound_user_id = auth.uid()
      AND link.revoked_at IS NULL
  );
$$;

-- Tạo hoặc cập nhật hồ sơ khách cho phiên ẩn danh hiện tại. Trả tên đã chuẩn
-- hoá. Trigger hồ sơ tự gán role student, gói basic, is_guest từ JWT.
CREATE OR REPLACE FUNCTION public.ensure_guest_profile_internal(p_name text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name text := btrim(regexp_replace(COALESCE(p_name, ''), '\s+', ' ', 'g'));
  v_profile record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_name) < 2 OR char_length(v_name) > 80 THEN
    RAISE EXCEPTION 'INVALID_GUEST_NAME';
  END IF;

  SELECT p.id, p.role, p.is_guest
  INTO v_profile
  FROM public.profiles p
  WHERE p.id = auth.uid();

  IF v_profile.id IS NULL THEN
    INSERT INTO public.profiles (id, full_name, role)
    VALUES (auth.uid(), v_name, 'student');
  ELSIF v_profile.role IS DISTINCT FROM 'student' OR NOT v_profile.is_guest THEN
    RAISE EXCEPTION 'GUEST_SESSION_REQUIRED' USING ERRCODE = '42501';
  ELSE
    UPDATE public.profiles SET full_name = v_name WHERE id = auth.uid();
  END IF;

  RETURN v_name;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Định nghĩa lại bốn hàm (nguyên văn + chỗ "20261213")
-- ---------------------------------------------------------------------------
-- protect_profile_security_fields: bản 20260722_runtime_security_hardening.sql, đổi 2 chỗ.
CREATE OR REPLACE FUNCTION public.protect_profile_security_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT profile.role
  INTO v_actor_role
  FROM public.profiles profile
  WHERE profile.id = auth.uid();

  IF TG_OP = 'INSERT' THEN
    IF v_actor_role = 'admin' THEN
      RETURN NEW;
    END IF;
    IF NEW.id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'PROFILE_INSERT_FORBIDDEN' USING ERRCODE = '42501';
    END IF;
    NEW.role := 'student';
    NEW.access_tier := 'basic';
    -- 20261213: cờ khách lấy từ JWT, không tin giá trị client gửi.
    NEW.is_guest := public.current_session_is_anonymous();
    NEW.class_id := NULL;
    SELECT auth_user.email INTO NEW.email
    FROM auth.users auth_user
    WHERE auth_user.id = auth.uid();
    NEW.must_change_password := false;
    NEW.source_enrollment_id := NULL;
    NEW.created_at := now();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF v_actor_role = 'admin' THEN
    NEW.updated_at := now();
    RETURN NEW;
  END IF;
  IF OLD.id IS DISTINCT FROM auth.uid() OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'PROFILE_UPDATE_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.access_tier IS DISTINCT FROM OLD.access_tier
     OR NEW.class_id IS DISTINCT FROM OLD.class_id
     OR NEW.grade IS DISTINCT FROM OLD.grade
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.source_enrollment_id IS DISTINCT FROM OLD.source_enrollment_id
     OR NEW.must_change_password IS DISTINCT FROM OLD.must_change_password
     OR NEW.is_guest IS DISTINCT FROM OLD.is_guest THEN
    RAISE EXCEPTION 'PROFILE_SECURITY_FIELD_UPDATE_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- get_simulation_leaderboard: bản 20260722_runtime_security_hardening.sql, đổi 1 chỗ.
CREATE OR REPLACE FUNCTION public.get_simulation_leaderboard(
  p_exam_id text DEFAULT NULL,
  p_since timestamptz DEFAULT NULL
)
RETURNS TABLE (
  student_key text,
  student_name text,
  avg_score numeric,
  total_attempts bigint,
  best_score numeric,
  is_current_user boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT profile.role, profile.class_id
  INTO v_actor
  FROM public.profiles profile
  WHERE profile.id = auth.uid();

  IF v_actor.role IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF v_actor.role = 'student'
     AND NOT public.student_has_feature('simulation') THEN
    RAISE EXCEPTION 'FEATURE_NOT_AVAILABLE' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    md5(ea.student_id::text) AS student_key,
    COALESCE(NULLIF(btrim(p.full_name), ''), 'Học sinh') AS student_name,
    AVG(ea.score)::numeric AS avg_score,
    COUNT(*)::bigint AS total_attempts,
    MAX(ea.score)::numeric AS best_score,
    bool_or(ea.student_id = auth.uid()) AS is_current_user
  FROM public.exam_attempts ea
  JOIN public.exams e ON e.id = ea.exam_id
  JOIN public.profiles p ON p.id = ea.student_id
  WHERE e.exam_mode = 'simulation'
    AND COALESCE(e.is_published, false)
    AND ea.status IN ('submitted', 'graded')
    AND ea.grading_status = 'completed'
    AND COALESCE(e.show_results_immediately, false)
    AND ea.score IS NOT NULL
    -- 20261213: bài của khách không vào bảng xếp hạng.
    AND NOT p.is_guest
    AND (p_exam_id IS NULL OR ea.exam_id = p_exam_id)
    AND (p_since IS NULL OR ea.created_at >= p_since)
    AND (
      v_actor.role = 'admin'
      OR (
        v_actor.role = 'teacher'
        AND public.can_manage_exam(e.id)
      )
      OR (
        v_actor.role = 'student'
        AND (e.class_id IS NULL OR e.class_id IS NOT DISTINCT FROM v_actor.class_id)
        AND p.class_id IS NOT DISTINCT FROM v_actor.class_id
      )
    )
  GROUP BY ea.student_id, p.full_name;
END;
$$;

-- protect_student_exam_attempt_writes: bản 20261210_exam_public_private.sql, đổi 1 chỗ.
CREATE OR REPLACE FUNCTION public.protect_student_exam_attempt_writes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role text;
  v_exam_mode text;
  v_is_public boolean;
BEGIN
  IF auth.uid() IS NOT NULL
     AND TG_OP = 'UPDATE'
     AND OLD.student_id = auth.uid()
     AND OLD.status = 'in_progress'
     AND NEW.status IN ('submitted', 'graded') THEN
    SELECT exam.exam_mode, exam.is_public
    INTO v_exam_mode, v_is_public
    FROM public.exams exam
    WHERE exam.id = OLD.exam_id;
    -- 20261210: đề thi thử/ôn tập theo công khai/riêng; chế độ khác (dữ liệu cũ) giữ cổng gói.
    IF v_exam_mode IN ('simulation', 'practice') THEN
      -- 20261213: khách làm qua link của giáo viên nộp được cả đề Riêng.
      IF NOT public.student_can_open_exam(v_is_public)
         AND NOT public.guest_link_grants_attempt(OLD.id) THEN
        RAISE EXCEPTION 'EXAM_PRIVATE' USING ERRCODE = '42501';
      END IF;
    ELSIF NOT public.student_has_feature(v_exam_mode) THEN
      RAISE EXCEPTION 'FEATURE_NOT_AVAILABLE' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF auth.uid() IS NULL OR current_setting('app.exam_grading_trusted', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  SELECT p.role INTO v_role
  FROM public.profiles p
  WHERE p.id = auth.uid();

  IF v_role <> 'student' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.student_id IS DISTINCT FROM auth.uid()
       OR NEW.status <> 'in_progress'
       OR NEW.submit_time IS NOT NULL
       OR NEW.score IS NOT NULL
       OR COALESCE(NEW.total_questions, 0) <> 0
       OR COALESCE(NEW.correct_answers, 0) <> 0
       OR NEW.grading_status <> 'not_required'
       OR COALESCE(NEW.objective_points, 0) <> 0
       OR COALESCE(NEW.essay_points, 0) <> 0
       OR COALESCE(NEW.earned_points, 0) <> 0
       OR COALESCE(NEW.max_points, 0) <> 0
       OR COALESCE(NEW.pending_grading_count, 0) <> 0
       OR NEW.submission_hash IS NOT NULL
       OR NEW.graded_at IS NOT NULL THEN
      RAISE EXCEPTION 'DIRECT_ATTEMPT_INSERT_FORBIDDEN' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'DIRECT_ATTEMPT_DELETE_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF NEW.exam_id IS DISTINCT FROM OLD.exam_id
     OR NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.start_time IS DISTINCT FROM OLD.start_time
     OR NEW.submit_time IS DISTINCT FROM OLD.submit_time
     OR NEW.time_spent IS DISTINCT FROM OLD.time_spent
     OR NEW.attempt_number IS DISTINCT FROM OLD.attempt_number
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.score IS DISTINCT FROM OLD.score
     OR NEW.total_questions IS DISTINCT FROM OLD.total_questions
     OR NEW.correct_answers IS DISTINCT FROM OLD.correct_answers
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.ip_address IS DISTINCT FROM OLD.ip_address
     OR NEW.user_agent IS DISTINCT FROM OLD.user_agent
     OR NEW.tab_switches IS DISTINCT FROM OLD.tab_switches
     OR NEW.dev_tools_opened IS DISTINCT FROM OLD.dev_tools_opened
     OR NEW.suspicious_activities IS DISTINCT FROM OLD.suspicious_activities
     OR NEW.is_flagged IS DISTINCT FROM OLD.is_flagged
     OR NEW.flag_reason IS DISTINCT FROM OLD.flag_reason
     OR NEW.grading_status IS DISTINCT FROM OLD.grading_status
     OR NEW.objective_points IS DISTINCT FROM OLD.objective_points
     OR NEW.essay_points IS DISTINCT FROM OLD.essay_points
     OR NEW.earned_points IS DISTINCT FROM OLD.earned_points
     OR NEW.max_points IS DISTINCT FROM OLD.max_points
     OR NEW.pending_grading_count IS DISTINCT FROM OLD.pending_grading_count
     OR NEW.submission_hash IS DISTINCT FROM OLD.submission_hash
     OR NEW.graded_at IS DISTINCT FROM OLD.graded_at THEN
    RAISE EXCEPTION 'CLIENT_ATTEMPT_GRADING_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- exam_attempt_bundle_internal: thân get_exam_attempt_questions bản 20261210,
-- bỏ bốn cổng người gọi (giữ ATTEMPT_NOT_FOUND). KHÔNG biết người gọi là ai:
-- chỉ hàm khác gọi, mọi vai trò client bị thu quyền ở mục 7.
CREATE OR REPLACE FUNCTION public.exam_attempt_bundle_internal(p_attempt_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_attempt record;
  v_result_released boolean;
  v_reveal boolean;
  v_questions jsonb;
  v_student_answers jsonb;
BEGIN
  SELECT
    ea.id,
    ea.exam_id,
    ea.student_id,
    ea.status,
    ea.grading_status,
    e.title,
    e.duration,
    e.subject,
    e.exam_mode,
    e.is_public,
    e.allow_review,
    e.show_results_immediately,
    ea.total_questions,
    ea.correct_answers,
    ea.score,
    ea.pending_grading_count,
    ea.objective_points,
    ea.essay_points,
    ea.earned_points,
    ea.max_points,
    ea.start_time,
    ea.submit_time
  INTO v_attempt
  FROM public.exam_attempts ea
  JOIN public.exams e ON e.id = ea.exam_id
  WHERE ea.id = p_attempt_id;

  IF v_attempt.id IS NULL THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_FOUND';
  END IF;

  v_result_released := v_attempt.status IN ('submitted', 'graded')
    AND (
      v_attempt.exam_mode = 'practice'
      OR (
        v_attempt.exam_mode = 'simulation'
        AND v_attempt.grading_status = 'completed'
        AND COALESCE(v_attempt.show_results_immediately, false)
      )
    );
  v_reveal := v_result_released
    AND (
      v_attempt.exam_mode = 'practice'
      OR COALESCE(v_attempt.allow_review, false)
    );

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'content', q.content,
        'question_type', q.question_type,
        'part_number', eq.part_number,
        'order_in_part', eq.order_in_part,
        'tikz_image_url', q.tikz_image_url,
        'explanation', CASE WHEN v_reveal THEN q.explanation ELSE NULL END,
        'solution', CASE WHEN v_reveal THEN q.solution ELSE NULL END,
        'answers', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', a.id,
              'question_id', a.question_id,
              'content', a.content,
              'is_correct', CASE WHEN v_reveal THEN a.is_correct ELSE false END,
              'order_index', a.order_index
            )
            ORDER BY a.order_index, a.id
          )
          FROM public.answers a
          WHERE a.question_id = q.id
            AND (
              v_reveal
              OR q.question_type IN ('multiple_choice', 'true_false')
            )
        ), '[]'::jsonb)
      )
      ORDER BY eq.part_number, eq.order_in_part, eq.id
    ),
    '[]'::jsonb
  )
  INTO v_questions
  FROM public.exam_questions eq
  JOIN public.questions q ON q.id = eq.question_id
  WHERE eq.exam_id = v_attempt.exam_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', sa.id,
      'question_id', sa.question_id,
      'selected_answer', sa.selected_answer,
      'selected_answers', sa.selected_answers,
      'text_answer', sa.text_answer,
      'is_correct', CASE WHEN v_reveal THEN sa.is_correct ELSE NULL END,
      'score', CASE WHEN v_reveal THEN sa.score ELSE NULL END,
      'max_score', CASE WHEN v_reveal THEN sa.max_score ELSE NULL END,
      'grading_status', sa.grading_status,
      'grading_feedback', CASE WHEN v_reveal THEN sa.grading_feedback ELSE NULL END,
      'grading_confidence', CASE WHEN v_reveal THEN sa.grading_confidence ELSE NULL END,
      'grading_rubric_version', CASE WHEN v_reveal THEN sa.grading_rubric_version ELSE NULL END,
      'answer_hash', NULL
    ) ORDER BY sa.answered_at, sa.id
  ), '[]'::jsonb)
  INTO v_student_answers
  FROM public.student_answers sa
  WHERE sa.attempt_id = v_attempt.id;

  RETURN jsonb_build_object(
    'exam', jsonb_build_object(
      'id', v_attempt.exam_id,
      'title', v_attempt.title,
      'duration', v_attempt.duration,
      'subject', v_attempt.subject,
      'exam_mode', v_attempt.exam_mode
    ),
    'attempt', jsonb_build_object(
      'id', v_attempt.id,
      'status', v_attempt.status,
      'grading_status', v_attempt.grading_status,
      'total_questions', CASE WHEN v_result_released THEN v_attempt.total_questions ELSE NULL END,
      'correct_answers', CASE WHEN v_result_released THEN v_attempt.correct_answers ELSE NULL END,
      'score', CASE WHEN v_result_released THEN v_attempt.score ELSE NULL END,
      'pending_grading_count', v_attempt.pending_grading_count,
      'objective_points', CASE WHEN v_result_released THEN v_attempt.objective_points ELSE NULL END,
      'essay_points', CASE WHEN v_result_released THEN v_attempt.essay_points ELSE NULL END,
      'earned_points', CASE WHEN v_result_released THEN v_attempt.earned_points ELSE NULL END,
      'max_points', CASE WHEN v_result_released THEN v_attempt.max_points ELSE NULL END,
      'start_time', v_attempt.start_time,
      'submit_time', v_attempt.submit_time,
      'result_released', v_result_released,
      'answer_key_revealed', v_reveal
    ),
    'questions', v_questions,
    'student_answers', v_student_answers
  );
END;
$$;

-- get_exam_attempt_questions: giữ nguyên các cổng của bản 20261210, thêm nhánh
-- link của khách, phần dựng dữ liệu gọi exam_attempt_bundle_internal.
CREATE OR REPLACE FUNCTION public.get_exam_attempt_questions(p_attempt_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_attempt record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT
    ea.id,
    ea.student_id,
    ea.status,
    e.exam_mode,
    e.is_public
  INTO v_attempt
  FROM public.exam_attempts ea
  JOIN public.exams e ON e.id = ea.exam_id
  WHERE ea.id = p_attempt_id;

  IF v_attempt.id IS NULL THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_FOUND';
  END IF;
  IF v_attempt.student_id <> auth.uid() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF v_attempt.exam_mode NOT IN ('simulation', 'practice') THEN
    RAISE EXCEPTION 'UNSUPPORTED_EXAM_MODE';
  END IF;
  -- 20261213: khách làm qua link của giáo viên mở được cả đề Riêng.
  IF v_attempt.status = 'in_progress'
     AND NOT public.student_can_open_exam(v_attempt.is_public)
     AND NOT public.guest_link_grants_attempt(v_attempt.id) THEN
    RAISE EXCEPTION 'EXAM_PRIVATE' USING ERRCODE = '42501';
  END IF;

  RETURN public.exam_attempt_bundle_internal(v_attempt.id);
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. RPC
-- ---------------------------------------------------------------------------
-- Admin tạo link cho một học sinh. Chỉ đề thi thử đã xuất bản; Công khai hay
-- Riêng đều được (giáo viên tự quản lý việc gửi link).
CREATE OR REPLACE FUNCTION public.create_guest_exam_link(
  p_exam_id text,
  p_student_label text DEFAULT NULL,
  p_valid_days integer DEFAULT 7
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_exam record;
  v_label text;
  v_link record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_system_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_valid_days IS NULL OR p_valid_days < 1 OR p_valid_days > 60 THEN
    RAISE EXCEPTION 'INVALID_VALID_DAYS';
  END IF;

  v_label := NULLIF(btrim(regexp_replace(COALESCE(p_student_label, ''), '\s+', ' ', 'g')), '');
  IF v_label IS NOT NULL AND char_length(v_label) > 120 THEN
    RAISE EXCEPTION 'INVALID_STUDENT_LABEL';
  END IF;

  SELECT e.id, e.exam_mode, e.is_published
  INTO v_exam
  FROM public.exams e
  WHERE e.id = p_exam_id;

  IF v_exam.id IS NULL THEN
    RAISE EXCEPTION 'EXAM_NOT_FOUND';
  END IF;
  IF v_exam.exam_mode IS DISTINCT FROM 'simulation' THEN
    RAISE EXCEPTION 'UNSUPPORTED_EXAM_MODE';
  END IF;
  IF NOT COALESCE(v_exam.is_published, false) THEN
    RAISE EXCEPTION 'EXAM_NOT_PUBLISHED';
  END IF;

  INSERT INTO public.guest_exam_links (
    token, exam_id, kind, created_by, student_label, expires_at
  ) VALUES (
    replace(gen_random_uuid()::text, '-', ''),
    p_exam_id,
    'teacher',
    auth.uid(),
    v_label,
    now() + make_interval(days => p_valid_days)
  )
  RETURNING id, token, expires_at INTO v_link;

  RETURN jsonb_build_object(
    'id', v_link.id,
    'token', v_link.token,
    'expires_at', v_link.expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_guest_exam_link(p_link_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_system_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  UPDATE public.guest_exam_links
  SET revoked_at = now()
  WHERE id = p_link_id
    AND revoked_at IS NULL;

  RETURN FOUND;
END;
$$;

-- Trạng thái link, cho trang /l/[token]. Gọi được khi chưa đăng nhập.
-- KHÔNG trả câu hỏi hay bài làm; mã bài làm chỉ trả cho chính người đã nhận.
CREATE OR REPLACE FUNCTION public.get_guest_link_state(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_link record;
  v_state text;
  v_is_owner boolean;
  v_question_count integer;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{32}$' THEN
    RETURN jsonb_build_object('state', 'not_found');
  END IF;

  SELECT
    link.id,
    link.kind,
    link.exam_id,
    link.student_label,
    link.guest_name,
    link.bound_user_id,
    link.attempt_id,
    link.expires_at,
    link.revoked_at,
    exam.title,
    exam.duration,
    exam.subject,
    attempt.status AS attempt_status,
    attempt.submit_time
  INTO v_link
  FROM public.guest_exam_links link
  JOIN public.exams exam ON exam.id = link.exam_id
  LEFT JOIN public.exam_attempts attempt ON attempt.id = link.attempt_id
  WHERE link.token = p_token;

  IF v_link.id IS NULL THEN
    RETURN jsonb_build_object('state', 'not_found');
  END IF;

  v_is_owner := auth.uid() IS NOT NULL AND v_link.bound_user_id = auth.uid();

  v_state := CASE
    WHEN v_link.revoked_at IS NOT NULL THEN 'revoked'
    WHEN v_link.attempt_id IS NULL AND v_link.kind = 'self' THEN 'closed'
    WHEN v_link.attempt_id IS NULL
         AND v_link.bound_user_id IS NULL
         AND v_link.expires_at <= now() THEN 'expired'
    WHEN v_link.attempt_id IS NULL THEN 'unused'
    WHEN v_link.attempt_status = 'in_progress' THEN 'in_progress'
    WHEN v_link.attempt_status IN ('submitted', 'graded')
         AND v_link.kind = 'self'
         AND COALESCE(v_link.submit_time, now()) < now() - interval '3 days' THEN 'view_expired'
    WHEN v_link.attempt_status IN ('submitted', 'graded') THEN 'submitted'
    ELSE 'closed'
  END;

  SELECT COUNT(*)::integer
  INTO v_question_count
  FROM public.exam_questions eq
  WHERE eq.exam_id = v_link.exam_id;

  RETURN jsonb_build_object(
    'state', v_state,
    'kind', v_link.kind,
    'exam', jsonb_build_object(
      'id', v_link.exam_id,
      'title', v_link.title,
      'duration', v_link.duration,
      'subject', v_link.subject,
      'question_count', v_question_count
    ),
    'student_label', v_link.student_label,
    'guest_name', v_link.guest_name,
    'is_owner', v_is_owner,
    'attempt_id', CASE WHEN v_is_owner THEN v_link.attempt_id ELSE NULL END,
    'expires_at', CASE WHEN v_link.attempt_id IS NULL THEN v_link.expires_at ELSE NULL END,
    'view_expires_at', CASE
      WHEN v_link.kind = 'self' AND v_link.submit_time IS NOT NULL
        THEN v_link.submit_time + interval '3 days'
      ELSE NULL
    END
  );
END;
$$;

-- Khách nhận link của giáo viên: tạo hồ sơ khách, gắn link vào phiên ẩn danh
-- này, tạo bài làm. Gọi lại từ chính phiên đó trả bài đang có.
CREATE OR REPLACE FUNCTION public.claim_guest_link(p_token text, p_name text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_link public.guest_exam_links%ROWTYPE;
  v_name text;
  v_exam record;
  v_next_attempt integer;
  v_attempt_id text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;
  -- Rạch ròi: link luôn là khách. Tài khoản thật phải đăng xuất trước.
  IF NOT public.current_session_is_anonymous() THEN
    RAISE EXCEPTION 'GUEST_SESSION_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{32}$' THEN
    RAISE EXCEPTION 'LINK_NOT_FOUND';
  END IF;

  SELECT * INTO v_link
  FROM public.guest_exam_links
  WHERE token = p_token
  FOR UPDATE;

  IF v_link.id IS NULL THEN
    RAISE EXCEPTION 'LINK_NOT_FOUND';
  END IF;
  IF v_link.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'LINK_REVOKED' USING ERRCODE = '42501';
  END IF;
  IF v_link.bound_user_id IS NOT NULL AND v_link.bound_user_id <> v_user_id THEN
    RAISE EXCEPTION 'LINK_IN_USE' USING ERRCODE = '42501';
  END IF;
  IF v_link.attempt_id IS NOT NULL THEN
    RETURN jsonb_build_object('attempt_id', v_link.attempt_id, 'created', false);
  END IF;
  IF v_link.kind <> 'teacher' THEN
    RAISE EXCEPTION 'LINK_NOT_CLAIMABLE' USING ERRCODE = '42501';
  END IF;
  IF v_link.bound_user_id IS NULL AND v_link.expires_at <= now() THEN
    RAISE EXCEPTION 'LINK_EXPIRED' USING ERRCODE = '42501';
  END IF;

  v_name := public.ensure_guest_profile_internal(p_name);

  SELECT e.id, e.exam_mode, e.is_published, e.start_time, e.end_time
  INTO v_exam
  FROM public.exams e
  WHERE e.id = v_link.exam_id;

  IF v_exam.id IS NULL OR NOT COALESCE(v_exam.is_published, false) THEN
    RAISE EXCEPTION 'EXAM_NOT_AVAILABLE' USING ERRCODE = '42501';
  END IF;
  IF v_exam.exam_mode IS DISTINCT FROM 'simulation' THEN
    RAISE EXCEPTION 'UNSUPPORTED_EXAM_MODE';
  END IF;
  IF v_exam.start_time IS NOT NULL AND now() < v_exam.start_time THEN
    RAISE EXCEPTION 'EXAM_NOT_STARTED' USING ERRCODE = '42501';
  END IF;
  IF v_exam.end_time IS NOT NULL AND now() > v_exam.end_time THEN
    RAISE EXCEPTION 'EXAM_ENDED' USING ERRCODE = '42501';
  END IF;

  -- Cùng khoá với start_exam_attempt để attempt_number không trùng.
  PERFORM pg_advisory_xact_lock(hashtext(v_link.exam_id), hashtext(v_user_id::text));

  SELECT COALESCE(MAX(ea.attempt_number), 0) + 1
  INTO v_next_attempt
  FROM public.exam_attempts ea
  WHERE ea.exam_id = v_link.exam_id
    AND ea.student_id = v_user_id;

  -- Trigger trg_protect_student_exam_attempt_writes vẫn kiểm dòng này như
  -- mọi học sinh: đúng chủ, in_progress, điểm rỗng.
  INSERT INTO public.exam_attempts (
    exam_id, student_id, attempt_number, start_time, status
  ) VALUES (
    v_link.exam_id, v_user_id, v_next_attempt, now(), 'in_progress'
  )
  RETURNING id INTO v_attempt_id;

  UPDATE public.guest_exam_links
  SET bound_user_id = v_user_id,
      attempt_id = v_attempt_id,
      guest_name = v_name,
      claimed_at = now()
  WHERE id = v_link.id;

  RETURN jsonb_build_object('attempt_id', v_attempt_id, 'created', true);
END;
$$;

-- Khách tự vào một đề Công khai: đi đúng start_exam_attempt của học sinh
-- (giới hạn lượt, khung giờ), rồi gắn một link 'self' cho bài làm đó.
CREATE OR REPLACE FUNCTION public.start_self_guest_attempt(p_exam_id text, p_name text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_exam record;
  v_name text;
  v_started jsonb;
  v_attempt_id text;
  v_token text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;
  IF NOT public.current_session_is_anonymous() THEN
    RAISE EXCEPTION 'GUEST_SESSION_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT e.id, e.exam_mode, e.is_published, e.is_public, e.class_id
  INTO v_exam
  FROM public.exams e
  WHERE e.id = p_exam_id;

  IF v_exam.id IS NULL
     OR NOT COALESCE(v_exam.is_published, false)
     OR NOT v_exam.is_public
     OR v_exam.exam_mode IS DISTINCT FROM 'simulation'
     OR v_exam.class_id IS NOT NULL THEN
    RAISE EXCEPTION 'EXAM_NOT_AVAILABLE' USING ERRCODE = '42501';
  END IF;

  v_name := public.ensure_guest_profile_internal(p_name);
  v_started := public.start_exam_attempt(p_exam_id);
  v_attempt_id := v_started ->> 'attempt_id';

  SELECT link.token INTO v_token
  FROM public.guest_exam_links link
  WHERE link.attempt_id = v_attempt_id;

  IF v_token IS NULL THEN
    v_token := replace(gen_random_uuid()::text, '-', '');
    INSERT INTO public.guest_exam_links (
      token, exam_id, kind, guest_name, bound_user_id, attempt_id, claimed_at
    ) VALUES (
      v_token, p_exam_id, 'self', v_name, v_user_id, v_attempt_id, now()
    );
  END IF;

  RETURN jsonb_build_object(
    'token', v_token,
    'attempt_id', v_attempt_id,
    'created', COALESCE((v_started ->> 'created')::boolean, false)
  );
END;
$$;

-- Kết quả xem bằng link: ai có token cũng gọi được, sau khi đã nộp.
-- Cùng dữ liệu và cùng luật công bố điểm/đáp án với get_exam_attempt_questions.
CREATE OR REPLACE FUNCTION public.get_guest_link_result(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_link record;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{32}$' THEN
    RAISE EXCEPTION 'LINK_NOT_FOUND';
  END IF;

  SELECT
    link.id,
    link.kind,
    link.attempt_id,
    link.revoked_at,
    link.guest_name,
    link.student_label,
    attempt.status AS attempt_status,
    attempt.submit_time
  INTO v_link
  FROM public.guest_exam_links link
  LEFT JOIN public.exam_attempts attempt ON attempt.id = link.attempt_id
  WHERE link.token = p_token;

  IF v_link.id IS NULL THEN
    RAISE EXCEPTION 'LINK_NOT_FOUND';
  END IF;
  IF v_link.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'LINK_REVOKED' USING ERRCODE = '42501';
  END IF;
  IF v_link.attempt_id IS NULL
     OR COALESCE(v_link.attempt_status, '') NOT IN ('submitted', 'graded') THEN
    RAISE EXCEPTION 'RESULT_NOT_READY';
  END IF;
  IF v_link.kind = 'self'
     AND COALESCE(v_link.submit_time, now()) < now() - interval '3 days' THEN
    RAISE EXCEPTION 'VIEW_EXPIRED' USING ERRCODE = '42501';
  END IF;

  RETURN public.exam_attempt_bundle_internal(v_link.attempt_id)
    || jsonb_build_object(
      'guest', jsonb_build_object(
        'name', v_link.guest_name,
        'label', v_link.student_label,
        'kind', v_link.kind
      )
    );
END;
$$;

-- Cấp lượt AI cho một bài làm của khách. Chỉ server (service_role) gọi.
-- Một bài đã có lượt thì gọi lại không tốn thêm. Khoá advisory để các yêu cầu
-- đồng thời không cùng vượt ngưỡng.
-- Trả: GRANTED | ALREADY_GRANTED | NOT_GUEST | TEACHER_LINK (được dùng AI)
--      USER_LIMIT | IP_LIMIT | GLOBAL_LIMIT | ATTEMPT_NOT_FOUND (không được)
CREATE OR REPLACE FUNCTION public.guest_ai_claim_slot(
  p_attempt_id text,
  p_ip_hash text,
  p_max_per_user integer,
  p_max_per_ip integer,
  p_max_global integer
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_attempt record;
  v_kind text;
  v_count integer;
BEGIN
  IF p_ip_hash IS NULL OR p_ip_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_IP_HASH';
  END IF;
  IF p_max_per_user IS NULL OR p_max_per_user < 0
     OR p_max_per_ip IS NULL OR p_max_per_ip < 0
     OR p_max_global IS NULL OR p_max_global < 0 THEN
    RAISE EXCEPTION 'INVALID_LIMITS';
  END IF;

  SELECT attempt.id, attempt.student_id, profile.is_guest
  INTO v_attempt
  FROM public.exam_attempts attempt
  JOIN public.profiles profile ON profile.id = attempt.student_id
  WHERE attempt.id = p_attempt_id;

  IF v_attempt.id IS NULL THEN
    RETURN 'ATTEMPT_NOT_FOUND';
  END IF;
  IF NOT v_attempt.is_guest THEN
    RETURN 'NOT_GUEST';
  END IF;

  -- Link của giáo viên: giáo viên đã chủ động tạo, không tính hạn mức khách.
  SELECT link.kind INTO v_kind
  FROM public.guest_exam_links link
  WHERE link.attempt_id = p_attempt_id;
  IF v_kind = 'teacher' THEN
    RETURN 'TEACHER_LINK';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('public.guest_ai_usage'));

  IF EXISTS (
    SELECT 1 FROM public.guest_ai_usage usage WHERE usage.attempt_id = p_attempt_id
  ) THEN
    RETURN 'ALREADY_GRANTED';
  END IF;

  SELECT COUNT(*)::integer INTO v_count
  FROM public.guest_ai_usage usage
  WHERE usage.user_id = v_attempt.student_id;
  IF v_count >= p_max_per_user THEN
    RETURN 'USER_LIMIT';
  END IF;

  SELECT COUNT(*)::integer INTO v_count
  FROM public.guest_ai_usage usage
  WHERE usage.ip_hash = p_ip_hash
    AND usage.created_at > now() - interval '24 hours';
  IF v_count >= p_max_per_ip THEN
    RETURN 'IP_LIMIT';
  END IF;

  SELECT COUNT(*)::integer INTO v_count
  FROM public.guest_ai_usage usage
  WHERE usage.created_at > now() - interval '24 hours';
  IF v_count >= p_max_global THEN
    RETURN 'GLOBAL_LIMIT';
  END IF;

  INSERT INTO public.guest_ai_usage (attempt_id, user_id, ip_hash)
  VALUES (p_attempt_id, v_attempt.student_id, p_ip_hash);
  RETURN 'GRANTED';
END;
$$;

-- Ảnh bài làm của khách quá 3 ngày, trừ bài nộp qua link giáo viên (giữ theo
-- TTL chung). Chỉ route dọn ảnh (service_role) gọi.
CREATE OR REPLACE FUNCTION public.guest_uploads_due_for_purge(p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, storage_path text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT upload.id, upload.storage_path
  FROM public.essay_answer_uploads upload
  JOIN public.exam_attempts attempt ON attempt.id = upload.attempt_id
  JOIN public.profiles profile ON profile.id = attempt.student_id
  WHERE profile.is_guest
    AND upload.purged_at IS NULL
    AND upload.created_at < now() - interval '3 days'
    AND NOT EXISTS (
      SELECT 1
      FROM public.guest_exam_links link
      WHERE link.attempt_id = upload.attempt_id
        AND link.kind = 'teacher'
    )
  ORDER BY upload.created_at
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
$$;

-- ---------------------------------------------------------------------------
-- 7. Quyền gọi hàm
-- ---------------------------------------------------------------------------
-- Thu hết trước (default privileges cấp EXECUTE cho mọi vai trò), rồi cấp đúng.
REVOKE ALL ON FUNCTION public.current_session_is_anonymous() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.ensure_guest_profile_internal(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.exam_attempt_bundle_internal(text) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.guest_link_grants_attempt(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_link_grants_attempt(text) TO authenticated;

REVOKE ALL ON FUNCTION public.create_guest_exam_link(text, text, integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_guest_exam_link(text, text, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.revoke_guest_exam_link(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.revoke_guest_exam_link(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_guest_link_state(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_guest_link_state(text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.claim_guest_link(text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_guest_link(text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.start_self_guest_attempt(text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.start_self_guest_attempt(text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.get_guest_link_result(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_guest_link_result(text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.guest_ai_claim_slot(text, text, integer, integer, integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_ai_claim_slot(text, text, integer, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.guest_uploads_due_for_purge(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_uploads_due_for_purge(integer) TO service_role;

-- ---------------------------------------------------------------------------
-- 8. Tự kiểm trước COMMIT. Raise là rollback trọn vẹn, chạy lại được.
-- ---------------------------------------------------------------------------
DO $self_check$
DECLARE
  v_row record;
  v_md5 text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'is_guest' AND data_type = 'boolean'
      AND is_nullable = 'NO' AND column_default = 'false'
  ) THEN
    RAISE EXCEPTION 'TU_KIEM: profiles.is_guest sai';
  END IF;

  FOR v_row IN
    SELECT * FROM (VALUES
      ('public.protect_profile_security_fields()', '41b72d6e66573c03f6209bfb5330120b', '004a2448b74d34cd26e7e9910abeedf4'),
      ('public.get_simulation_leaderboard(text, timestamp with time zone)', 'e0bd7529bd63019268723881640c2d8c', '9c63342a2dcbb4a399fc84c4c410c582'),
      ('public.get_exam_attempt_questions(text)', 'a46ed66a2d4ffceb18a5bc5d000039ac', '7df3e40024bb43f3a61d083589ad0f3c'),
      ('public.protect_student_exam_attempt_writes()', '1637f3597a86b26c4123653a828fe3ed', '0b8d838c0ef113aa1689cf565438d25a'),
      ('public.exam_attempt_bundle_internal(text)', '', '91c6c9f5cf4309a6cdb2a9359d070dd1')
    ) AS t(chu_ky, md5_cu, md5_moi)
  LOOP
    SELECT md5(translate(p.prosrc, E' \t\r\n', ''))
    INTO v_md5
    FROM pg_proc p
    WHERE p.oid = to_regprocedure(v_row.chu_ky);
    IF v_md5 IS DISTINCT FROM v_row.md5_moi THEN
      RAISE EXCEPTION 'TU_KIEM: % chưa phải bản 20261213 (md5 %)', v_row.chu_ky, v_md5;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname IN ('guest_exam_links', 'guest_ai_usage')
      AND NOT c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'TU_KIEM: RLS chưa bật trên bảng khách';
  END IF;

  FOR v_row IN
    SELECT * FROM (VALUES
      ('public.current_session_is_anonymous()', false, false, false),
      ('public.ensure_guest_profile_internal(text)', false, false, false),
      ('public.exam_attempt_bundle_internal(text)', false, false, false),
      ('public.guest_link_grants_attempt(text)', false, true, false),
      ('public.create_guest_exam_link(text, text, integer)', false, true, false),
      ('public.revoke_guest_exam_link(uuid)', false, true, false),
      ('public.get_guest_link_state(text)', true, true, false),
      ('public.claim_guest_link(text, text)', false, true, false),
      ('public.start_self_guest_attempt(text, text)', false, true, false),
      ('public.get_guest_link_result(text)', true, true, false),
      ('public.guest_ai_claim_slot(text, text, integer, integer, integer)', false, false, true),
      ('public.guest_uploads_due_for_purge(integer)', false, false, true)
    ) AS t(chu_ky, anon_ok, auth_ok, service_ok)
  LOOP
    IF has_function_privilege('anon', v_row.chu_ky, 'EXECUTE') <> v_row.anon_ok
       OR has_function_privilege('authenticated', v_row.chu_ky, 'EXECUTE') <> v_row.auth_ok
       OR has_function_privilege('service_role', v_row.chu_ky, 'EXECUTE') <> v_row.service_ok THEN
      RAISE EXCEPTION 'TU_KIEM: quyền EXECUTE sai trên %', v_row.chu_ky;
    END IF;
  END LOOP;

  FOR v_row IN
    SELECT * FROM (VALUES
      ('public.guest_exam_links', 'anon', 'SELECT', false),
      ('public.guest_exam_links', 'authenticated', 'SELECT', true),
      ('public.guest_exam_links', 'authenticated', 'INSERT', false),
      ('public.guest_exam_links', 'authenticated', 'UPDATE', false),
      ('public.guest_exam_links', 'authenticated', 'DELETE', false),
      ('public.guest_exam_links', 'service_role', 'SELECT', false),
      ('public.guest_ai_usage', 'anon', 'SELECT', false),
      ('public.guest_ai_usage', 'authenticated', 'SELECT', false),
      ('public.guest_ai_usage', 'authenticated', 'INSERT', false),
      ('public.guest_ai_usage', 'service_role', 'SELECT', false),
      ('public.guest_ai_usage', 'service_role', 'INSERT', false)
    ) AS t(bang, vai_tro, quyen, ky_vong)
  LOOP
    IF has_table_privilege(v_row.vai_tro, v_row.bang, v_row.quyen) <> v_row.ky_vong THEN
      RAISE EXCEPTION 'TU_KIEM: % % trên % phải là %', v_row.vai_tro, v_row.quyen, v_row.bang, v_row.ky_vong;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'guest_exam_links'
      AND policyname = 'guest_exam_links_admin_read'
      AND cmd = 'SELECT' AND roles = ARRAY['authenticated']::name[]
  ) THEN
    RAISE EXCEPTION 'TU_KIEM: thiếu policy guest_exam_links_admin_read';
  END IF;
  IF (SELECT COUNT(*) FROM pg_policies
      WHERE schemaname = 'public' AND tablename IN ('guest_exam_links', 'guest_ai_usage')) <> 1 THEN
    RAISE EXCEPTION 'TU_KIEM: bảng khách có policy lạ';
  END IF;
END;
$self_check$;

COMMIT;
