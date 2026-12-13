# Bàn giao cho collab (2026-12-13)

Repo này **công khai** trên GitHub. Đừng ghi mật khẩu, khoá hay nội dung `.env`
vào bất kỳ file nào.

## 1. Lấy quyền

- **Code (GitHub):** thầy vào repo → Settings → Collaborators → Add people → tên
  GitHub của collab. Collab chấp nhận lời mời là push được.
- **`.env`:** thầy gửi riêng (tin nhắn), không qua git. Tên biến xem
  `.env.example`. Tối thiểu để chạy: `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY`,
  `NEXT_PUBLIC_SITE_URL=http://localhost:3000`. Muốn chạy SQL thẳng vào database
  thì cần thêm `DATABASE_URL` (xem `docs/RUNBOOK.md`).
- **Supabase dashboard (SQL Editor, Auth):** chỉ khi cần đụng database. Thầy mời
  ở Supabase → Organization settings → Team → Invite.
- **Vercel:** không cần. Repo công khai nên commit của collab vẫn deploy được trên
  gói Hobby. Site (minhmath.id.vn) tự deploy mỗi khi `main` đổi.

## 2. Chạy ở máy

Node 22.6 trở lên, npm.

```bash
git clone https://github.com/xdarkflarex/exam-web.git
cd exam-web
npm ci
# đặt file .env vào thư mục gốc
npm run dev          # http://localhost:3000
npm test
npx tsc --noEmit -p .
npm run build
```

- **Máy dev dùng chung database và Auth với site thật.** Mọi thao tác ở
  localhost là ghi vào dữ liệu thật. Dùng tài khoản thử, đừng dùng tài khoản học
  sinh.
- Test "lớp luật bên question-bank khớp bản gốc" tự bỏ qua nếu không có repo
  `question-bank` đặt cạnh; có mà báo lệch trên Windows thì thường do kiểu xuống
  dòng (CRLF).

## 3. Quy tắc

- Đọc `AGENTS.md` trước (Claude Code tự đọc qua `CLAUDE.md`), rồi
  `docs/PROJECT_MAP.md`. Lệnh vận hành và migration: `docs/RUNBOOK.md`.
- **`main` là site thật:** push vào `main` là deploy ngay. Làm trên nhánh riêng,
  thầy duyệt rồi mới gộp.
- Migration: chỉ thêm file mới (kèm preflight, postflight, rollback), không sửa
  file đã nạp. Chỉ nạp lên database khi thầy đồng ý.

## 4. Nhánh

- `main`: bản đang chạy trên site.
- `wip/viec-dang-do-2026-12-13`: việc thầy đang làm dở (công cụ tích phân, khảo
  sát hàm số, migration chấm tự luận ôn tập `20261031` chưa nạp). Gốc cũ, đừng
  merge cả nhánh; commit message ghi phần nào đã có trên `main`.
- Chưa vào `main`:
  - `claude/zealous-fermi-s6kib7`: trang chuẩn bị thi kiểu "phòng chờ thi", trang
    kết quả kiểu phiếu điểm (tài liệu trong nhánh: `docs/STUDENT_UI_REDESIGN.md`).
    Đụng trang chuẩn bị mà `main` đã sửa cho link phát đề, phải gộp tay.
  - `claude/amazing-ride-6wb5gb`: kết quả ôn tập theo lớp → đề → học sinh.
  - `claude/design-system-extraction-y42xka`: sửa tương phản màu; có thể đã được
    nhánh `amazing-ride` chuyển sang, xem lại trước khi gộp.
- Xoá được: `fix/on-tap-menh-de-dung-sai` (nội dung đã có trong `main`).

## 5. Việc còn dở

- Làm thử một đề trường trên site thật bằng tài khoản thử: mở link đề, làm, nộp,
  xem điểm và đáp án.
- Chống bot Turnstile: code đã có, chưa bật (`docs/RUNBOOK.md` mục 3bis). Bật xong
  thử đăng ký, đăng nhập, đổi mật khẩu.
- Chưa thử trên trình duyệt: trang quản trị khoá Công khai với đề ôn tập (cần tài
  khoản admin).
- Đề "Kiểm tra Toán 12 Chương 1 lần 1" không nộp được: điểm câu tự luận lệch
  rubric.
- Trang đăng ký báo "email đã đăng ký" trước bước chống bot.
- Sổ việc dài hạn của dự án: `docs/VIEC_DANG_MO.md`.
