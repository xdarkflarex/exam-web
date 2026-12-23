-- POSTFLIGHT cho 20261223_admin_otp_lockdown.sql. CHỈ ĐỌC; sai chỗ nào báo lỗi chỗ đó.

DO $$
DECLARE
  target regclass := 'public.admin_otp_codes'::regclass;
  who text;
  what text;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = target) THEN
    RAISE EXCEPTION 'HONG: RLS chưa bật trên %', target;
  END IF;

  FOREACH who IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH what IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] LOOP
      IF has_table_privilege(who, target, what) THEN
        RAISE EXCEPTION 'HONG: % vẫn còn quyền % trên %', who, what, target;
      END IF;
    END LOOP;
  END LOOP;

  FOREACH what IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
    IF NOT has_table_privilege('service_role', target, what) THEN
      RAISE EXCEPTION 'HONG: service_role mất quyền % trên %, server không gửi được mã', what, target;
    END IF;
  END LOOP;

  RAISE NOTICE 'DAT: chỉ service_role chạm được vào %', target;
END;
$$;

-- Kiểm bằng HTTP, dùng anon key công khai: phải ra 401, mã lỗi 42501.
--   curl -s -o /dev/null -w '%{http_code}\n' "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/admin_otp_codes?select=id&limit=1" \
--     -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY"
