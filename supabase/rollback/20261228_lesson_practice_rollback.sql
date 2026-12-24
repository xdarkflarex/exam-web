-- Hoàn tác 20261228_lesson_practice.sql. Chạy TRƯỚC rollback 20261227.
-- MẤT DỮ LIỆU: xoá luôn kết quả tự luyện lần gần nhất của học sinh.

BEGIN;
SET LOCAL lock_timeout = '5s';

DROP FUNCTION IF EXISTS public.check_lesson_practice(text, jsonb);
DROP FUNCTION IF EXISTS public.start_lesson_practice(text);
DROP FUNCTION IF EXISTS public.get_lesson_practice_summary(text);
DROP FUNCTION IF EXISTS public.lesson_practice_pool_internal(text);
DROP TABLE IF EXISTS public.lesson_practice_results;

NOTIFY pgrst, 'reload schema';
COMMIT;
