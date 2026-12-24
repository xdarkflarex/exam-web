-- 20261227_leaderboard_no_guests_postflight.sql
-- Chạy SAU supabase/migrations/20261227_leaderboard_no_guests.sql. Chỉ đọc. `chan_*` phải = 0.

SELECT 'chan_ham_khac_ban_moi' AS check_name,
  (COALESCE((SELECT md5(translate(prosrc, E' \t\r\n', '')) FROM pg_proc WHERE oid = to_regprocedure('public.get_simulation_leaderboard(text, timestamp with time zone)')), '') <> '1b29a4cd3de97c62cc69cfffb022feda')::int::text AS gia_tri,
  'phải = 0' AS ky_vong
UNION ALL
SELECT 'chan_quyen_ham', (has_function_privilege('anon', to_regprocedure('public.get_simulation_leaderboard(text, timestamp with time zone)'), 'EXECUTE')::int
  + (NOT has_function_privilege('authenticated', to_regprocedure('public.get_simulation_leaderboard(text, timestamp with time zone)'), 'EXECUTE'))::int)::text, 'phải = 0'
UNION ALL
SELECT 'ghi_lai_cong_tac_basic', COALESCE((SELECT value ->> 'simulation' FROM public.site_settings WHERE key = 'access.feature_flags'), 'chưa đặt'), 'false trước khi nạp'
UNION ALL
SELECT 'ghi_lai_ho_so_khach', COUNT(*)::text, 'số hồ sơ bị chặn' FROM public.profiles WHERE is_guest
ORDER BY 1;
