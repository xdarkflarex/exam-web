-- 20261229_student_account_deletion_preflight.sql
--
-- Chạy TRƯỚC migration. Chỉ đọc. Bảng kết luận là câu lệnh CUỐI file.
--
-- Câu hỏi quan trọng nhất file này trả lời: CÒN KHOÁ NGOẠI NÀO TRỎ VÀO HỒ SƠ MÀ
-- HÀM XOÁ KHÔNG BIẾT? `database/SUPABASE_SCHEMA.sql` không ghi hành vi ON DELETE
-- của các bảng gốc, nên chỉ catalog của database đang chạy trả lời được.

-- ---------------------------------------------------------------------------
-- Ảnh chụp 1: mọi khoá ngoại trỏ vào profiles(id) và auth.users(id)
-- ---------------------------------------------------------------------------
--
-- `hanh_vi`: a = NO ACTION, r = RESTRICT, c = CASCADE, n = SET NULL, d = SET DEFAULT.
-- `ham_da_xu_ly` = true khi bảng có trong danh sách xoá tường minh của hàm.
--
-- CÁCH ĐỌC: dòng `a`/`r` mà `ham_da_xu_ly = false` là chỗ cần nhìn kỹ. Nếu cột đó
-- CÓ THỂ chứa id của một học sinh, hàm xoá sẽ raise `ACCOUNT_DELETE_BLOCKED` với
-- đúng học sinh đó (an toàn — không xoá gì — nhưng học sinh không xoá được tài
-- khoản). Cột chỉ giáo viên/admin mới có (`classes.teacher_id`,
-- `exams.created_by`, `essay_grading_reviews.reviewer_id`...) thì bỏ qua được:
-- hàm từ chối mọi vai trò khác `student` trước khi chạm vào chúng.

WITH handled(tbl) AS (
  VALUES
    ('question_feedbacks'), ('guest_exam_links'), ('lesson_practice_results'), ('anti_cheat_logs'), ('student_answers'),
    ('essay_answer_uploads'), ('exam_attempts'), ('homework_answer_uploads'),
    ('homework_attempts'), ('homework_assignment_recipients'), ('mastery_evidence'),
    ('knowledge_block_mastery'), ('theory_mastery_by_level'), ('theory_mastery'),
    ('exam_assignments'), ('question_bookmarks'), ('user_badges'), ('user_goals'),
    ('profiles')
)
SELECT
  'khoa_ngoai_tro_vao_nguoi_dung' AS muc,
  child.relname AS bang,
  constraint_row.conname AS rang_buoc,
  parent_ns.nspname || '.' || parent.relname AS tro_toi,
  constraint_row.confdeltype AS hanh_vi,
  EXISTS (SELECT 1 FROM handled WHERE handled.tbl = child.relname) AS ham_da_xu_ly
FROM pg_constraint constraint_row
JOIN pg_class child ON child.oid = constraint_row.conrelid
JOIN pg_class parent ON parent.oid = constraint_row.confrelid
JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
WHERE constraint_row.contype = 'f'
  AND (
    constraint_row.confrelid = 'public.profiles'::regclass
    OR constraint_row.confrelid = 'auth.users'::regclass
  )
ORDER BY ham_da_xu_ly, hanh_vi, bang;

-- ---------------------------------------------------------------------------
-- Ảnh chụp 2: các bảng trong danh sách xoá có thật và có đúng cột không
-- ---------------------------------------------------------------------------
--
-- Bảng chưa có thì hàm tự bỏ qua. Nhưng bảng CÓ mà thiếu cột thì hàm raise lúc
-- chạy — tức là mọi lần xoá tài khoản đều hỏng. Dòng `thieu_cot = true` phải sửa
-- danh sách trong migration trước khi nạp.

SELECT
  'cot_cua_danh_sach_xoa' AS muc,
  t.tbl AS bang,
  t.col AS cot,
  to_regclass('public.' || t.tbl) IS NOT NULL AS bang_ton_tai,
  to_regclass('public.' || t.tbl) IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM information_schema.columns c
      WHERE c.table_schema = 'public' AND c.table_name = t.tbl AND c.column_name = t.col
    ) AS thieu_cot
FROM (VALUES
  ('question_feedbacks', 'student_id'), ('anti_cheat_logs', 'attempt_id'),
  ('guest_exam_links', 'bound_user_id'), ('lesson_practice_results', 'student_id'),
  ('student_answers', 'attempt_id'), ('essay_answer_uploads', 'student_id'),
  ('exam_attempts', 'student_id'), ('homework_answer_uploads', 'student_id'),
  ('homework_attempts', 'student_id'), ('homework_assignment_recipients', 'student_id'),
  ('mastery_evidence', 'student_id'), ('knowledge_block_mastery', 'student_id'),
  ('theory_mastery_by_level', 'student_id'), ('theory_mastery', 'student_id'),
  ('exam_assignments', 'student_id'), ('question_bookmarks', 'user_id'),
  ('user_badges', 'user_id'), ('user_goals', 'user_id')
) AS t(tbl, col)
ORDER BY thieu_cot DESC, bang;

-- ---------------------------------------------------------------------------
-- Ảnh chụp 3: trigger BEFORE DELETE trên các bảng sẽ bị xoá
-- ---------------------------------------------------------------------------
--
-- Trigger BEFORE DELETE trả NULL sẽ BỎ QUA lệnh xoá mà không báo lỗi. Hàm có đếm
-- lại số dòng hồ sơ, nhưng chỉ cho `profiles`. Đọc thân từng trigger dưới đây và
-- chắc rằng nhánh `auth.uid() IS NULL` trả `OLD` cho DELETE.

SELECT
  'trigger_before_delete' AS muc,
  event_object_table AS bang,
  trigger_name,
  action_statement
FROM information_schema.triggers
WHERE trigger_schema = 'public'
  AND event_manipulation = 'DELETE'
  AND action_timing = 'BEFORE'
ORDER BY bang, trigger_name;

-- ---------------------------------------------------------------------------
-- KẾT LUẬN — phải là câu lệnh cuối cùng
-- ---------------------------------------------------------------------------

SELECT 'chan_thieu_bang_profiles' AS check_name, COUNT(*)::bigint AS gia_tri, 'phải = 0' AS ky_vong
FROM (SELECT 1 WHERE to_regclass('public.profiles') IS NULL) t
UNION ALL
SELECT 'chan_thieu_role_service_role', COUNT(*)::bigint, 'phải = 0'
FROM (SELECT 1 WHERE to_regrole('service_role') IS NULL) t
UNION ALL
-- Bảng có trong danh sách mà thiếu cột: mọi lần xoá tài khoản sẽ hỏng.
SELECT 'chan_bang_co_ma_thieu_cot', COUNT(*)::bigint, 'phải = 0'
FROM (VALUES
  ('question_feedbacks', 'student_id'), ('anti_cheat_logs', 'attempt_id'),
  ('guest_exam_links', 'bound_user_id'), ('lesson_practice_results', 'student_id'),
  ('student_answers', 'attempt_id'), ('essay_answer_uploads', 'student_id'),
  ('exam_attempts', 'student_id'), ('homework_answer_uploads', 'student_id'),
  ('homework_attempts', 'student_id'), ('homework_assignment_recipients', 'student_id'),
  ('mastery_evidence', 'student_id'), ('knowledge_block_mastery', 'student_id'),
  ('theory_mastery_by_level', 'student_id'), ('theory_mastery', 'student_id'),
  ('exam_assignments', 'student_id'), ('question_bookmarks', 'user_id'),
  ('user_badges', 'user_id'), ('user_goals', 'user_id')
) AS t(tbl, col)
WHERE to_regclass('public.' || t.tbl) IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = t.tbl AND c.column_name = t.col
  )
UNION ALL
-- Khoá ngoại NO ACTION/RESTRICT chưa được hàm xử lý. KHÔNG tự động là lỗi —
-- xem ảnh chụp 1 để biết cột đó có thể chứa id học sinh hay không.
SELECT 'can_xem_fk_chua_xu_ly', COUNT(*)::bigint, 'xem ảnh chụp 1'
FROM pg_constraint constraint_row
JOIN pg_class child ON child.oid = constraint_row.conrelid
WHERE constraint_row.contype = 'f'
  AND constraint_row.confdeltype IN ('a', 'r')
  AND constraint_row.confrelid IN ('public.profiles'::regclass, 'auth.users'::regclass)
  AND child.relname NOT IN (
    'question_feedbacks', 'guest_exam_links', 'lesson_practice_results', 'anti_cheat_logs', 'student_answers', 'essay_answer_uploads',
    'exam_attempts', 'homework_answer_uploads', 'homework_attempts',
    'homework_assignment_recipients', 'mastery_evidence', 'knowledge_block_mastery',
    'theory_mastery_by_level', 'theory_mastery', 'exam_assignments',
    'question_bookmarks', 'user_badges', 'user_goals', 'profiles'
  )
UNION ALL
SELECT 'ham_da_ton_tai', COUNT(*)::bigint, 'thường = 0; khác 0 = đã chạy rồi'
FROM (SELECT 1 WHERE to_regprocedure('public.delete_student_account_data(uuid)') IS NOT NULL) t
ORDER BY check_name;
