-- 20261227_leaderboard_no_guests_preflight.sql
-- Chạy TRƯỚC supabase/migrations/20261227_leaderboard_no_guests.sql. Chỉ đọc. `chan_*` phải = 0.

SELECT 'chan_ham_khac_ban_20261225' AS check_name,
  (COALESCE((SELECT md5(translate(prosrc, E' \t\r\n', '')) FROM pg_proc WHERE oid = to_regprocedure('public.get_simulation_leaderboard(text, timestamp with time zone)')), '') <> '58ffff4532317f38a8cc06ca4904aa37')::int::text AS gia_tri,
  'phải = 0' AS ky_vong
UNION ALL
SELECT 'chan_thieu_ham_nhan_khach', (to_regprocedure('public.current_session_is_anonymous()') IS NULL)::int::text, 'phải = 0'
UNION ALL
SELECT 'ghi_lai_cong_tac_basic', COALESCE((SELECT value ->> 'simulation' FROM public.site_settings WHERE key = 'access.feature_flags'), 'chưa đặt'), 'false trước khi nạp'
UNION ALL
SELECT 'ghi_lai_ho_so_khach', COUNT(*)::text, 'số hồ sơ bị chặn' FROM public.profiles WHERE is_guest
ORDER BY 1;
