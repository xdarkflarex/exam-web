# Bản đồ dự án

## Kích thước source ngày 2026-07-21

| Hạng mục | Số lượng ngày 2026-07-19 |
|---|---:|
| Module TypeScript trong `src` | 168 (41.084 dòng vật lý) |
| Page route | 72 |
| Route handler | 6 |
| Layout | 6 |
| Module client | 120 |
| File source gọi `.from(...)` | 89 |

## Kiến trúc tổng quát

```mermaid
flowchart LR
  U["Khách / Học sinh / Giáo viên"] --> MW["Next middleware + Supabase Auth"]
  MW --> APP["App Router pages & layouts"]
  APP --> UI["Client components / runners"]
  APP --> API["Route handlers"]
  UI --> SB["Supabase browser client + RLS"]
  API --> SB
  API --> SR["Service role: chỉ server"]
  SB --> DB["Postgres tables / views / RPC"]
  SB --> ST["Storage: Landingpage"]
  SR --> DB
```

Đây là ứng dụng Next.js monolith. Nhiều page và runner gọi Supabase trực tiếp từ client; vì vậy RLS là một phần của authorization, không chỉ là cấu hình database phụ trợ.

## Cây thư mục cần biết

```text
src/
  app/                 App Router: page, layout, route handler
  components/          UI dùng chung, runner, admin/student/theories
  contexts/            theme và loading
  hooks/               session timeout, anti-cheat
  lib/
    analytics/         tổng hợp năng lực học sinh
    answers/           tải đáp án
    attempts/          view model attempt
    auth/              role, access tier, bước hai của admin (`admin-2fa.ts`)
    essay-grading/     prompt ẩn danh + parser JSON gợi ý AI
    exam/              tải câu hỏi exam
    homework/          action homework
    theories/          action, parser/export/normalize LaTeX, mastery legacy
    supabase/           browser client
  types/               type dùng chung
  middleware.ts        auth, role, OTP, timeout, redirect
supabase/migrations/   migration gia tăng mới
database/              snapshot/script SQL lịch sử; không phải migration baseline
public/                static assets
ai/                    manifest ngữ nghĩa được review thủ công
scripts/               index/context tool cho AI
docs/                  tài liệu chuẩn
```

## Entrypoint quan trọng

| Nhu cầu | Bắt đầu đọc tại |
|---|---|
| Auth/redirect/role | `src/middleware.ts`, `src/lib/auth/roles.ts`, `src/lib/auth/access.ts`, `src/lib/auth/next-path.ts` |
| Root providers/theme/math | `src/app/layout.tsx`, `src/app/providers.tsx`, `src/app/globals.css` |
| Student shell | `src/app/(student)/layout.tsx`, `src/components/student/StudentSidebar.tsx`; đầu trang các thẻ: `src/components/student/PageHero.tsx` |
| Admin shell | `src/app/admin/layout.tsx`, `src/components/admin/AdminSidebar.tsx`; danh mục trang ở `src/components/admin/adminMenu.ts` (thêm trang quản trị thì thêm ở đây, thanh bên và bảng lệnh cùng có) |
| Bảng lệnh Ctrl K | `src/components/admin/CommandPalette.tsx`, tìm ở `src/lib/admin/command-search.ts` (có test); chỉ điều hướng, không đặt lệnh ghi dữ liệu |
| Khung chờ, thẻ trượt, 404, trang lỗi | `src/components/fragma/**`, `src/app/not-found.tsx`, `src/app/error.tsx`; quy tắc ở `docs/DESIGN_SYSTEM.md` |
| Exam | `src/app/exam/**`, `src/components/ExamRunner.tsx`, `src/lib/exam/questions.ts`, `src/lib/exam/draft.ts` |
| Trang chủ (khối đề) | `src/app/page.tsx`, `src/lib/landing/exam-catalog.ts`, `src/components/landing/ExamFilterChips.tsx` |
| Trang chủ (khung section, chất liệu) | `src/components/landing/SectionHeading.tsx`; lớp `.board`, `.paper-grid`, `.ruler-edge`, `.kicker` ở khối "LỚP HỌC TOÁN" của `src/app/globals.css` — quy tắc dùng ở `docs/DESIGN_SYSTEM.md` |
| Trang chủ (đếm ngược kỳ thi) | `src/lib/landing/exam-countdown.ts`, `src/components/landing/ExamCountdown.tsx`; sửa ngày ở `/admin/landing` → tab "Đếm ngược" (`site_settings['landing.exam_countdown']`) |
| Đặt lại mật khẩu học sinh | `/admin/users` (nút chìa khoá), `src/components/admin/ResetPasswordModal.tsx`, `src/app/api/admin/reset-password/route.ts`, luật ở `src/lib/auth/password-reset.ts`, mật khẩu tạm ở `src/lib/auth/temp-password.ts`; quy trình ở `RUNBOOK.md` mục 14 |
| Kết quả ôn tập theo đề | `/admin/practice-results`; tính ở `src/lib/analytics/practice-results.ts` (có test), đọc ở `practice-results-data.ts` (phân trang qua giới hạn 1000 dòng) |
| Pilot tự luận | `docs/ESSAY_GRADING.md`, `src/app/admin/questions/essay/new/page.tsx`, `src/components/admin/EssayGradingPanel.tsx`, `src/lib/essay-grading/prompt.ts` |
| Practice | `src/app/practice/**`, `src/components/PracticeRunner.tsx`; danh sách chung `/student/exams` ở `src/components/student/AssessmentListPage.tsx`; chế độ của lượt (đọc, định tuyến, điều kiện mở Ôn tập) ở `src/lib/exam/attempt-mode.ts` (có test) (nút "Xem lại" → `/result/<lượt nộp gần nhất>`); trang xem lại `src/app/result/[attemptId]/page.tsx`, dựng từ `src/lib/attempts/attemptView.ts` (có test); ô "Lời giải" tách theo phần/bước bằng `src/lib/attempts/solutionLayout.ts` (có test), vẽ ở `src/components/result/SolutionContent.tsx` (`SolutionPanel` dùng chung với `HomeworkRunner`) |
| Homework | `src/app/homework/**`, `src/components/HomeworkRunner.tsx`, `src/lib/homework/actions.ts`; tự luận: `src/components/homework/`, `src/lib/homework/essay.ts`, `src/app/api/homework/essay-upload/route.ts` |
| Knowledge | `src/app/learn/page.tsx`, `src/lib/theories/sgk-tree.ts`, `src/components/admin/LessonSelect.tsx`, `src/components/theories/{KnowledgeTree,ChapterBranch,LessonReader,LessonSearch}.tsx`, `src/lib/theories/knowledge-map.ts` và `tree-shape.ts` (có test), `src/types/skill-tree.ts`, `src/lib/theories/actions.ts` |
| Tự luyện theo bài | `src/app/learn/practice/**`, `src/components/theories/LessonPracticeCard.tsx`, `src/lib/theories/lesson-practice.ts` (có test); bốc câu và chấm ở RPC `20261228` |
| Khung Cây tri thức | `src/components/theories/KnowledgePanel.tsx`, `src/lib/theories/knowledge-lookup.ts` (có test); gắn ở `HomeworkRunner` và trang tự luyện |
| Khách thành tài khoản | `src/components/guest/AccountGate.tsx`, `src/lib/guest/claim.ts` (có test), `/l/tiep-tuc`, nhận bài ở `src/app/l/[token]/page.tsx`; khoá đáp án ở `exam_attempt_bundle_internal` |
| Analytics học sinh | `src/lib/analytics/student-capability.ts`, trang `/student/analytics` |
| Thống kê lớp | `/admin/analytics` (`src/components/admin/stats/**`); định nghĩa chỉ số và toàn bộ phép tính ở `src/lib/analytics/class-stats.ts` (thuần, có test), đọc dữ liệu ở `class-stats-data.ts`, cột xuất file ở `class-stats-export.ts`. Trang Tổng quan (`WeekPulse`) và `/admin/reports` dùng lại đúng các hàm này: sửa định nghĩa ở một chỗ |
| Đọc quá 1000 dòng | `src/lib/analytics/fetch-all.ts` (`fetchAll` phân trang, `mapLimit`, `chunk`). Truy vấn thống kê mới phải đi qua đây |
| Xuất Excel/CSV | `src/lib/export/table-export.ts` (có test: dấu tiếng Việt, chặn công thức chèn vào ô) |
| Việc chờ của admin | `src/components/admin/useAdminInbox.ts`: một bộ đếm cho cả chuông và nhãn số ở thanh bên |
| Đăng nhập | `src/app/(auth)/login/` (`page.tsx` dựng theo request, `LoginClient.tsx`), `src/components/LoginView.tsx`, khung ở `src/components/auth/`, lời báo ở `src/lib/auth/login-messages.ts` (có test) |
| Bước hai của admin | `/admin/verify-otp`, `src/app/api/admin/{send,verify}-otp/route.ts`, luật ở `src/lib/auth/admin-2fa.ts` (có test), email ở `otp-email.ts`, kiểm ở `src/middleware.ts` |
| Question bank | `src/app/admin/questions/**`, `src/components/admin/QuestionEditor.tsx` |
| Tạo đề | `src/app/admin/exams/create/page.tsx`; dán mã câu ở `src/lib/questions/pick-by-id.ts` (có test) |
| Quét câu trùng | Thiết kế `docs/DUPLICATE_SCAN_PLAN.md`. Luật so câu: `src/lib/questions/duplicates/scan.ts` (thuần, có test), dữ liệu kiểm ở `fixtures/question-duplicates/`, lệnh `questions:duplicates` và `questions:duplicates:check`. Màn duyệt: `src/app/admin/questions/duplicates/`, `src/components/admin/duplicates/`, `src/lib/questions/duplicate-review.ts` (thuần, có test); đọc ghi database ở `duplicate-scan-server.ts` và RPC `20261230` |
| Database evolution | `supabase/migrations/**`, sau đó đối chiếu `database/SUPABASE_SCHEMA.sql` |

## Route catalog

Route group `(auth)` và `(student)` không xuất hiện trong URL.

### Public/auth

```text
/
/de-thi                           kho đề Công khai chia theo lớp (anon, middleware cho qua như /)
/chinh-sach-bao-mat               chính sách quyền riêng tư của web và app (công khai)
/xoa-tai-khoan                    học sinh tự xoá tài khoản; link khai với Google Play (công khai)
/login
/signup
/complete-profile
/change-password
/auth/callback                    GET route handler
/api/auth/signup                  POST
/api/auth/change-password         POST, self-service password change + server-only flag clear
/api/account/delete               POST, học sinh tự xoá tài khoản; Bearer token, dùng chung web + app
/api/enrollments                  POST public
```

### Student shell

```text
/student
/student/exams                    danh sách Đề thi: đề thi + đề Chỉ ôn tập (`?loai=on-tap` lọc sẵn)
/student/practice                 chuyển hướng về /student/exams?loai=on-tap
/student/homework
/student/history
/student/analytics
/student/settings
/student/tools                     khu công cụ: redirect vào công cụ đầu; layout chung có thanh tab (registry: src/lib/tools/registry.ts)
/student/tools/function-analysis   khảo sát hàm số: y′, xét dấu, cực trị, tiệm cận, bảng biến thiên, đồ thị (L12)
/student/tools/integral            tích phân: tổng Riemann, diện tích hình phẳng, quãng đường từ v(t) (L12)
/student/tools/space               Oxyz kéo để xoay: mặt phẳng qua ba điểm, khoảng cách, đường thẳng, mặt cầu (L12)
/student/tools/inequality-region   vẽ miền nghiệm hệ BPT bậc nhất hai ẩn (L10)
/student/tools/grouped-data        mẫu số liệu ghép nhóm: trung bình, trung vị, tứ phân vị, mốt, phương sai (L11–12)
/student/tools/conditional-probability  cây xác suất, toàn phần, Bayes, luyện đúng/sai (L12)
/student/tools/calculator          máy tính cầm tay ảo bấm như fx-580VN X, 12 chế độ (lõi: src/lib/fx580/, giao diện: src/components/fx580/); nút "Máy tính" nổi có ở khu học sinh, trang làm đề /exam /practice /homework và link khách /l
                                   mọi công cụ chạy hoàn toàn ở client (ssr:false), không đọc/ghi DB
```

### Learning và runner

```text
/learn
/learn/practice/[theoryId]        tự luyện theo bài (20261228), có máy tính cầm tay ảo
/learn/map                        redirect compatibility
/learn/theories/[id]              redirect compatibility
/practice                         chuyển hướng về /student/exams?loai=on-tap
/practice/[attemptId]             làm một lượt Ôn tập
/exam/prepare/[examId]
/exam/[attemptId]
/exam/[attemptId]/result
/homework/prepare/[examId]
/homework/[attemptId]
/result/[attemptId]
/leaderboard
/bookmarks
/badges
/goals
```

### Admin

```text
/admin
/admin/access
/admin/analytics
/admin/announcements
/admin/attempts/[attemptId]
/admin/classes
/admin/enrollments
/admin/exams
/admin/exams/create
/admin/exams/[examId]
/admin/exams/[examId]/questions
/admin/exams/[examId]/publish
/admin/exams/[examId]/results
/admin/feedback
/admin/homework
/admin/homework/create
/admin/homework/[id]
/admin/homework/[id]/assign
/admin/homework/[id]/results
/admin/homework/[id]/grade/[attemptId]   chấm tay câu tự luận của một bài nộp (20261222)
/admin/knowledge-links            cây SGK, số câu mỗi bài, gắn lại câu hỏi (20261224)
/admin/knowledge-links/[theoryId]
/admin/landing
/admin/latex-templates
/admin/media
/admin/posts
/admin/posts/new
/admin/posts/calendar
/admin/posts/[id]/edit
/admin/questions
/admin/questions/duplicates      duyệt câu trùng (20261230)
/admin/questions/essay/new
/admin/questions/sources
/admin/reports
/admin/settings
/admin/settings/landing
/admin/settings/sections
/admin/students
/admin/students/[id]
/admin/theories
/admin/theories/new
/admin/theories/import
/admin/theories/export
/admin/theories/[id]/edit
/admin/theories/[id]/edges
/admin/users
/admin/verify-otp
```

Admin API:

```text
/api/admin/send-otp               POST
/api/admin/verify-otp             POST
/api/admin/create-account         POST, hai payload: { enrollmentId } duyệt đơn có sẵn,
                                  hoặc { manual: {...} } admin tự nhập (tạo luôn dòng đơn 'enrolled')
/api/admin/questions/duplicates        GET danh sách chờ duyệt, ?view=done danh sách đã xử lý;
                                       POST { action: 'merge' | 'dismiss' | 'restore', ... }
/api/admin/questions/duplicates/scan   POST, phiên admin hoặc Bearer CRON_SECRET
```

## Quyền route thực tế trong middleware

| Pattern | Hành vi hiện tại |
|---|---|
| `/`, `/de-thi`, `/chinh-sach-bao-mat`, `/xoa-tai-khoan`, `/login`, `/signup`, `/auth/callback` | public/special handling |
| `/api/*` | middleware bỏ qua; handler phải tự bảo vệ |
| `/complete-profile` | chỉ user đã auth nhưng chưa có profile |
| `/change-password` | chỉ user bị đánh dấu phải đổi mật khẩu; gọi `POST /api/auth/change-password`, không ghi trực tiếp `profiles.must_change_password` từ client |
| `/admin/verify-otp` | chỉ exact `admin` đã auth, đang hoàn tất thử thách OTP |
| `/admin/*` | auth + `isAdmin(role)`; exact `admin` cần cookie bước hai còn hạn, đã ký cho đúng phiên này (khi công tắc OTP bật); `teacher` không đi qua OTP nhưng vẫn phải bị scope bởi API/RLS |
| `/student/*`, `/result/*` | student |
| `/learn/*` | student hoặc admin/teacher |
| `/exam/prepare/*`, `/homework/prepare/*` | yêu cầu auth, không có role guard; riêng học sinh chịu cổng hết phiên như `/student` (2026-12-08) |
| `/exam/<attemptId>`, `/practice/<attemptId>`, `/homework/<attemptId>` | yêu cầu auth; không bao giờ chặn vì treo máy; `SessionActivityHeartbeat` (layout `/exam`, `/practice`, `/homework`) ghi mốc hoạt động để trang kết quả sau đó không đăng xuất học sinh |
| Các route còn lại | yêu cầu auth nhưng không có role-prefix guard riêng |

Hệ quả: `/exam`, `/practice`, `/homework`, `/leaderboard`, `/bookmarks`, `/badges`, `/goals` không nằm trong student prefix guard. Không giả định role/access tier đã được chặn chỉ vì sidebar không hiện link.

### Quay lại sau đăng nhập: `?next=` (link phát đề, 2026-12-07)

Thầy phát link `/exam/prepare/<id>`; học sinh chưa đăng nhập phải quay về đúng đề sau mọi bước xác thực.

- Chống bot ở `/login`, `/signup` (qua `POST /api/auth/signup`) và form đổi mật khẩu trong `/student/settings`: `TurnstileWidget` lấy token Cloudflare Turnstile, gửi kèm `options.captchaToken`; Supabase Auth là nơi kiểm (`src/lib/auth/captcha.ts`). Không đặt `NEXT_PUBLIC_TURNSTILE_SITE_KEY` thì không có ô kiểm tra và không gửi token. Thứ tự bật: RUNBOOK mục 3bis.
- Middleware chuyển sang `/login`, `/complete-profile`, `/change-password` (và `/login?expired=…` khi hết phiên) đều kèm `?next=<đường dẫn đang mở>`, bỏ `_rsc`. Nếu chính trang đang mở là một bước xác thực thì chuyển tiếp `next` mà nó đang mang.
- Hết phiên thì middleware đăng xuất ở server trước khi chuyển (`signOut({ scope: 'local' })`, xoá cookie `sb-*-auth-token*`). Thiếu bước này, `/login` thấy phiên Supabase còn sống và đẩy thẳng về `next`: phiên treo vào lại đề không cần mật khẩu. Vì đăng xuất là thật, `/login`, `/signup`, `/auth/callback` lúc chưa có phiên phải xoá hai cookie mốc thời gian sót lại từ phiên trước (nút đăng xuất không xoá, cookie sống 24 giờ); thiếu bước này, đăng nhập lại sau hơn 30 phút trên cùng máy bị coi là phiên treo ngay request đầu và phải đăng nhập hai lần.
- Mọi chỗ đọc `next` đi qua `src/lib/auth/next-path.ts`: chỉ nhận đường dẫn nội bộ (chặn `//host`, `\`, ký tự điều khiển, URL tuyệt đối; kiểm lại bằng `URL` cùng origin), không bao giờ trỏ về `/login`, `/signup`, `/auth`, `/api`, `/change-password`, `/complete-profile`, `/admin/verify-otp`. Có test negative ở `next-path.test.ts`.
- Chỉ `student` đi theo `next` (`resolvePostLoginPath`); `admin`/`teacher` luôn về `/admin`, admin vẫn qua OTP.
- **Sau khi đổi trạng thái đăng nhập phải TẢI LẠI TRANG** (`navigateWithFullReload`, `src/lib/auth/full-reload.ts`), không dùng `router.push/replace`. Áp cho: đăng nhập, phiên có sẵn ở `/login`, đăng xuất, hết phiên, xong `/complete-profile`, xong `/change-password`; `/admin/verify-otp` và `/auth/callback` vốn đã tải lại. Lý do (lỗi 2026-12-20): `<Link>` được prefetch và request prefetch cũng qua middleware. Trang chủ lúc chưa đăng nhập prefetch `/learn` và thẻ đề `/exam/prepare/<id>`, middleware trả 307 về `/login?next=…`, cache router phía client nhớ kết quả đó. Đăng nhập xong mà đi tiếp bằng `router`, bấm "Cây kỹ năng" trên thanh điều hướng lại ra trang đăng nhập; F5 thì vào đúng. Middleware không sai: mỗi request nó trả đúng, cái cũ nằm ở cache trình duyệt.
- Đăng nhập Google mang `next` bằng cookie `auth_next` (`Path=/auth/callback`, 10 phút, `SameSite=Lax`), không nằm trong `redirectTo` vì Supabase so `redirectTo` với danh sách Redirect URLs và lặng lẽ rơi về Site URL. `/auth/callback` lọc rồi xoá cookie ở mọi nhánh.
- `POST /api/auth/change-password` nhận `next` tuỳ chọn; chỉ ảnh hưởng `redirectTo` trả về, đã lọc phía server.
- Middleware import được `next-path` vì module này thuần như `roles` (không `window`, không API Node). Quy ước "middleware không import từ `lib`" thực chất là "không import module phụ thuộc trình duyệt/Node" — `src/lib/session/utils.ts` vẫn thuộc loại đó.
- `/exam/prepare/[examId]` không còn đẩy im lặng về `/student/exams` khi `get_exam_preparation` trả `EXAM_NOT_AVAILABLE`: trang hỏi thêm vai trò của chính mình và `student_can_open_exam(false)` — tài khoản này có mở được đề Riêng không — rồi nói lý do (`src/lib/exam/preparation-block.ts`). Trước `20261210` câu hỏi là `student_has_feature('simulation')`; từ đó công tắc gói không còn khoá đề.
- Admin lấy link ở `/admin/exams/[examId]/publish`, khối "Link phát đề" (chỉ đề `simulation`), kèm cảnh báo: đề nháp, đề gắn `class_id`, khung giờ; và một dòng nói đề đang Công khai hay Riêng. `exams.grade` chỉ lọc danh sách — không chặn người có link.
- Đề Công khai / Riêng (`exams.is_public`, `20261210`): chọn ở mục "Ai được làm đề" trang xuất bản (lưu ngay khi bấm) hoặc hàng loạt ở `/admin/exams` (lọc Công khai/Riêng, tích chọn, "Chọn tất cả N đề đang hiện", "Mở công khai" có hỏi lại). Thông báo "Đề thi mới" chỉ tự đăng khi xuất bản đề Công khai. Từ `20261225` công tắc `simulation` ở `/admin/access` chỉ còn mở bảng xếp hạng, không còn công tắc Ôn tập. Từ `20261211` đề ôn tập luôn Riêng (ràng buộc `exams_practice_never_public`): trang xuất bản khoá lựa chọn Công khai của đề ôn tập; "Mở công khai" hàng loạt chỉ gửi đề thi thử và báo đã bỏ qua bao nhiêu đề ôn tập.

## Luồng dữ liệu chính

### Simulation/practice

Runtime expectation sau cutover đồng bộ `20260721` + `20260722` và source cùng phiên bản:

1. Prepare gọi `get_exam_preparation` (trả `modes`: chế độ được chọn), học sinh chọn Thi thử hoặc Ôn tập; `start_exam_attempt(p_exam_id, p_mode)` tạo/resume attempt, ghi chế độ vào `exam_attempts.attempt_mode` sau khi kiểm tra mode, publish, feature, thời gian và số lượt ở server.
2. `src/lib/exam/questions.ts` gọi `get_exam_attempt_questions` bằng capability attempt. Payload học sinh không lấy answer key/solution trực tiếp từ `questions`/`answers` trước policy cho phép.
3. Simulation runner chỉ gửi raw answer tới `submit_exam_attempt`; wrapper chấm ba loại cũ ở server, đưa essay có nội dung vào `pending_review` và không công bố điểm khi grading/release policy chưa đạt.
   Từ 2026-10-27 runner còn lưu **nháp trên máy học sinh** (`src/lib/exam/draft.ts`, khoá `exam-draft:<attemptId>` trong `localStorage`) để F5 không mất đáp án. Nháp **không** đi lên server và bị xoá ngay sau khi RPC nộp trả về — hợp đồng "một lượt ghi server cho một bài thi" không đổi.
4. Practice chỉ autosave raw draft của attempt đang làm; `submit_practice_attempt` chấm ba loại cũ ở server và trả feedback theo policy practice. Câu tự luận trong lượt Ôn tập không được lưu hay chấm; trang kết quả hiện lời giải để tự đối chiếu (`20261225`).
5. Student dashboard/history/result dùng các RPC metadata an toàn thay vì đọc answer key trực tiếp; admin/teacher vẫn phải được scope theo exam/lớp.

Migration 20260721, backfill essay legacy và hardening 20260722 đều **đã được áp** trên Primary (20260721 + backfill ngày 2026-07-22 với hậu kiểm cấu trúc đạt; 20260722 xác minh live ngày 2026-08-06 qua `to_regprocedure` — `submit_exam_attempt_trusted_internal`, `can_edit_homework_question_links`, `get_my_safe_bookmarks` đều tồn tại và chỉ được định nghĩa trong file đó). JWT negative test và E2E vẫn chưa hoàn tất; đó là phần còn chặn rollout, không phải migration. Xem `docs/RUNBOOK.md`.

Chi tiết bắt buộc biết khi sửa hàm chấm: `20260722:1195-1205` **RENAME** `submit_exam_attempt(text,jsonb)` thành `submit_exam_attempt_trusted_internal` rồi bọc bằng `submit_exam_attempt` mới lo gating công bố điểm. Thân hàm chấm đang chạy vì thế là của `20260721`, dưới tên `_trusted_internal`. `CREATE OR REPLACE` wrapper là mất gating điểm.

### Pilot tự luận simulation

1. Admin/teacher tạo `essay` + đáp án tham chiếu + rubric ở `/admin/questions/essay/new` qua RPC `create_essay_question`.
2. Tạo đề simulation xếp `multiple_choice` vào phần 1, `true_false` phần 2, `short_answer|essay` phần 3 (database chặn `part_number` ngoài 1–3); essay **hiển thị** ở Phần 4 qua `displayPartNumber` trong `src/lib/exam/parts.ts`; essay dùng **tổng thang điểm rubric** làm trọng số (`rubricTotal()` trong `src/lib/exam/scoring.ts`), khớp ngưỡng 0,0001 của `ESSAY_RUBRIC_SCORE_MISMATCH`.
3. Học sinh nhập văn bản/LaTeX; submit RPC ghi answer hash/rubric version và trạng thái chờ duyệt.
4. Admin results dẫn tới attempt detail. `EssayGradingPanel` tạo gói không kèm định danh, giáo viên copy sang AI và paste JSON về.
5. Parser kiểm tra schema/ref/rubric/criteria/score. Giáo viên tự sửa rồi gọi `review_essay_answer`; RPC ghi `essay_grading_reviews` và tính lại điểm thang 10.

Luồng copy/paste thủ công ở bước 4–5 vẫn là luồng chính và vẫn dùng được. Từ 2026-08-04 có thêm luồng tự động song song: `src/lib/essay-ai/worker.ts` gọi `get_essay_grading_package` → DeepSeek → `decideFinalization()` → `ai_finalize_essay_answer`, kích hoạt qua `POST /api/essay-ai/grade-queue` (bearer `CRON_SECRET`). Bài AI chốt mang `grading_status='ai_graded'`, phân biệt với `approved` của người duyệt. **`ESSAY_AI_AUTO_FINALIZE` đã bật từ 2026-08-06** (quyết định chủ dự án). Cổng chặn thực tế giờ là `override-guard.ts`: chưa đủ 20 bài đối chiếu thì mọi bài vẫn về `pending_review`. Lý do và ràng buộc đi kèm ở `AGENTS.md` mục 4.

Schema/RPC essay 20260721, 20260722 và 20260804 đều đã live với postflight cấu trúc đạt; `20260805_essay_ai_usage.sql` chưa áp. Runtime an toàn đầy đủ vẫn phụ thuộc deploy source đồng bộ và JWT/E2E. Xem [`ESSAY_GRADING.md`](ESSAY_GRADING.md) cho luồng thủ công và [`ESSAY_AUTO_GRADING_PLAN.md`](ESSAY_AUTO_GRADING_PLAN.md) cho luồng tự động.

### Homework

1. Admin tạo `homeworks` và snapshot `homework_questions`.
2. Admin tạo assignment + recipient theo lớp/học sinh.
3. Prepare tìm recipient/assignment và tạo/resume `homework_attempts`; RLS/hardening chỉ cho đúng học sinh được giao bắt đầu attempt.
4. Runner lấy bundle qua `get_homework_attempt_questions`, gửi raw answer tới `check_homework_answer` và chốt bằng `submit_homework_attempt`; client không được tự ghi grading fields.
5. Feedback/lời giải được server trả theo `show_feedback_immediately`/`allow_review`; câu `essay` đi đường riêng (`save_homework_essay_answer` + ảnh qua `/api/homework/essay-upload`), giáo viên chấm bằng `grade_homework_essay` (`20261222`).
6. Metadata học sinh dùng `get_my_homework_question_metadata` và `get_my_homework_answer_metadata`; admin results/analytics vẫn phải tuân theo role/scope của homework domain.

Các bước server-side ở trên dựa vào hardening 20260722, đã live từ trước 2026-08-06. Bản r4 rebuild closed baseline cho `classes`, `exams`, `homeworks`, assignments, recipients và `site_settings`; vẫn chưa có JWT negative test chứng minh mọi đường ghi trực tiếp đã bị khóa.

### RPC trust boundary sau hardening 20260722 (đã live)

| Nhóm | RPC chính | Ranh giới |
|---|---|---|
| Chuẩn bị/làm exam | `get_exam_preparation`, `start_exam_attempt`, `get_exam_attempt_questions` | Xác thực actor, mode/feature/attempt ownership; trả payload theo capability attempt |
| Nộp simulation/practice | `submit_exam_attempt`, `submit_practice_attempt` | Chấm tại server; simulation giữ điểm `NULL` khi essay còn chờ và chỉ công bố theo policy |
| Kết quả/leaderboard | `get_my_exam_answer_metadata`, `get_simulation_leaderboard` | Chỉ dữ liệu của actor hoặc simulation đã đủ điều kiện release/scope |
| Làm homework | `get_homework_attempt_questions`, `check_homework_answer`, `submit_homework_attempt` | Kiểm tra recipient/owner, chấm server và áp feedback/review policy |
| Metadata homework | `get_my_homework_question_metadata`, `get_my_homework_answer_metadata` | Tránh để student đọc trực tiếp link/key quản trị |
| Bookmark | `get_my_safe_bookmarks` | Chỉ bookmark của actor; không dùng bookmark để mở answer key |

Đề thi thử và ôn tập gate bằng `student_can_open_exam(exams.is_public)` từ `20261210` (Công khai: mọi học sinh; Riêng: gói `full`); `student_has_feature` còn gate bài tập về nhà và bảng xếp hạng. `history` và `analytics` vẫn còn P1 vì entitlement chưa được enforce server-side đầy đủ. Source admin coi `teacher` như staff ở nhiều nơi nhưng homework policy/helper còn exact `admin`; không coi hai semantics này đã thống nhất.

### Knowledge

1. Cây SGK: `topics` → `categories` → `sections` (id `sgk-*`) → `theories`, đọc bằng RPC `get_sgk_tree()`. `theory_edges` là quan hệ tiên quyết giữa các bài.
2. Mỗi theory có `knowledge_blocks` và `knowledge_block_edges`.
3. `question_knowledge_links` nối question với theory/block/cognitive level.
4. `/learn` ghép content, khâu học trong bài (`learning-stage.ts` + `TheoryStages`), homework target và activity. Chế độ Sơ đồ ReactFlow đã gỡ 2026-08-11; `/learn/map` và `/learn/graph` cũ redirect về `/learn`. Địa chỉ trang giữ `?grade=` (lớp), `?chapter=` (cành đang mở), `?theory=` (bài đang đọc), ghi bằng History API nên không gọi lại máy chủ.

## Fast path khi sửa lỗi

| Triệu chứng | File seed | Bảng/miền cần kiểm tra |
|---|---|---|
| Sai điểm/nộp bài | runner tương ứng + prepare page | attempts, answers, question snapshot, RLS |
| Tự luận chờ mãi/sai gợi ý | `EssayGradingPanel`, attempt detail, prompt parser | configs, answer hash/rubric version, review RPC, grading status |
| Lẫn thi thử/ôn tập | list/prepare/result + `ActiveExamBanner` | lượt làm: `exam_attempts.attempt_mode`; loại đề: `exams.exam_mode` |
| Homework sai tiến độ | homework runner + admin results | homework questions/attempt counters |
| Sai quyền | middleware + page/action + RLS | profiles, classes, site_settings |
| Dashboard sai thống kê | `src/lib/analytics/class-stats.ts` trước, rồi mới tới page | cả exam và homework domains |
| Kiến thức không hiện | `/learn`, theory actions, `KnowledgeTree`, `LessonReader`, `TheoryStages` | theories, blocks, edges, links |
| Math/TikZ lỗi | `MathContent`, `TikzRenderer`, theory LaTeX libs | content/solution/tikz URL |

Lệnh tạo dependency/data neighborhood chính xác hơn:

```powershell
node scripts/ai-index.mjs
node scripts/ai-context.mjs --file src/components/HomeworkRunner.tsx
node scripts/ai-context.mjs --table homework_attempts --depth 1
```

## Hotspot cần thận trọng

- `src/middleware.ts`: auth, role, OTP, timeout và redirect cùng một chỗ.
- `src/lib/theories/actions.ts`: nhiều domain cũ/mới, view/RPC/mastery.
- Các runner: state lớn, autosave, chấm điểm và submit.
- `supabase/migrations/20260721_essay_assisted_grading.sql`: pilot simulation chạm constraint, trigger, RLS và RPC; đã apply/postflight cấu trúc ngày 2026-07-22 nhưng chưa JWT/E2E.
- `supabase/migrations/20260722_runtime_security_hardening.sql`: rebuild policy/grant core, ownership question và RPC capability cho simulation/practice/homework; đã áp, chưa JWT negative test. Nó RENAME `submit_exam_attempt` thành `submit_exam_attempt_trusted_internal` rồi bọc lại, nên sửa hàm chấm phải sửa hàm `_trusted_internal` — xem `docs/SCORING.md`.
- `supabase/migrations/20260806_moet_scoring_scale.sql`: bậc thang Đúng/Sai cho **cả ba luồng chấm**, và trọng số thang Bộ GD&ĐT **chỉ cho đề thi thử** (`exams.scoring_profile = 'moet_standard'`; cột này thêm ở đây, độc lập với `exam_mode`). `CREATE OR REPLACE` ba hàm chấm, nên mọi sửa đổi hàm chấm sau này phải rebase trên file này, không trên 20260721/20260722.
- `src/components/admin/EssayGradingPanel.tsx`: dữ liệu rubric/reference/bài làm đi qua clipboard; không thêm định danh hoặc tự động chốt điểm.
- `src/app/learn/page.tsx`: ghép nhiều bảng/domain trong một client workspace.
- Trang admin exam/question/report: nhiều query và lint debt.
- `database/SUPABASE_SCHEMA.sql`: snapshot lớn nhưng không đồng bộ đầy đủ với migration mới.
