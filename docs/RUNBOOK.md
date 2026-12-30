# Runbook phát triển và vận hành

## 0. Trạng thái migration — đọc trước khi kết luận bất cứ điều gì về schema

Rà lại 2026-09-07 bằng cách gọi thẳng vào database đang chạy, **không** đọc từ
tài liệu. Lý do phải làm việc này: bảng trạng thái cũ nói sai 10/11 dòng, và một
lượt báo cáo dựa vào nó đã kết luận nhầm rằng bốn migration còn đang treo trong
khi cả bốn đã live.

| Migration | Trạng thái | Xác minh bằng |
|---|---|---|
| `20260803` số lượt còn lại ở trang chuẩn bị đề | đã nạp 2026-12-10 | postflight 8/8 = 0, chạy ngay sau khi nạp (`20261210` định nghĩa lại hàm này sau đó) |
| `20260827` homework test phase | đã nạp | hồ sơ 2026-08-28 |
| `20260830` question audit | đã nạp | hai bảng `question_audit_*` đọc được |
| `20260831` audit full check | đã nạp | ba cột `loi_de`, `mo_ta_dap_an`, `mo_ta_loi_giai` |
| `20260901` audit scope | đã nạp | hàm `question_audit_scope_ids` |
| `20260902` audit incremental | đã nạp | `question_audit_select_scope` nhận đủ 8 tham số |
| `20260903` sửa nút Áp dụng | **chưa xác minh được** | cùng chữ ký với bản `20260830`, phải đọc thân hàm |
| `20260904` độ khó tăng dần | đã nạp | `pg_get_functiondef` có `cognitive_level` |
| `20260905` đề ôn tập bỏ đồng hồ | đã nạp | 0 đề practice còn `duration <> 0` |
| `20260906` đề ôn tập bỏ giới hạn lượt | đã nạp | 0 đề practice còn `max_attempts <> 0` |
| `20260907` sửa `class_id` rác | đã nạp | 16/17 hồ sơ khớp `classes.id` |
| `20260908` `get_my_grade` | đã nạp | `to_regprocedure` khác NULL |
| `20260909` sửa lớp của đề | đã nạp | `has_column_privilege(...)` = true |
| `20260910` thêm chương Dãy số | đã nạp | 4 bản ghi `categories` khớp "dãy số"/"cấp số" |
| `20260920` RLS góp ý + nhật ký chống gian lận | **chưa nạp** (viết 2026-09-20) | checklist áp ở mục 8novendecies; sau khi nạp: `to_regprocedure('public.owns_exam_attempt(text)')` khác NULL, và `pg_class.relrowsecurity` của `question_feedbacks` = true |
| `20261027` phân loại đề ở trang chủ | đã nạp 2026-12-10 | postflight 12/12 = 0; `has_column_privilege('anon', 'public.exams', 'grade', 'SELECT')` = true |
| `20261211` đề Công khai là đề thi thử | đã nạp 2026-12-11 | khối tự kiểm cuối migration đạt; phép thử bằng anon key 10/10: đúng 30 đề trường, cả 30 là thi thử 90 phút; mục 8duovicies |
| `20261213` link làm bài cho khách | đã nạp 2026-12-14 | mục 8trevicies; sau khi nạp: `to_regprocedure('public.claim_guest_link(text, text)')` khác NULL, postflight mọi `chan_*` = 0 |
| `20261222` tự luận trong bài tập | đã nạp 2026-12-22 | postflight 7/7 = 0; 14 hàm khớp md5 với bản repo; `to_regprocedure('public.grade_homework_essay(text, text, numeric, text)')` khác NULL; chưa thử bằng tài khoản học sinh thử trên site; mục 8quatervicies |
| `20261223` khoá bảng mã OTP admin | đã nạp 2026-12-23 | RLS bật, `anon`/`authenticated` không còn quyền nào, `anon` đọc bảng bị từ chối 42501, `service_role` vẫn đọc được; chưa gửi thử mã thật qua email; mục 8quinvicies |
| `20261224` cây SGK gắn câu hỏi | đã nạp 2026-12-23 | postflight 7/7 = 0; 4991/4994 câu có bài, 160 liên kết gắn tay còn nguyên; khung, bản đồ, quy tắc, liên kết khớp md5 với máy thử; quyền theo vai trò đã thử trên Primary; code lên site cùng ngày; chưa thử màn hình bằng tài khoản thật; mục 8sexvicies |
| `20261225` chế độ theo từng lượt làm | đã nạp 2026-12-24 | postflight 7/7 = 0; 66 lượt cũ (40 thi thử, 26 ôn tập) giữ nguyên dấu vân tay; luồng làm bài đã thử theo vai trò trên Primary trong khối tự huỷ; chưa thử màn hình bằng tài khoản thật; mục 8septvicies |
| `20261226` khoá 5 bảng lưu trữ cũ | đã nạp 2026-12-24 | postflight = 0; không còn bảng `public` nào chưa bật RLS; mục 8octovicies |
| `20261227` khoá đáp án của khách, quyền theo lớp | đã nạp 2026-12-24 | postflight mọi `chan_*` = 0, dấu vân tay lượt làm không đổi; luồng khách → tài khoản thử trên Primary trong giao dịch tự huỷ 9/9; mục 8novovicies; `to_regprocedure('public.claim_guest_result(text, text)')` khác NULL |
| `20261228` tự luyện theo bài | đã nạp 2026-12-24 | postflight mọi `chan_*` = 0; anon key và bốn nhóm quyền 20/20; mục 8novovicies; `to_regclass('public.lesson_practice_results')` khác NULL |
| `20261229` học sinh tự xoá tài khoản | **chưa nạp** (viết 2026-12-24) | mục 8tricies; sau khi nạp: `to_regprocedure('public.delete_student_account_data(uuid)')` khác NULL, postflight mọi dòng = 0 |
| `20261230` duyệt câu trùng | đã nạp 2026-12-27 | postflight mọi `chan_*` = 0; nội dung 6.812 câu và câu tự luyện của 119 bài khớp dấu vân tay trước và sau; khoá công khai bị từ chối 42501 ở hai bảng và bốn hàm mới; mục 8untricies; `to_regclass('public.question_duplicate_pairs')` khác NULL |
| `20261210` đề Công khai / Riêng | đã nạp 2026-12-10 | postflight đạt; phép thử bằng anon key 9/9 (2026-12-11); `to_regprocedure('public.student_can_open_exam(boolean)')` khác NULL. Nạp xong mọi đề là Riêng: mở Công khai ở `/admin/exams` |

### Cách kiểm, và cái bẫy của từng cách

**Không có bảng lịch sử migration.** Supabase CLI chưa link (`supabase/.temp` không
tồn tại), nên `supabase_migrations.schema_migrations` không phản ánh kho này. Mọi
kết luận phải đến từ **dấu vết của chính migration đó** trên database.

| Loại migration | Kiểm bằng | Bẫy |
|---|---|---|
| tạo bảng / thêm cột | `GET /rest/v1/<bảng>?select=<cột>&limit=0` | tên cột đoán sai thì trả 42703 và trông như "chưa nạp" |
| tạo hàm mới | gọi RPC; `404 PGRST202` là chưa có | phải truyền **đủ và đúng tên** tham số, thiếu thì PostgREST cũng trả PGRST202 |
| đổi chữ ký hàm | gọi với bộ tham số **mới** | nếu chữ ký không đổi thì cách này **không** phân biệt được — phải đọc `pg_get_functiondef` |
| sửa dữ liệu | chạy lại chính câu hậu kiểm trong file | "must_be_zero = 0" cũng đúng khi dữ liệu vốn đã sạch |
| cấp quyền | `has_column_privilege` / `has_table_privilege` | cần kết nối Postgres trực tiếp |

**Kết nối Postgres trực tiếp** (cần cho `pg_get_functiondef`, `pg_policies`,
`information_schema.role_table_grants`): dùng `DATABASE_URL` trong `.env` với
driver `pg`. Máy chủ dự án không có `psql` và repo không phụ thuộc `pg`, nên cài
tạm ra ngoài repo:

```powershell
npm install pg --prefix "$env:TEMP\pgtool"
```

Host `db.<ref>.supabase.co` có lúc **không phân giải được DNS** (đã gặp ngày
2026-09-07, mất giữa buổi và không trở lại). Khi đó chỉ còn đường PostgREST, và
phải nói rõ cái gì kiểm được, cái gì không — đừng chép lại trạng thái cũ trong
tài liệu rồi coi là đã kiểm.

## 1. Yêu cầu

- Windows PowerShell (các lệnh dưới đây) hoặc shell tương đương.
- Node.js 20+; audit này dùng Node 22.21.0, npm 10.9.4.
- Một Supabase project đã có schema tương thích. Repo chưa tự dựng được database trắng.
- npm là package manager chuẩn cho đến khi chủ dự án quyết định khác.

## 2. Cài đặt

```powershell
npm.cmd ci
Copy-Item .env.example .env.local
npm.cmd run dev
```

Không dùng `npm install` chỉ để chạy project nếu không chủ ý cập nhật lockfile. Không cập nhật `package-lock.json` và `pnpm-lock.yaml` cùng lúc.

## 3. Biến môi trường

| Biến | Nơi dùng | Bắt buộc |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Browser + server Supabase | Có |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser + server session client | Có |
| `SUPABASE_SERVICE_KEY` | Enrollment/account creation server-only | Có cho các flow đó |
| `NEXT_PUBLIC_SITE_URL` | OAuth callback origin chuẩn | Production |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Site key Cloudflare Turnstile cho ô chống bot ở đăng ký / đăng nhập (công khai theo thiết kế) | Không; để trống là tắt. Secret key nằm ở Supabase, không ở app: mục 3bis |
| `TURNSTILE_SECRET_KEY` | Secret Turnstile cho form Đăng ký học `POST /api/enrollments` (app tự hỏi Cloudflare, vì form này không qua Supabase Auth). Server-only | Không; trống là không kiểm. Đặt cùng lúc với site key: mục 3bis |
| `RESEND_API_KEY` | Gửi OTP admin | Production nếu OTP bật |
| `EMAIL_FROM` | Sender OTP | Production nếu OTP bật |
| `OCR_PROVIDER`, `OCR_API_KEY`, `OCR_MODEL` | OCR ảnh tự luận, server-only | Không; để trống thì pipeline tắt |
| `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL` | Chấm tự luận theo rubric, server-only | Không; để trống thì pipeline tắt |
| `ESSAY_AI_ENABLED`, `ESSAY_AI_AUTO_FINALIZE` | Hai kill-switch tách rời của pipeline chấm AI | Không; mặc định `false` |
| `ESSAY_AI_CONFIDENCE_MIN`, `ESSAY_AI_MONTHLY_COST_CAP` | Ngưỡng auto-chốt và trần chi phí | Không; thiếu thì fail-closed |
| `ESSAY_AI_MAX_ATTEMPTS_PER_EXAM_PER_DAY` | Mỗi người, mỗi đề tối đa bao nhiêu lượt được AI chấm tự luận trong một ngày giờ VN (`src/lib/essay-ai/daily-exam-limit.ts`) | Không; trống = 1 (thầy chốt 2026-12-14), `0` = bỏ giới hạn |
| `ESSAY_AI_OVERRIDE_MIN_COMPARED`, `ESSAY_AI_OVERRIDE_MAX_CHANGED_RATE`, `ESSAY_AI_OVERRIDE_MAX_SERIOUS_RATE` | Ngưỡng của kill-switch tự động theo mức chấm đè | Không; thiếu hoặc sai định dạng thì dùng mặc định thận trọng (20 / 0.3 / 0.05) |
| `CRON_SECRET` | Bearer token cho `POST /api/essay-ai/grade-queue`, `POST /api/essay-ai/uploads-ttl` và lịch quét câu trùng `POST /api/admin/questions/duplicates/scan` | Có, nếu muốn chạy worker hay lịch quét; thiếu thì gọi bằng token trả 503 |
| `GUEST_AI_MAX_PER_GUEST`, `GUEST_AI_MAX_PER_IP_PER_DAY`, `GUEST_AI_MAX_PER_DAY` | Hạn mức AI cho khách tự vào đề Công khai, đếm theo bài làm (`src/lib/guest/quota.ts`) | Không; mặc định 2 / 5 / 100. `0` là không cấp lượt AI nào cho khách; giá trị sai dùng mặc định |

Không đặt Gemini/DeepSeek/OpenAI key vào biến `NEXT_PUBLIC_*`. Tiền tố đó nhúng giá trị vào bundle trình duyệt, tức là công khai key. Key nào từng chạy với tiền tố đó thì coi như đã lộ — **revoke và cấp lại**, đổi tên biến là không đủ.

Trạng thái pipeline chấm tự động ngày 2026-08-04: đã đủ đường đi đầu-cuối. `src/lib/essay-ai/` có lớp logic thuần và worker (`worker.ts`); `POST /api/essay-ai/grade-queue` là điểm gọi; `/admin/essay-ai` là trang theo dõi chi phí và tỷ lệ chấm đè. Migration `20260804_essay_ai_auto_grading.sql` đã áp; `20260805_essay_ai_usage.sql` **chưa áp** — thiếu nó thì worker không ghi được nhật ký chi phí và dashboard trả 503. Xem mục 8 để nạp và vận hành.

Trạng thái thang điểm ngày 2026-08-05: source đã chuyển sang thang Bộ GD&ĐT cho **đề thi thử** (`src/lib/exam/scoring.ts` + ba trang cấu hình điểm), và migration `20260806_moet_scoring_scale.sql` **đã áp** — postflight 30/30 dòng `must_be_zero = 0`, cột `exams.scoring_profile` và hàm `moet_true_false_score` đều tồn tại, trang tạo đề hết đứt. Chuỗi gọi cũng đã xác minh đủ: wrapper → `_trusted_internal` → hàm bậc thang, không còn tàn dư công thức tuyến tính, và bảng giá trị bậc thang được **gọi thật** ra đúng `0 / 0,1 / 0,25 / 0,5 / 1,0`. Phần chưa phủ là cách đếm số ý đúng bên trong vòng lặp plpgsql — chỉ phép thử end-to-end (bước 6 mục 8) mới đóng được, rủi ro thấp và **chưa chạy**. Bước 5 (rà đề học kì bị backfill nâng nhầm lên `moet_standard`) cũng chưa làm. Đề thi học kì, ôn tập và bài tập về nhà không dùng thang Bộ theo thiết kế; quy trình nạp ở mục 8, thang điểm và phạm vi theo loại đề ở [`SCORING.md`](SCORING.md).

## 3bis. Chống bot ở đăng ký / đăng nhập — Cloudflare Turnstile

**CHƯA BẬT** (code viết 2026-12-11). Supabase Auth là nơi kiểm token; app chỉ lấy
token ở trình duyệt rồi gửi kèm (`src/lib/auth/captcha.ts`,
`src/components/TurnstileWidget.tsx`). Ô kiểm tra có ở `/login`, `/signup` và
form đổi mật khẩu trong `/student/settings` (form này xác minh mật khẩu cũ bằng
một lần đăng nhập lại). Đăng nhập Google, tài khoản admin tạo và nút đặt lại mật
khẩu học sinh không bị ảnh hưởng.

**Thứ tự là bắt buộc.** Bật CAPTCHA ở Supabase trước khi site có ô kiểm tra là
không ai đăng nhập bằng mật khẩu được.

1. **Cloudflare** (gói miễn phí) → Turnstile → Add widget: đặt tên, thêm tên miền
   của site (không ghi `https://`) và `localhost`, chế độ **Managed**. Lấy
   **Site key** và **Secret key**.
2. **Vercel** → Project → Settings → Environment Variables: thêm
   `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = Site key, rồi **deploy lại**: biến
   `NEXT_PUBLIC_*` được nhúng lúc build, đổi biến mà không build lại là chưa có.
   Máy dev: thêm đúng dòng đó vào `.env` (Site key thật, vì máy dev dùng chung
   database và Auth với site).
3. **Kiểm** ở cửa sổ ẩn danh: `/login` có ô Cloudflare báo thành công, nút Đăng
   nhập sáng lên, đăng nhập vẫn được (Supabase chưa kiểm token).
4. **Supabase** → Authentication → Attack Protection (bản cũ: Bot and Abuse
   Protection) → bật **Enable CAPTCHA protection**, chọn **Turnstile by
   Cloudflare**, dán **Secret key**, Save.
5. **Thử ngay** ở cửa sổ ẩn danh: đăng ký một tài khoản thử, đăng nhập bằng mật
   khẩu, đổi mật khẩu trong Cài đặt. Cả ba phải chạy.

**App điện thoại (`exam-web-app-phone`) dùng chung Supabase Auth này.** CAPTCHA đang bật thì
mọi bản app phải được build với `EXPO_PUBLIC_TURNSTILE_SITE_KEY` = cùng Site key ở bước 1. Bản app
thiếu biến đó chỉ còn đăng nhập Google. Đổi Site key nghĩa là phải build và phát lại app, nên đừng
xoá widget cũ trước khi học sinh đã cập nhật.

**Gỡ khẩn cấp:** tắt CAPTCHA ở Supabase (bước 4) là đủ, đăng nhập chạy lại ngay;
ô kiểm tra vẫn hiện nhưng token bị bỏ qua. Muốn bỏ hẳn ô kiểm tra thì xoá biến ở
bước 2 rồi deploy lại.

Thử giao diện ở máy dev khi Supabase CHƯA bật CAPTCHA: đặt
`NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA` (key thử của Cloudflare,
luôn qua; `2x00000000000000000000AB` luôn chặn; `3x00000000000000000000FF` luôn
bắt bấm). Token của key thử không qua được secret thật, và đừng bao giờ dán secret
thử vào Supabase: làm vậy là token nào cũng qua.

**Form Đăng ký học** (`/api/enrollments`, nút nổi góc phải và khối cuối trang
chủ, từ 2026-12-14) không đi qua Supabase Auth nên app tự kiểm token với
Cloudflare. Ở bước 2 thêm luôn `TURNSTILE_SECRET_KEY` = **Secret key** (cùng
secret dán ở bước 4) vào Vercel. Đặt secret mà chưa có site key là form từ chối
mọi đơn; có site key mà chưa có secret thì form có ô kiểm tra nhưng server chưa
kiểm. Thử ở bước 5: gửi một đơn đăng ký học, đơn phải hiện ở `/admin/enrollments`.

**Supabase Auth → Rate Limits** (cùng trang Attack Protection): giữ mức mặc định
hoặc siết "Sign-ups and sign-ins" theo IP. Trường học dùng chung một IP Wi-Fi, nên
đừng siết dưới khoảng 30 lần/5 phút cho đăng nhập.

**Nhánh `feat/link-khach`** (khách làm đề không cần tài khoản) dùng anonymous
sign-in. Bật CAPTCHA ở Supabase là `signInAnonymously` cũng phải kèm token; xem
lại nhánh đó trước khi gộp nếu CAPTCHA đã bật.

Đã vá 2026-12-14: `POST /api/auth/signup` không còn tự đọc `profiles` để báo
"Email này đã được đăng ký" TRƯỚC khi Supabase kiểm token. Email trùng giờ chỉ
được báo sau khi token đạt, nên bot không qua ô kiểm tra thì không dò được email
nào đã có tài khoản.

## 4. Lệnh phát triển

```powershell
npm.cmd run dev
npx.cmd tsc --noEmit --incremental false
npm.cmd run lint
npm.cmd run build
npm.cmd run start
npm.cmd test
```

Script theo miền (tất cả đọc `.env`; loại có ghi dữ liệu đều **mặc định chạy thử**,
phải thêm `--ghi`):

| Lệnh | Việc |
|---|---|
| `tikz:svg -- --chapters "<kho LaTeX>"` | dựng SVG cho hình TikZ, xem mục 12 |
| `tikz:review` | bảng đối chiếu hình với trang PDF gốc |
| `theories:import -- --chapters "<kho LaTeX>"` | nhập bài lý thuyết từ LaTeX, xem mục 13 |
| `theories:check-math` | chạy MathJax thật trên `content_md` đã nạp |
| `theories:publish` | xuất bản bài nháp + chấm sao độ khó |
| `questions:classify-rules` | phân loại ngân hàng câu hỏi bằng lớp luật |
| `questions:duplicates` | dò câu hỏi trùng, xem [`DUPLICATE_SCAN_PLAN.md`](DUPLICATE_SCAN_PLAN.md) |
| `questions:duplicates:check` | kiểm luật dò trùng trên bản sao `app.db`, chạy sau mỗi lần sửa luật |
| `exams:check-practice` | soát cấu hình đề ôn tập |
| `ai:index` / `ai:context` / `ai:rag` | đóng gói ngữ cảnh cho AI, xem mục 5 |

Baseline **đo lại 2026-09-07**:

- Typecheck: **pass**, 0 lỗi.
- Test: **918/918 pass**, đo lại 2026-12-28 (`node --experimental-strip-types --test "src/**/*.test.ts"`, ~7 giây).
- Lint: **fail — 56 error, 112 warning trên 67 file**, đo lại 2026-12-27 (2026-09-07 là
  68 error, 124 warning). Nợ lint đang giảm chứ không tăng.
- Production build pass; Next.js 16 cảnh báo nên chuyển convention `middleware`
  sang `proxy` trong một thay đổi auth được kiểm thử riêng.
- Vẫn **không có CI**. Mọi phép kiểm là do người chạy tay, nên nhớ ghi lại số đo
  vào tài liệu khi nó đổi — đây chính là chỗ tài liệu hay nói sai nhất.

Khi repo còn lint debt, luôn lint file sửa:

```powershell
npx.cmd eslint src/path/file.tsx
```

Không tắt rule hoặc thêm `any` để né lỗi. Ghi số lỗi trước/sau nếu file đã có debt.

## 5. AI index/context pack

```powershell
node scripts/ai-index.mjs
node scripts/ai-context.mjs --route /learn
node scripts/ai-context.mjs --table question_knowledge_links --depth 1
node scripts/ai-context.mjs --file src/middleware.ts
node scripts/ai-context.mjs --changed --max-bytes 400000
```

- Index và pack nằm trong `.ai-cache/`, không commit.
- `ai-context` mặc định làm mới index; dùng `--no-refresh` chỉ khi cần giữ snapshot. `--table` đưa migration/schema định nghĩa object lên trước các nơi gọi trong TypeScript.
- `ai/project.manifest.json` là metadata được review thủ công; cập nhật khi domain/access rule thay đổi.
- Script không đọc `.env`, `.next`, dependency, submodule hoặc cache tool ngoài.

### RAG semantic cục bộ (tùy chọn, ưu tiên khi yêu cầu rộng)

RAG này chỉ hỗ trợ Codex tìm file liên quan; không phải tính năng AI của website. Nó dùng Ollama trên chính máy, lưu vector tại `.ai-cache/rag/` và không gửi source/code sang dịch vụ bên ngoài.

```powershell
# Cài Ollama một lần theo hướng dẫn chính thức, sau đó:
ollama pull nomic-embed-text
node scripts/ai-rag.mjs doctor
node scripts/ai-rag.mjs index
node scripts/ai-rag.mjs query "RLS homework teacher" --top 6 --max-bytes 60000
```

- RAG chỉ trả excerpt có đường dẫn và dòng, dùng để chọn seed. Bước tiếp theo vẫn là `node scripts/ai-context.mjs --file <seed> --max-bytes 120000` để lấy dependency/data neighborhood có kiểm soát.
- `index` tái dùng embedding của chunk không đổi; chỉ chunk thay đổi mới gọi Ollama. Nếu đổi embedding model, chạy lại `index` với đúng `--model`.
- Endpoint bị giới hạn ở `127.0.0.1`, `localhost` hoặc `::1`; không cấu hình endpoint cloud. Không tự cài Ollama hoặc tự tải model trong workflow.
- Nếu Ollama chưa chạy/model chưa có, `doctor` báo lệnh cần chạy. Đây là optional fallback, không chặn `ai-context` hiện có.

## 6. Smoke test route

Chạy dev server rồi kiểm tra tối thiểu:

```powershell
curl.exe -I http://127.0.0.1:3000/
curl.exe -I http://127.0.0.1:3000/login
curl.exe -I http://127.0.0.1:3000/learn
curl.exe -I http://127.0.0.1:3000/admin
```

Kỳ vọng khi chưa đăng nhập:

- `/` và `/login`: không redirect sang login.
- `/learn`, `/admin` và các route học: redirect về `/login`.
- API phải trả 401/403/405 theo method/role, không chỉ dựa vào middleware.

Middleware gọi Supabase auth trước khi xử lý hầu hết route; nếu mạng/Supabase không truy cập được, request local có thể treo hoặc fail. Phân biệt lỗi app với lỗi kết nối dịch vụ.

## 7. Checklist theo loại thay đổi

### UI/page thông thường

1. Typecheck.
2. Lint file thay đổi.
3. Desktop + mobile, light + dark.
4. Trạng thái loading/empty/error.
5. Nội dung tiếng Việt và MathJax/TikZ nếu có.

### Route/layout/middleware

1. Build production.
2. Smoke public/auth/student/admin.
3. Test redirect loop, missing profile, đổi mật khẩu, OTP. Với đổi mật khẩu bắt buộc: direct PostgREST update `profiles.must_change_password=false` bằng JWT student phải bị từ chối; chỉ `POST /api/auth/change-password` sau khi Supabase Auth đổi mật khẩu thành công mới được clear cờ.
4. Test user role khác và URL trực tiếp.

### Exam/practice/homework

1. Ba question type cũ; với simulation essay kiểm tra thêm loại thứ tư `essay`, blank essay và nhiều essay.
2. Create/resume/reload/autosave/submit hai lần/hết giờ.
3. Không lộ answer key/lời giải trước policy.
4. Không giả mạo score/user/status từ client.
5. Chế độ của lượt (`attempt_mode`) đúng ở list, prepare, active banner, result, lịch sử, thống kê, leaderboard.

### Database/RLS/API

1. Không sửa migration đã áp dụng.
2. Test trên project tạm.
3. 401 chưa auth, 403 sai role, cross-user/cross-class bị chặn.
4. Transaction rollback và idempotency.
5. Generate/update Database types sau schema change.

## 8. Pilot tự luận: staging và smoke test

**Chạy SQL bằng gì.** Mọi file trong `supabase/` chạy được bằng Supabase SQL Editor (dán trọn file, một lần) hoặc `psql`. Đừng dùng meta-command của `psql` (`\echo`, `\i`, `\d`) trong file mới — Editor không hiểu và báo lỗi syntax ngay dòng đó; dùng `SELECT 'tiêu đề' AS muc;` để in mốc. Tương tự, đừng để kết luận quan trọng chỉ nằm trong `RAISE NOTICE`: Editor không hiện notice, nên phải lặp lại kết luận thành một dòng `SELECT` mới thấy được. Preflight/rollback của `20260806` từng vi phạm cả hai điều này và đã sửa ngày 2026-08-05.

`20260721_essay_assisted_grading.sql` và backfill cấu hình sáu câu essay legacy `20260723_essay_legacy_config_backfill.sql` đã được áp trên Primary Database ngày 2026-07-22. Hậu kiểm tương ứng đạt 20/20 và 8/8 dòng `must_be_zero=0`. Kết quả này xác nhận cấu trúc/dữ liệu được kiểm tra, chưa thay thế negative test bằng JWT/E2E thật. Hardening `20260722_runtime_security_hardening.sql` **cũng đã được áp** — xác minh live ngày 2026-08-06 bằng `to_regprocedure`: `submit_exam_attempt_trusted_internal`, `can_edit_homework_question_links` và `get_my_safe_bookmarks` đều tồn tại, và cả ba chỉ được định nghĩa trong file đó. Phần còn thiếu là JWT negative test và E2E, không phải migration. Không chạy `database/SUPABASE_SCHEMA.sql`.

### Hồ sơ migration essay đã áp

Không chạy lại `20260721_essay_assisted_grading.sql` hoặc `20260723_essay_legacy_config_backfill.sql` để “thử lại”. Giữ output hậu kiểm và backup ngày 2026-07-22 làm hồ sơ vận hành. Các query dưới đây chỉ đọc, chỉ dùng khi cần chẩn đoán/đối chiếu catalog; không đưa output chứa dữ liệu nhận dạng lên chat công khai.

Constraint role trên database live hiện chỉ cho `admin|student`. Không thêm `teacher` trong cutover hardening; role matrix và dữ liệu teacher phải được thiết kế/test riêng. Mục cutover 20260722 bên dưới **giữ lại làm hồ sơ**: migration đó đã áp, đừng chạy lại; đọc nó khi cần hiểu trạng thái database live chứ không phải để thực hiện.

Kiểm tra catalog tối thiểu khi cần:

```sql
select table_name, column_name
from information_schema.columns
where table_schema = 'public'
  and table_name in ('questions', 'exam_attempts', 'student_answers', 'question_grading_configs', 'essay_grading_reviews')
order by table_name, ordinal_position;

select proname
from pg_proc
where proname in ('create_essay_question', 'submit_exam_attempt', 'review_essay_answer');
```

### Negative tests bắt buộc

- Chưa auth không gọi được ba RPC.
- Student không tạo essay config, không review và không sửa trực tiếp `score`, `is_correct`, `grading_status` hoặc tổng điểm simulation.
- Student A không submit attempt của student B; practice attempt bị `UNSUPPORTED_EXAM_MODE`.
- Trên Primary hiện tại, exact admin mới là actor staff có role hợp lệ. Chỉ chạy case teacher sai/đúng lớp sau khi role matrix và fixture teacher được phê duyệt; không nới constraint chỉ để chạy test.
- JSON AI sai `grading_ref`, rubric version, criterion, confidence hoặc giới hạn điểm bị client parser/RPC từ chối.
- Submit lần hai idempotent; refresh khi pending không tạo answer/review trùng.

### Smoke workflow thủ công

1. Admin vào `/admin/questions/essay/new`, tạo một câu với rubric có tổng bằng điểm tối đa. Chỉ smoke bằng teacher khi role matrix/live fixture teacher đã được phê duyệt.
2. Tạo đề ở `/admin/exams/create`: lọc theo chương/chuyên đề, tích chọn câu, chọn `simulation`. Xác nhận `practice` bị chặn nếu tập câu đã chọn có essay.
3. Student làm đủ bốn loại câu, nhập essay văn bản/LaTeX và submit.
4. Xác nhận network simulation không có `answers.is_correct`, `solution` hoặc đáp án short-answer. Dùng session student thử query trực tiếp `answers.is_correct`, đáp án short-answer và `questions.solution`; nếu database runtime còn cho đọc thì dừng rollout và sửa GRANT/RLS. Gói chấm không được có profile/email/lớp; result hiện “Đang chờ chấm tự luận” và chưa có điểm tổng.
5. Admin results chọn “Duyệt chấm”, mở attempt, copy gói chấm và kiểm tra không có định danh. Nếu bài tự chứa PII, loại bỏ trước khi gửi AI ngoài.
6. Dán một JSON `essay-grade-result.v1`; kiểm tra parser, sửa điểm/feedback và nhấn duyệt.
7. Student refresh: feedback cuối xuất hiện, `pending_grading_count=0`, `grading_status='completed'`, điểm thang 10 khớp tổng điểm thô.
8. Lặp với blank essay, hai essay, JSON `needs_human_review` và cập nhật một điểm đã duyệt.

Sau smoke, chạy typecheck, targeted lint, build và browser QA desktop/mobile, light/dark. Chi tiết state/JSON/privacy ở [`ESSAY_GRADING.md`](ESSAY_GRADING.md).

### Cutover 20260722 — hồ sơ, đã hoàn tất

> **Đã áp xong.** `20260722_runtime_security_hardening.sql` đã có trên Primary (xác minh 2026-08-06, xem mục 8 đầu). Các bước dưới đây là **hồ sơ lịch sử**, không phải việc cần làm. Đừng chạy lại migration hay repair script; muốn sửa gì thì tạo migration forward mới.

Đây là cutover bảo trì, không phải zero-downtime. `20260721` và `20260723` đã commit trên Primary ngày 2026-07-22 và **không nằm trong danh sách cần chạy lại**. Không cho học sinh làm bài trong toàn bộ phần cutover còn lại.

1. Chờ review candidate `20260722_runtime_security_hardening.sql` r4 hoàn tất. Backup database/project, ghi lại thời điểm khôi phục và đóng website hoặc chặn bắt đầu/nộp bài mới. Lần chạy r3 ngày 2026-07-24 đã rollback toàn bộ vì Supabase từ chối lưu custom GUC trong `ALTER FUNCTION`; r4 dùng reset transaction-local ở entry/success/exception.
2. Chạy [`../supabase/preflight/20260722_runtime_security_hardening_preflight.sql`](../supabase/preflight/20260722_runtime_security_hardening_preflight.sql) **từng block được đánh số**. Quan hệ/cột/unique key phải tương thích và mọi invariant `must_be_zero` phải bằng 0. Block RLS parent là inventory vì r4 sẽ enable/rebuild policy trong cùng transaction; `rls_enabled=false` tự nó không đủ kết luận pass/fail, nhưng thiếu bảng, trust anchor sai, policy/grant không hiểu rõ, owner question mồ côi, trọng số liên kết không dương hoặc dữ liệu owner/class bất hợp lệ đều là blocker. Review thủ công `classes`, `exams`, `homeworks`, assignments, recipients và `site_settings`; inventory legacy RPC phải được lưu lại và mọi callable legacy sẽ phải về 0 ở postflight. Constraint live chỉ cho `admin|student`; không tự nới role trong cutover này.
   - Snapshot live ngày 2026-07-24 xác nhận đúng một đề legacy `exams.exam_mode='homework'` đang public nhưng không có attempt/answer, cùng đúng một attempt simulation `in_progress` của đề chưa publish và không có answer. Chủ dự án đã xác nhận xóa cả hai để dựng lại sau. Bản không ghi dữ liệu bền vững [`../supabase/repair/20260723_runtime_security_hardening_blocker_preview.sql`](../supabase/repair/20260723_runtime_security_hardening_blocker_preview.sql) vẫn là bước đối chiếu trước cleanup; block 6 đã trả cả ba giá trị bằng 0.
   - Sau backup và khi toàn bộ website đang maintenance, chạy [`../supabase/repair/20260723_runtime_security_hardening_blocker_cleanup.sql`](../supabase/repair/20260723_runtime_security_hardening_blocker_cleanup.sql). File đã pin sẵn ba ID live đã xác minh, yêu cầu đề legacy vẫn là `homework` public, đề đó vẫn không có attempt, attempt nháp vẫn thuộc đúng đề simulation chưa publish và vẫn có 0 answer. Script kiểm tra allowlist FK và DELETE trigger trên toàn bộ relation bị xóa. Nó có thể xóa `exam_questions`, `assignment_knowledge_targets`, `exam_analytics`, `exam_assignments`, cùng attempt nháp và log/feedback liên quan; không xóa row dùng chung trong `questions`/`answers`.
   - Cleanup không phải lệnh bypass. Chỉ khi transaction báo `COMMIT` thành công và ba output cuối đều `must_be_zero=0` mới chạy lại **toàn bộ** preflight; không bỏ qua các gate còn lại.
3. Chỉ khi review r4 và bước 2 đạt, chạy toàn bộ [`../supabase/migrations/20260722_runtime_security_hardening.sql`](../supabase/migrations/20260722_runtime_security_hardening.sql) trong một lần. Migration này khóa RLS/grant cũ, thu hồi RPC legacy và thêm RPC mà source mới cần.
4. Deploy **đúng source cùng phiên bản** ngay sau khi migration commit. Không mở lại website giữa bước 3 và 4: source cũ không tương thích với RLS mới, còn source mới phụ thuộc RPC mới.
5. Chạy toàn bộ [`../supabase/preflight/20260722_runtime_security_hardening_postflight.sql`](../supabase/preflight/20260722_runtime_security_hardening_postflight.sql). Final structural gate phải trả toàn bộ `must_be_zero=0`.
6. Test bằng session/JWT thật của anon, student basic/full và admin. Chỉ test teacher đúng/sai lớp sau khi có role matrix và fixture teacher hợp lệ; không nới constraint live để tạo đường tắt cho cutover.
7. Smoke simulation, practice, homework, result, leaderboard, bookmark và complete-profile; chỉ mở lại website khi mọi kiểm tra đạt.

Nếu bước 3 đã commit nhưng app chưa thể chạy, giữ maintenance và dùng [`../supabase/rollback/20260722_runtime_security_hardening_lockdown.sql`](../supabase/rollback/20260722_runtime_security_hardening_lockdown.sql) để fail-closed trong lúc sửa hoặc restore backup. File này cố ý **không** phục hồi policy rộng/insecure trước đó.

Không drop constraint/type essay khi đã có dữ liệu phụ thuộc. Không chạy lại migration đã commit để “thử lại”; tạo forward fix mới hoặc restore backup đã kiểm chứng.

### Nạp migration AI tự chấm tự luận (20260804)

`20260804_essay_ai_auto_grading.sql` **không** phụ thuộc cutover 20260722 ở trên; nó chỉ cần 20260721 (đã live từ 2026-07-22). Vì vậy chạy được ngay mà không phải chờ hardening.

Migration này **không tự bật tính năng**. Nó chỉ tạo đường ghi điểm; việc gọi RPC do biến môi trường `ESSAY_AI_ENABLED`/`ESSAY_AI_AUTO_FINALIZE` điều khiển. Nạp xong, hệ thống chạy y như cũ cho tới khi bạn bật cờ.

Thứ tự:

1. Backup database và ghi lại thời điểm khôi phục.
2. Chạy [`../supabase/preflight/20260804_essay_ai_auto_grading_preflight.sql`](../supabase/preflight/20260804_essay_ai_auto_grading_preflight.sql). Mọi `must_be_zero` phải bằng 0. Ghi lại số bài đang `pending_review` để đối chiếu sau.
3. Chạy toàn bộ [`../supabase/migrations/20260804_essay_ai_auto_grading.sql`](../supabase/migrations/20260804_essay_ai_auto_grading.sql) trong một lần.
4. Chạy [`../supabase/preflight/20260804_essay_ai_auto_grading_postflight.sql`](../supabase/preflight/20260804_essay_ai_auto_grading_postflight.sql). Đặc biệt chú ý dòng `authenticated_can_call_ai_rpc`: khác 0 nghĩa là học sinh tự chấm điểm được, phải thu hồi quyền ngay.
5. Làm sáu test hành vi A–F ghi ở cuối file postflight. Bốn test quan trọng nhất: student gọi RPC phải bị từ chối; gọi hai lần cùng payload phải idempotent; giáo viên chấm đè lên điểm AI phải thành công; AI không được ghi đè bài giáo viên đã duyệt.

Chỉ sau khi cả 5 bước đạt mới đặt `ESSAY_AI_ENABLED=true`. `ESSAY_AI_AUTO_FINALIZE=true` đã bật ngày 2026-08-06 theo quyết định chủ dự án — cờ đó là thứ khiến điểm máy hiện ra với học sinh. Nó **không** tự chốt bài nào cho tới khi có 20 bài AI chấm được giáo viên duyệt lại; cổng `override-guard.ts` giữ mọi bài ở `pending_review` trước mốc đó.

Gỡ tính năng: đặt `ESSAY_AI_AUTO_FINALIZE=false` rồi restart là đủ để dừng ngay, không mất dữ liệu. Chỉ chạy [`../supabase/rollback/20260804_essay_ai_auto_grading_rollback.sql`](../supabase/rollback/20260804_essay_ai_auto_grading_rollback.sql) khi cần gỡ hẳn cấu trúc; file đó đưa mọi điểm AI về trạng thái chờ chấm, tức là học sinh đang thấy điểm sẽ mất điểm — báo cho họ trước.

### Nạp migration nhật ký chi phí AI (20260805)

`20260805_essay_ai_usage.sql` tạo bảng `essay_ai_usage` và hàm `essay_ai_month_to_date_cost()`. Thuần thêm mới, không `CREATE OR REPLACE` hàm nào, nên **không phụ thuộc cutover 20260722**.

Bắt buộc trước khi chạy worker: worker insert một dòng usage cho mỗi lượt gọi provider (kể cả lượt lỗi), và đó là nguồn duy nhất cho trần chi phí `ESSAY_AI_MONTHLY_COST_CAP`. Thiếu bảng thì cap đếm 0 và dashboard `/admin/essay-ai` trả 503.

1. [`../supabase/preflight/20260805_essay_ai_usage_preflight.sql`](../supabase/preflight/20260805_essay_ai_usage_preflight.sql) — mọi `must_be_zero` phải bằng 0.
2. [`../supabase/migrations/20260805_essay_ai_usage.sql`](../supabase/migrations/20260805_essay_ai_usage.sql) chạy một lần.
3. [`../supabase/preflight/20260805_essay_ai_usage_postflight.sql`](../supabase/preflight/20260805_essay_ai_usage_postflight.sql) — chú ý dòng kiểm quyền: `anon`/`authenticated` phải không đọc được bảng này. Nó chứa `ai_score` gắn với `student_answer_id`, học sinh đọc được là thấy điểm trước khi công bố.

Rollback: [`../supabase/rollback/20260805_essay_ai_usage_rollback.sql`](../supabase/rollback/20260805_essay_ai_usage_rollback.sql). Nó xoá nhật ký chi phí, không xoá điểm.

### Nạp migration thang điểm Bộ GD&ĐT (20260806)

`20260806_moet_scoring_scale.sql` đưa cách chấm **đề thi thử** về thang chính thức: trắc nghiệm **0,25**, Đúng/Sai **1,0**, trả lời ngắn **0,5**, tự luận bằng **tổng thang điểm rubric**. Bậc thang Đúng/Sai (**1,0 / 0,5 / 0,25 / 0,1 / 0** theo số ý đúng) áp cho **mọi** loại đề. Nền tảng và lý do đầy đủ ở [`SCORING.md`](SCORING.md) — đọc trước khi chạy, đặc biệt mục "Thang Bộ áp cho loại đề nào".

Migration này **có sửa dữ liệu** (thêm cột `exams.scoring_profile`, nâng đề `exam_mode = 'simulation'` hiện có lên `moet_standard`, backfill `exam_questions.score` và `exams.total_score`), khác với 20260804/20260805 chỉ thêm cấu trúc. Nó phụ thuộc `20260721` **và** `20260722`, cả hai đã live.

**Backfill chỉ chạm đề `moet_standard`.** Đề ôn tập giữ `custom` và giữ nguyên trọng số — trọng số 1 mỗi câu của chúng là một ma trận điểm hợp lệ, ghi đè nó là tự ý đổi cách chấm của giáo viên. Sau migration, đề thi học kì mới cũng là `simulation` + `custom`, nên **không được suy hồ sơ điểm từ `exam_mode`** nữa; câu `UPDATE` trong migration là lần duy nhất hai cột này được nối với nhau, dành cho dữ liệu tạo trước khi có cột.

Điều dễ làm sai nhất: `20260722:1195-1205` RENAME `submit_exam_attempt` thành `submit_exam_attempt_trusted_internal` rồi bọc lại. Thân hàm chấm thi thử đang chạy là hàm `_trusted_internal`, nên `20260806` `CREATE OR REPLACE` đúng hàm đó và **không chạm** wrapper. Sửa wrapper là mất gating công bố điểm.

Thứ tự:

1. Backup database và ghi lại thời điểm khôi phục. Chặn nộp bài trong lúc chạy — backfill đổi `exam_questions.score` của đề đang dùng, một attempt nộp giữa lúc migration chạy sẽ lấy trọng số nửa cũ nửa mới.
2. Chạy [`../supabase/preflight/20260806_moet_scoring_scale_preflight.sql`](../supabase/preflight/20260806_moet_scoring_scale_preflight.sql). Mọi `must_be_zero` phải bằng 0. Ghi lại số đếm `exam_questions` theo `question_type` và `score` hiện tại — đó là số để đối chiếu ở bước 4, và cũng là số cần khi phải rollback.
3. Chạy toàn bộ [`../supabase/migrations/20260806_moet_scoring_scale.sql`](../supabase/migrations/20260806_moet_scoring_scale.sql) trong một lần.
4. Chạy [`../supabase/preflight/20260806_moet_scoring_scale_postflight.sql`](../supabase/preflight/20260806_moet_scoring_scale_postflight.sql). Bảng kết luận `must_be_zero` (30 dòng) là **câu lệnh cuối file** có chủ ý — Supabase SQL Editor chỉ hiện kết quả của câu cuối cùng, nên để nó ở giữa thì chạy xong chỉ thấy bảng ảnh chụp và không biết đạt hay không. Muốn xem các bảng ảnh chụp ở trên thì bôi đen riêng từng câu rồi Run, hoặc chạy bằng `psql`. Ngoài các dòng `must_be_zero`, chú ý hai chỗ: bảng kiểm bậc thang `moet_true_false_score(1, k, 4)` với k = 0..4 phải ra đúng `0 / 0,1 / 0,25 / 0,5 / 1,0`; và dòng kiểm 6 config rubric vẫn khớp `exam_questions.score` của câu tự luận — backfill cố ý **không chạm** dòng essay, lệch ở đây nghĩa là cổng `ESSAY_RUBRIC_SCORE_MISMATCH` sẽ chặn học sinh nộp bài. Hai bảng ảnh chụp `exam_attempts`/`student_answers` **không** phải kiểm bằng 0: chúng phải **giống hệt preflight** (240 dòng, `tong_score` 6,50, `tong_max_score` 240,00 — xác minh 2026-08-05).
5. **Rà lại phân loại đề.** `SELECT id, title, exam_mode, scoring_profile FROM public.exams ORDER BY created_at;` — mọi đề `simulation` cũ giờ là `moet_standard`. Nếu có đề vốn là **thi học kì** bị nâng lên theo, đưa về `custom` và trả trọng số về giá trị giáo viên muốn; cột này **không** có `UPDATE` cho client nên phải làm bằng SQL, câu lệnh mẫu ở [`SCORING.md`](SCORING.md).
6. **Phép thử quyết định — không bỏ qua.** Nộp một attempt thử với đúng **3/4 ý** một câu Đúng/Sai, rồi đọc `student_answers.score`. Kỳ vọng **0,5**. Nếu ra **0,75** thì migration chưa vào đúng thân hàm đang chạy (xem cảnh báo wrapper ở trên) — dừng lại, đừng mở lại website. Làm thêm 2/4 → 0,25 và 1/4 → 0,1.
7. Lặp phép thử 3/4 ý cho **ôn tập** (`submit_practice_attempt` → 0,5) và **bài tập về nhà** (`check_homework_answer` → 0,5). Trước migration, bài tập về nhà cho **0** vì không có điểm thành phần, nên bước này chứng minh được thay đổi đã vào. Cả hai luồng đều là `custom` — bậc thang không phụ thuộc hồ sơ điểm, chỉ trọng số mới phụ thuộc.
8. Kiểm hàng rào 4 ý ở **cả hai lớp**, và chỉ trên đề `moet_standard`: đưa một câu Đúng/Sai 3 ý vào đề thi thử trên UI → báo lỗi rõ; rồi `INSERT` trực tiếp vào `exam_questions` bằng SQL → trigger raise `TRUE_FALSE_MUST_HAVE_FOUR_STATEMENTS`. Chỉ kiểm UI thì không biết trigger có chạy hay không. Rồi làm cùng phép thử trên một đề `custom` → phải **cho qua**; trigger chặn ở đó là bug, vì đề học kì được phép có câu 2–3 ý.
9. Đọc lại `exam_attempts.score` của 14 attempt cũ → **không dòng nào đổi** (attempt có điểm thật là 3,1 / earned 6,5 / max 21). Migration không chạm điểm cũ theo chủ ý; xem mục "Điểm cũ không được tính lại" trong [`SCORING.md`](SCORING.md).
10. Đăng nhập tài khoản học sinh, thử `UPDATE exam_questions SET score = 99` → permission denied. Thử luôn `UPDATE exams SET scoring_profile = 'custom'` → cũng phải denied, vì cột này chỉ được grant `INSERT`. Bắt buộc theo `AGENTS.md` mục 8 vì migration này chạm đường ghi trọng số.

Rollback: [`../supabase/rollback/20260806_moet_scoring_scale_rollback.sql`](../supabase/rollback/20260806_moet_scoring_scale_rollback.sql) khôi phục ba hàm chấm về công thức tuyến tính, `DROP` trigger và hàm bậc thang, đưa mọi `score` không-tự-luận về 1 và đồng bộ lại `total_score`. **Backfill là mất mát thông tin:** file không lưu giá trị `score` từng dòng trước đó — phục hồi được chính xác chỉ vì giá trị cũ đồng loạt là 1. Nếu đã dùng trang cấu hình điểm sửa trọng số sau khi migration chạy, rollback sẽ **mất** các giá trị đã sửa. Rollback cũng không hoàn nguyên điểm của attempt nộp sau migration; những attempt đó giữ điểm theo thang Bộ.

### Nạp migration ảnh chụp chất lượng OCR (20260807)

`20260807_essay_ocr_snapshots.sql` đóng một **fail-open** trong pipeline chấm AI. Trước nó, học sinh chụp ảnh bài làm → `/api/essay-ai/ocr` đọc bằng Gemini → text đổ thẳng vào ô nhập, còn `confidence`/`warnings` chỉ hiện trên màn hình rồi mất. Worker vì thế truyền `ocr: null`, và nhánh `if (ocr)` trong `auto-finalize.ts` **bỏ qua toàn bộ khối kiểm OCR** — ba trigger `low_ocr_confidence`, `math_region_uncertain`, `ocr_warning` không bao giờ chạy. Với môn Toán, Gemini đọc nhầm `-2x` thành `2x` là đủ đảo ngược kết luận, và AI sẽ chấm bài sai đó một cách tự tin vì nó chấm đúng theo cái nó thấy.

Migration chỉ **tạo mới** (một bảng + một index, không hàm nào), nên không phụ thuộc thứ tự với migration nào khác và không có nguy cơ ghi đè.

Phần source đi kèm đã xong trong cùng đợt: route ghi snapshot, worker đọc lên, và `FinalizeInput.ocr` đổi từ `OcrResult | null` sang union ba trạng thái (`typed` / `scanned` / `scanned_snapshot_missing`) — `null` cũ mang cả nghĩa "gõ tay" lẫn "mất dấu vết" nên không nhánh nào chặn được.

Thứ tự:

1. Chạy [`../supabase/preflight/20260807_essay_ocr_snapshots_preflight.sql`](../supabase/preflight/20260807_essay_ocr_snapshots_preflight.sql). Mọi `must_be_zero` phải bằng 0.
2. Chạy toàn bộ [`../supabase/migrations/20260807_essay_ocr_snapshots.sql`](../supabase/migrations/20260807_essay_ocr_snapshots.sql) trong một lần.
3. Chạy [`../supabase/preflight/20260807_essay_ocr_snapshots_postflight.sql`](../supabase/preflight/20260807_essay_ocr_snapshots_postflight.sql). Chú ý ba dòng dễ hiểu sai: `quyen_ro_ri_cho_client` = 0 nghĩa là `anon`/`authenticated` **không** có quyền nào (đúng ý muốn — học sinh đọc được bảng này là biết bài mình có bị gắn cờ chất lượng thấp hay không); `service_role_thua_quyen_sua` = 0 nghĩa là service_role **không** có UPDATE/DELETE/TRUNCATE (nhật ký không được sửa sau khi ghi); `rls_chua_bat_hoac_chua_force` = 0 đòi cả `relrowsecurity` lẫn `relforcerowsecurity`.

   **Đã biết: dòng `service_role_thua_quyen_sua` trả về 2 khi chạy lần đầu trên Primary Database (2026-08-07).** Không phải false positive. `20260807` chỉ `REVOKE ALL ... FROM PUBLIC, anon, authenticated` rồi `GRANT SELECT, INSERT TO service_role`, tin rằng "không grant UPDATE/DELETE" nghĩa là không có. Nhưng project Supabase mặc định có `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role`, nên **mọi bảng mới trong `public` sinh ra đã có ALL cho bốn role đó** — câu `GRANT` chỉ là no-op, và service_role không nằm trong danh sách `REVOKE` nên giữ nguyên ALL. Câu `REVOKE` gỡ được anon/authenticated, vì thế `quyen_ro_ri_cho_client` vẫn đúng bằng 0.

   Sửa bằng [`../supabase/migrations/20260808_essay_ocr_snapshots_lock_append_only.sql`](../supabase/migrations/20260808_essay_ocr_snapshots_lock_append_only.sql) — xem mục ngay dưới. Sau khi áp nó, chạy lại postflight 20260807 thì dòng đó về 0. **Không sửa thẳng file `20260807`** (`AGENTS.md` mục 2: migration đã chạy thì không sửa).

   Postflight `20260807` đã được sửa để đếm thêm `TRUNCATE`/`REFERENCES`/`TRIGGER` và thêm dòng `service_role_la_chu_so_huu`. `TRUNCATE` là lỗ bản đầu bỏ sót: nó xoá sạch bảng mà **không cần** quyền `DELETE`, nên gỡ UPDATE/DELETE mà bỏ TRUNCATE thì check vẫn "xanh" trong khi nhật ký vẫn xoá được bằng một câu lệnh. Vì thế lần chạy lại sẽ thấy dòng này báo **3** chứ không phải 2, trước khi về 0 sau 20260808.
4. **Phép thử end-to-end.** Vào một đề có câu tự luận bằng tài khoản học sinh, chụp/chọn một ảnh bài làm. Kỳ vọng: text hiện ra như cũ, và `SELECT * FROM public.essay_ocr_snapshots ORDER BY created_at DESC LIMIT 1;` có một dòng mới với đúng `attempt_id`/`question_id`, `confidence` trong khoảng 0–1. Không có dòng nào nghĩa là route ghi hỏng — bài vẫn nộp được nhưng sẽ luôn bị đẩy về giáo viên duyệt tay.
5. Kiểm nhánh chặn: chạy worker trên một bài **có** ảnh nhưng cố tình xoá dòng snapshot của nó (`DELETE FROM public.essay_ocr_snapshots WHERE attempt_id = '…'`), rồi đọc `essay_ai_usage.triggers` — phải chứa `ocr_snapshot_missing`. Đây là bước chứng minh cổng mới thật sự chặn, không chỉ tồn tại.

**Dữ liệu cũ không cứu được.** Bài nộp trước khi nạp migration này không có snapshot, và hệ thống không phân biệt được chúng với bài gõ tay — thông tin đó đã mất vĩnh viễn. Benchmark trước khi bật `ESSAY_AI_AUTO_FINALIZE` vì thế phải chạy trên bài nộp **sau** ngày nạp.

Rollback: [`../supabase/rollback/20260807_essay_ocr_snapshots_rollback.sql`](../supabase/rollback/20260807_essay_ocr_snapshots_rollback.sql). Chỉ `DROP TABLE`, nhưng phải đi kèm hoàn nguyên source: giữ source mà bỏ bảng thì route OCR lỗi khi INSERT và học sinh mất chức năng chụp ảnh, còn worker sẽ chặn auto-chốt mọi bài (fail-closed, đúng hướng an toàn nhưng nghĩa là auto-chốt ngừng hẳn).

### Siết quyền append-only cho bảng OCR snapshot (20260808)

Chạy **sau** khi `20260807` đã áp. Migration này sửa lỗi mà chính postflight `20260807` phát hiện: `service_role` có `UPDATE`/`DELETE`/`TRUNCATE` trên `essay_ocr_snapshots` dù `20260807` cố ý không grant.

**Nguyên nhân là một cái bẫy cấp schema, không phải lỗi đánh máy.** Project Supabase mặc định có

```sql
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role;
```

nên mọi bảng tạo mới trong `public` **sinh ra đã có ALL** cho bốn role đó, trước khi bất cứ câu `GRANT` nào chạy. Lập luận "tôi không grant UPDATE nên nó không có UPDATE" là sai, và sai im lặng — không lỗi, không cảnh báo. `20260807` `REVOKE` khỏi `PUBLIC, anon, authenticated` nhưng **không liệt kê `service_role`**, nên role đó giữ nguyên ALL và `GRANT SELECT, INSERT` thành no-op.

**Không phải sự cố đang diễn ra.** Đã rà toàn bộ call-site: chỉ `POST /api/essay-ai/ocr` (`.insert()`) và `worker.ts` (`.select()`) chạm bảng này, không có UPDATE/DELETE/TRUNCATE nào đang chạy. Không dòng nào đã bị sửa. Migration đóng đường trước khi có ai đi vào, không dọn thiệt hại. Điều đang thiếu là: tính "nhật ký không sửa được sau khi ghi" — toàn bộ giá trị làm bằng chứng của bảng — hiện chỉ được bảo đảm bằng quy ước trong comment, không bằng ACL. `service_role` là role của **mọi** route server, nên một đợt sửa code hay một script dọn dữ liệu chạy bằng service key xoá sạch được dấu vết chất lượng OCR mà không gặp cản nào.

Thứ tự:

1. Chạy [`../supabase/preflight/20260808_essay_ocr_snapshots_lock_preflight.sql`](../supabase/preflight/20260808_essay_ocr_snapshots_lock_preflight.sql). **Đọc khác với preflight thường:** bảng kết luận có hai loại dòng, cột `ky_vong` nói rõ từng dòng. Các dòng `chan_*` phải bằng 0 — khác 0 là dừng. Các dòng `xac_nhan_loi_*` kỳ vọng **khác 0**, vì chúng xác nhận lỗi có thật; `xac_nhan_loi_service_role_thua_quyen` nên ra **3** (UPDATE+DELETE+TRUNCATE). Nếu nó ra 0 thì quyền thừa không tồn tại, migration chỉ là no-op vô hại nhưng chẩn đoán sai ở đâu đó — tìm hiểu trước khi tin postflight.
2. Đặc biệt chú ý dòng `chan_service_role_la_chu_so_huu`. Chủ sở hữu bảng có đủ quyền **bất chấp mọi `REVOKE`**, nên nếu `service_role` là owner thì migration này không thể ăn và cách sửa là đổi owner, không phải REVOKE. Cổng tự kiểm trong migration sẽ raise `REVOKE_KHONG_AN` và rollback, nhưng biết trước thì đỡ mất một vòng.
3. Chạy toàn bộ [`../supabase/migrations/20260808_essay_ocr_snapshots_lock_append_only.sql`](../supabase/migrations/20260808_essay_ocr_snapshots_lock_append_only.sql) trong một lần. Migration **tự kiểm trong transaction trước `COMMIT`**: nếu `REVOKE` không ăn thì raise `REVOKE_KHONG_AN`, nếu siết mất cả `SELECT`/`INSERT` thì raise `SIET_QUA_TAY` — cả hai đều rollback, không commit nửa vời. Nghĩa là: migration commit thành công ⇒ ACL đã đúng.
4. Chạy [`../supabase/preflight/20260808_essay_ocr_snapshots_lock_postflight.sql`](../supabase/preflight/20260808_essay_ocr_snapshots_lock_postflight.sql). Mọi `must_be_zero` phải bằng 0. Đối chiếu bảng chi tiết role × thao tác với bảng cùng dạng trong preflight: đúng ba ô `UPDATE`/`DELETE`/`TRUNCATE` của `service_role` chuyển sang `false`, không ô nào khác đổi.
5. **Phép thử runtime — postflight không chứng minh được.** Postflight chỉ đọc catalog: nó chứng minh *cấu hình* đúng, không chứng minh *runtime* chặn. `AGENTS.md` mục 8 đòi negative test thật:

   ```bash
   node --env-file=.env scripts/essay-ocr-snapshot-permission-check.mjs
   ```

   Script đi qua PostgREST bằng `SUPABASE_SERVICE_KEY` — **đúng con đường production dùng**, vì `admin.from(...)` trong route OCR cũng đi PostgREST chứ không đi `psql`. Năm test: `UPDATE`/`DELETE` phải bị chặn với SQLSTATE `42501`, `SELECT` phải chạy được, `INSERT` phải thất bại ở khoá ngoại `23503` (chứng tỏ đã *qua* kiểm quyền), `anon` không đọc được. Thoát 0 = đạt, 1 = có test không đạt.

   **Script không ghi dữ liệu.** Câu `UPDATE`/`DELETE` lọc theo UUID toàn số 0 nên khớp 0 dòng, còn `INSERT` dùng `attempt_id`/`question_id` không tồn tại nên chết ở FK. Phân biệt được "bị chặn quyền" với "được phép nhưng không có gì để sửa" là nhờ Postgres kiểm quyền **trước** khi khớp dòng — `UPDATE ... WHERE false` vẫn raise `42501` nếu thiếu quyền. Cố ý không dùng cách "chèn thử rồi xoá": sau `20260808` thì `service_role` không còn `DELETE`, nên dòng rác sẽ nằm lại vĩnh viễn.

   **Đừng dùng Supabase SQL Editor cho bước này.** Editor chạy bằng vai trò **sở hữu** bảng, và chủ sở hữu có đủ quyền bất chấp mọi `REVOKE`. Nó sẽ cho `UPDATE`/`DELETE` chạy được và bạn kết luận migration thất bại — sai, một cách rất thuyết phục.

   **`TRUNCATE` không test được ở đây.** PostgREST không có động từ nào map sang nó — và đó chính là lý do quyền này nguy hiểm: xoá sạch bảng mà không cần `DELETE`, lại không lộ ra trên bề mặt REST nên dễ bị bỏ sót khi rà. Dòng `service_role_thua_quyen_ghi` của postflight kiểm nó ở lớp catalog; muốn kiểm runtime thì cần một kết nối SQL không phải chủ sở hữu, hiện chưa có trong môi trường này.
6. **Xác nhận luồng OCR chưa hỏng.** Chụp một ảnh bài làm bằng tài khoản học sinh như bước 4 của mục 20260807 → phải có dòng mới trong bảng. Đây là bước chứng minh `INSERT` còn nguyên trên đường đi thật (test D ở bước 5 dùng khoá ngoại không tồn tại nên không ghi dòng nào).

   **Đừng chờ giao diện báo lỗi — nó sẽ không báo.** `writeOcrSnapshot()` trong [`../src/app/api/essay-ai/ocr/route.ts`](../src/app/api/essay-ai/ocr/route.ts) trả `false` và chỉ `console.error` khi ghi hỏng, có chủ đích: học sinh đang làm bài giữa giờ thi, chặn OCR vì database lỗi là cướp chức năng nhập bài để đổi lấy một dòng nhật ký. Hệ quả cho bước kiểm này là quyền bị siết quá tay sẽ **im lặng hoàn toàn** ở phía học sinh. Xác minh bằng hai chỗ, không phải bằng màn hình học sinh: số dòng trong bảng có tăng không, và log server có dòng `[essay-ai ocr] ghi snapshot hỏng:` không.

   Nếu `INSERT` bị chặn thật thì rollback ngay: worker sẽ coi mọi bài có ảnh là mất dấu vết và chặn auto-chốt toàn bộ (fail-closed — không sai điểm, nhưng auto-chốt ngừng hẳn trong im lặng).

**Chạy lại nhiều lần vô hại.** Migration chỉ đổi ACL, không DDL, không dữ liệu; `REVOKE` một quyền không có là no-op.

Rollback: [`../supabase/rollback/20260808_essay_ocr_snapshots_lock_rollback.sql`](../supabase/rollback/20260808_essay_ocr_snapshots_lock_rollback.sql). **Gần như luôn là quyết định sai** — đọc phần đầu file trước khi chạy. Migration chỉ gỡ năm quyền mà không call-site nào dùng, nên nó không thể làm hỏng luồng nào; nếu có gì hỏng sau khi áp, nguyên nhân gần như chắc chắn ở chỗ khác. Nếu cần xoá tay một loạt dòng rác thì **đừng** nới quyền `service_role`: chạy câu lệnh đó bằng kết nối chủ sở hữu bảng (Supabase SQL Editor), chủ sở hữu không bị ACL chặn.

**Cái bẫy vẫn còn cho migration sau.** `ALTER DEFAULT PRIVILEGES` là cấu hình cấp schema; `20260808` **không** chạm nó, vì đổi nó là đổi hành vi của mọi bảng tương lai và cần chủ dự án quyết. Hai việc còn lại:

- Chạy [`../supabase/preflight/20260808_default_privileges_audit.sql`](../supabase/preflight/20260808_default_privileges_audit.sql) — script chỉ đọc, quét toàn `public` tìm bảng có ACL rộng hơn ý định vì cùng nguyên nhân. Nó **không** có bảng `must_be_zero`: phần lớn bảng *đúng* là nên cho `authenticated` đọc ghi, và không ngưỡng máy móc nào phân biệt được "rộng hợp lý" với "rộng do sơ suất". Bảng tổng xếp theo mức đáng ngờ và cột `phai_kiem_gi` nói phải đọc gì. Nhóm `CAO` đáng đọc trước: "RLS bật + không policy + client vẫn ghi được" là mâu thuẫn nội tại, vì mẫu RLS-không-policy được chọn *chính vì* muốn khoá chặt. Lưu ý `essay_ai_usage` (20260805) sẽ hiện ở nhóm `TRUNG_BINH` nhưng **đúng chủ ý** — worker cập nhật bản ghi chi phí nên nó cần UPDATE/DELETE. Phân biệt được chỉ bằng cách đọc migration tạo bảng và call-site.
- **Quy ước cho migration sau:** bảng chỉ-`service_role` phải viết `REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role;` **trước** khi `GRANT` đúng tập quyền cần. Đừng dựa vào việc không viết `GRANT` để suy ra không có quyền. Và khi viết postflight quyền, luôn đếm cả `TRUNCATE` — nó xoá sạch bảng mà không cần `DELETE`.

## 8bis. Nạp `20260809_essay_answer_uploads.sql` — lưu ảnh bài làm

Migration này **khác các file trước ở một điểm quan trọng**: nó là file đầu tiên của dự án tạo bucket Storage và policy trên `storage.objects`. Trước nó, mọi quyết định quyền chỉ nằm trong schema `public`.

Nó giải quyết hai việc: (1) ảnh bài làm hiện **không được lưu** — route OCR gọi Gemini rồi vứt ảnh, nên khi có tranh chấp điểm không ai mở được bài viết tay ra đối chiếu, mà từ 2026-08-06 điểm đó còn được AI tự chốt; (2) học sinh được xoá ảnh trong giờ thi (quyết định chủ dự án) nhưng `essay_ocr_snapshots` không có liên kết nào tới ảnh, nên worker tính cả snapshot của ảnh đã bị xoá. Cột `upload_id` đóng lỗ đó.

Thứ tự:

1. Chạy [`../supabase/preflight/20260809_essay_answer_uploads_preflight.sql`](../supabase/preflight/20260809_essay_answer_uploads_preflight.sql). Mọi `must_be_zero` phải bằng 0. Ba dòng dễ hiểu sai:
   - `bang_da_ton_tai` và `cot_upload_id_da_ton_tai` khác 0 nghĩa là migration đã chạy rồi. Phần lớn là idempotent, nhưng phải biết trước.
   - `khong_co_attempt_in_progress` và `khong_co_admin` khác 0 **không** chặn migration, nhưng chặn việc *xác minh* nó ở bước 5 — không có attempt đang làm thì không test được luồng nộp ảnh, không có ai `role = 'admin'` thì không ai xem được ảnh học sinh.
   - Đọc ảnh chụp 5 và 6 (`gia_tri_status`, `gia_tri_role`). Cả trigger lẫn 8 policy đều so `status = 'in_progress'` và `role = 'admin'` **exact**. Nếu database dùng giá trị khác, học sinh không nộp được ảnh nào và nguyên nhân sẽ rất khó tìm. Lưu ý `teacher` **không** được policy admin chấp nhận — đó là điểm chưa thống nhất của dự án (`AGENTS.md` mục 4), không phải sơ suất của file này.
2. Chạy toàn bộ [`../supabase/migrations/20260809_essay_answer_uploads.sql`](../supabase/migrations/20260809_essay_answer_uploads.sql) trong một lần. Migration **tự kiểm trước `COMMIT`**: bucket phải private, không role nào còn `DELETE`/`TRUNCATE`, `authenticated`/`service_role` phải còn đủ `SELECT`/`INSERT`/`UPDATE`, đúng 4 policy storage, và cột `upload_id` phải tồn tại. Sai bất cứ điều nào thì raise và rollback. Commit thành công ⇒ cấu hình đúng.
3. Chạy [`../supabase/preflight/20260809_essay_answer_uploads_postflight.sql`](../supabase/preflight/20260809_essay_answer_uploads_postflight.sql). Mọi `must_be_zero` phải bằng 0. Chú ý:
   - `bucket_dang_public` là dòng quan trọng nhất cả file. Khác 0 nghĩa là ai có URL cũng tải được ảnh bài làm mà không cần đăng nhập.
   - `policy_storage_khong_loc_bucket` khác 0 nghĩa là có policy áp cho **mọi** bucket khác trong project, không chỉ bucket này.
   - `snapshot_mat_tinh_append_only` khác 0 nghĩa là việc thêm cột đã nới quyền bảng snapshot, phá `20260808`.
   - Đối chiếu ảnh chụp 5 với preflight: số dòng snapshot phải **giống hệt**, và `so_co_upload_id` phải bằng 0 (chưa route nào ghi cột mới).
4. **Đọc bằng mắt `using_expr` của 4 policy storage** (ảnh chụp 4 của postflight). Đây là chỗ một lỗi đánh máy biến "ảnh của tôi" thành "ảnh của mọi người", và không phép kiểm máy móc nào bắt được: policy sai vế `USING` vẫn hiện ra đầy đủ trong `pg_policies`. Cả bốn phải có `bucket_id = 'essay-uploads'` **và** một điều kiện về `auth.uid()`.
5. **Phép thử runtime — postflight không chứng minh được.** Với bảng có policy thật (khác `essay_ocr_snapshots` dùng mẫu không-policy), đây là bước quan trọng hơn cả postflight: một lỗi đánh máy trong vế `USING` vẫn hiện ra đầy đủ trong `pg_policies` mà cấp quyền cho sai người.

   Cần **hai** tài khoản học sinh khác nhau, mỗi tài khoản có một attempt đang `in_progress`. Hai tài khoản là bắt buộc — một tài khoản chỉ kiểm được "tôi đọc được ảnh của tôi", điều đó đúng kể cả khi policy cho phép đọc ảnh của tất cả mọi người.

   ```bash
   node --env-file=.env scripts/essay-uploads-permission-check.mjs --email-a hs1@example.com --password-a <mk1> --email-b hs2@example.com --password-b <mk2>
   ```

   Tám test: A đọc ảnh của mình (phải được), **A đọc ảnh của B (phải 0 dòng — bất biến quan trọng nhất)**, A ghi với `storage_path` sai (`UPLOAD_PATH_MISMATCH`), A ghi vào attempt của B (`UPLOAD_OWNER_MISMATCH`), A ghi mạo danh B (chỉ RLS chặn được — `42501`), A xoá cứng (`42501`, không role nào có `DELETE`), A thêm ảnh vào bài đã nộp (`ATTEMPT_NOT_ACTIVE`), anon đọc bảng (bị chặn). Thoát 0 = đạt, 1 = có test không đạt.

   Thiếu attempt `in_progress` thì script **dừng và nói rõ**, không báo đạt — "chưa test được gì" khác "đã test và đạt". Test G tự bỏ qua nếu A chưa có bài nào `submitted`, và bỏ qua được đếm riêng trong tổng kết.

   **Test E có thể để lại một dòng rác — chỉ khi nó KHÔNG ĐẠT.** Nó dựng mọi thứ hợp lệ với trigger để lớp duy nhất còn lại là RLS; nếu RLS sai thì dòng đó nằm lại và script in ngay câu `DELETE` để dọn (chạy bằng kết nối chủ sở hữu, vì không role nào có `DELETE`). Dòng dùng `page_index = 9999` và `content_hash` có dấu nên không thể xoá lầm dữ liệu thật.

   **Đừng dùng Supabase SQL Editor cho bước này.** Editor chạy bằng vai trò chủ sở hữu: `auth.uid()` là `NULL` và `FORCE ROW LEVEL SECURITY` không áp cho chủ sở hữu, nên mọi policy sẽ trông như bị bỏ qua và bạn sẽ kết luận migration thất bại — sai, một cách rất thuyết phục.

6. **Hai thứ script không phủ, phải thử bằng tay.** Policy trên `storage.objects` (script kiểm bảng metadata; quyền đọc **tệp** đi qua signed URL): mở `/result` bằng A, copy URL một ảnh, dán vào tab đang đăng nhập bằng B — phải không xem được. Và luồng đầu-cuối: chụp một ảnh thật, xoá được trong giờ thi, nộp bài, rồi xác nhận ảnh còn xem được mà không còn nút xoá.

Rollback: [`../supabase/rollback/20260809_essay_answer_uploads_rollback.sql`](../supabase/rollback/20260809_essay_answer_uploads_rollback.sql). **File này XOÁ DỮ LIỆU** — khác rollback của `20260808` (chỉ đổi ACL). Nó có cổng chặn đòi bản sao lưu `backup_20260809.essay_answer_uploads` trước khi xoá, và **cố ý không xoá bucket**: rollback cấu trúc không được kèm huỷ hồ sơ học sinh. Muốn dừng tính năng mà không mất gì thì tắt nút chụp ảnh ở UI, hoặc `UPDATE storage.buckets SET file_size_limit = 1 WHERE id = 'essay-uploads';` để chặn upload mới mà giữ ảnh cũ.

**Migration này một mình chưa cho nộp ảnh được.** Còn bốn việc phía source (`upload-url` route, client resize 1600px/JPEG 0.8 để xoá EXIF và giữ dung lượng, route OCR đổi sang nhận `uploadId`, worker lọc snapshot theo ảnh còn sống) và một việc phía UI phải đi cùng chứ không trễ hơn: `ExamRunner.tsx` đang nói với học sinh "Ảnh không được lưu lại" — từ lúc migration này chạy, câu đó là nói dối. Danh sách đầy đủ ở cuối file migration.

## 8ter. Nạp `20260810_essay_uploads_purge.sql` — TTL ảnh

Thêm cột `purged_at` để job TTL đánh dấu "tệp đã dọn, metadata giữ lại", và nới trigger cho đúng hai trường hợp mới.

**Vì sao không tái dùng `deleted_at`:** `deleted_at` là NGƯỜI bỏ ảnh đi (ảnh không còn thuộc bài làm, worker không tính, UI không hiện); `purged_at` là HỆ THỐNG dọn tệp sau 12 tháng (ảnh VẪN thuộc bài làm, chỉ không xem được nữa). Gộp hai thứ lại sẽ làm một bài đã chấm bằng ảnh trông như học sinh chưa từng nộp ảnh nào — đúng thông tin cần nhất khi tranh chấp một điểm cũ. Thêm nữa, `deleted_at` đi kèm CHECK đòi `deleted_by` khác NULL, mà job TTL không phải một người nên không có uuid để điền.

Thứ tự:

1. Chạy [`../supabase/preflight/20260810_essay_uploads_purge_preflight.sql`](../supabase/preflight/20260810_essay_uploads_purge_preflight.sql). Mọi `must_be_zero` phải bằng 0. **Đọc ảnh chụp 1**: cột `qua_han` là số ảnh job TTL sẽ dọn ở lần chạy đầu — lớn hơn 0 ngay lúc này nghĩa là có ảnh cũ hơn dự kiến, đọc lại trước khi bật job theo lịch vì xoá tệp không hoàn lại. **Lưu lại ảnh chụp 2** (`pg_get_functiondef`): migration `CREATE OR REPLACE` cả hàm trigger, và bản này là thứ để đối chiếu sau.
2. Chạy toàn bộ [`../supabase/migrations/20260810_essay_uploads_purge.sql`](../supabase/migrations/20260810_essay_uploads_purge.sql). Tự kiểm trước `COMMIT`: cột phải tồn tại và nullable, trigger phải còn gắn, và quyền `DELETE` không được xuất hiện.
3. Chạy [`../supabase/preflight/20260810_essay_uploads_purge_postflight.sql`](../supabase/preflight/20260810_essay_uploads_purge_postflight.sql). Mọi `must_be_zero` phải bằng 0. **Dòng quan trọng nhất là `mat_bat_bien_trong_ham`**: nó đếm sáu mã lỗi của `20260809` phải CÒN NGUYÊN trong thân hàm sau khi thay. Chép lại cả hàm để thêm hai khối là cách dễ nhất để đánh rơi một bất biến cũ, và đánh rơi thì không có lỗi nào báo — chỉ có một cổng an toàn im lặng biến mất. Dòng `thieu_bat_bien_moi` kiểm hướng ngược lại.

Rollback: [`../supabase/rollback/20260810_essay_uploads_purge_rollback.sql`](../supabase/rollback/20260810_essay_uploads_purge_rollback.sql). Nếu chưa job nào chạy (`purged_at` toàn NULL) thì không mất gì. Nó trả hàm trigger về bản `20260809` **trước** khi gỡ cột — thứ tự bắt buộc, vì hàm bản mới tham chiếu `NEW.purged_at` và sẽ đổ ở lần INSERT tiếp theo nếu cột đã mất. Muốn dừng job TTL mà không mất gì thì bỏ lịch gọi, hoặc đặt `ESSAY_UPLOAD_TTL_DAYS` rất lớn.

## 8quater. Nạp `20260811_essay_uploads_storage_policy_fix.sql` — SỬA LỖI

**Lỗi thật đã gặp trên Primary ngày 2026-08-07:** học sinh không xem lại được ảnh bài làm của chính mình sau khi nộp. `/result` hiện ô "Không mở được"; `createSignedUrl` trả `{"statusCode":"404","error":"not_found","message":"Object not found"}` trong khi tệp có thật và service key sign được bình thường.

**Nguyên nhân.** Bốn policy của `20260809` kiểm quyền bằng `EXISTS (SELECT 1 FROM public.exam_attempts ...)`. Subquery đó chạy **dưới RLS của `exam_attempts`**, và `students_read_own_exam_attempts` ([20260722](../supabase/migrations/20260722_runtime_security_hardening.sql)) chỉ cho học sinh đọc attempt của mình khi `status = 'in_progress'`, hoặc đề `practice`, hoặc `simulation AND grading_status='completed' AND show_results_immediately`. Bài thi thử vừa nộp chưa chốt điểm nên không thoả điều nào → `EXISTS` false → Storage trả "Object not found" (nó cố ý không phân biệt "không có quyền" với "không tồn tại").

Lỗi không lộ ra sớm vì trong giờ thi `status = 'in_progress'` nên upload, OCR và xem ảnh đều chạy đúng. Nó chỉ xuất hiện **sau khi bấm nộp** — đúng lúc ảnh bắt đầu có giá trị làm bằng chứng.

**Bài học đáng ghi lại:** policy không được phụ thuộc RLS của bảng khác. Một policy đúng vào ngày viết có thể vỡ vì ai đó siết RLS ở bảng khác, và nó vỡ **im lặng** — không lỗi, không log, chỉ là dữ liệu biến mất khỏi UI. Và `20260809` có postflight đạt **toàn bộ** trong khi policy vẫn hỏng: đó là giới hạn của mọi phép kiểm đọc catalog.

Thứ tự:

1. Chạy [`../supabase/preflight/20260811_essay_uploads_storage_policy_fix_preflight.sql`](../supabase/preflight/20260811_essay_uploads_storage_policy_fix_preflight.sql). **Đọc khác preflight thường**, cột `ky_vong` nói rõ từng dòng: các dòng `chan_*` phải bằng 0; dòng `xac_nhan_loi_policy_doc_exam_attempts` kỳ vọng **4** và `xac_nhan_loi_policy_chan_theo_status` kỳ vọng **1**. Nếu hai dòng xác nhận lỗi ra 0 thì chẩn đoán sai ở đâu đó — **đừng chạy migration**, đọc lại. Ảnh chụp 3 cho biết bao nhiêu ảnh đang bị ảnh hưởng.
2. Chạy toàn bộ [`../supabase/migrations/20260811_essay_uploads_storage_policy_fix.sql`](../supabase/migrations/20260811_essay_uploads_storage_policy_fix.sql). Nó tạo ba hàm `SECURITY DEFINER` (`essay_upload_is_owner`, `essay_upload_viewer_is_admin`, `essay_upload_attempt_active`) rồi dựng lại 4 policy dùng hàm thay cho subquery. Giữ **nguyên tên và số lượng policy**, nên postflight của `20260809` vẫn đạt sau bản sửa. Tự kiểm trước `COMMIT`: đủ 4 policy, không policy nào còn đọc `exam_attempts`, ba hàm phải là `SECURITY DEFINER`, và `authenticated` phải `EXECUTE` được cả ba (thiếu quyền này thì mọi truy vấn chạm bucket sẽ **lỗi** thay vì trả 0 dòng).
3. Chạy [`../supabase/preflight/20260811_essay_uploads_storage_policy_fix_postflight.sql`](../supabase/preflight/20260811_essay_uploads_storage_policy_fix_postflight.sql). Mọi `must_be_zero` phải bằng 0. Chú ý `ham_thieu_search_path` — `SECURITY DEFINER` không cố định `search_path` là đường leo quyền kinh điển.
4. **Phép thử thật, không bỏ được.** Postflight chỉ đọc catalog, và chính lỗi này là loại lỗi catalog không thấy:
   - Mở `/result` của một bài **đã nộp** bằng tài khoản học sinh → ảnh phải hiện ra. Đây chính xác là trường hợp đã hỏng.
   - Nhánh ngược, vì bản sửa **nới** quyền đọc: đăng nhập bằng học sinh B, dán signed URL ảnh của A vào → phải vẫn không xem được.
   - Chạy lại `scripts/essay-uploads-permission-check.mjs` (mục 8bis bước 5) → vẫn phải đạt hết.

Rollback: [`../supabase/rollback/20260811_essay_uploads_storage_policy_fix_rollback.sql`](../supabase/rollback/20260811_essay_uploads_storage_policy_fix_rollback.sql). **Nó khôi phục lại lỗi** — bản `20260809` là bản học sinh không xem được ảnh sau khi nộp. Không mất dữ liệu, nhưng chạy nó là chọn quay về trạng thái đó có ý thức. Nếu lo bản sửa nới quá tay thì kiểm bằng phép thử ngược ở bước 4 trước, đừng rollback.

## 8quinquies. Nạp `20260812_announcements_policy_fix.sql` — SỬA LỖI

**Lỗi thật đã gặp ngày 2026-08-07:** khách **chưa đăng nhập** không thấy thông báo nào trên trang chủ. `GET /rest/v1/announcements` bằng anon key trả `401` với `{"code":"42501","message":"permission denied for table profiles"}`.

**Nguyên nhân.** Hai policy trong `database/ANNOUNCEMENTS_SCHEMA.sql` đều không có mệnh đề `TO`, nên áp cho **mọi** vai trò kể cả `anon`. Policy admin là `FOR ALL` (gồm cả `SELECT`) và biểu thức của nó đọc `public.profiles` — bảng `anon` không có quyền. Policy permissive được OR ở **kết quả**, nhưng biểu thức của chúng vẫn phải **chạy được**: một policy không dành cho bạn vẫn làm hỏng truy vấn của bạn nếu nó không đánh giá nổi.

Đây là **lần thứ ba** cùng một nguyên nhân trong một ngày — sau policy storage (`20260811`) và `gateAttempt()`. Quy tắc đã ghi vào `AGENTS.md`: đừng để một quyết định phân quyền phụ thuộc vào việc vai trò gọi có đọc được bảng khác hay không.

Thứ tự:

1. Chạy [`../supabase/preflight/20260812_announcements_policy_fix_preflight.sql`](../supabase/preflight/20260812_announcements_policy_fix_preflight.sql). Các dòng `chan_*` phải bằng 0; ba dòng `xac_nhan_loi_*` kỳ vọng **khác 0** (lần lượt 2, 1, 1). Nếu chúng ra 0 thì chẩn đoán sai — **đừng chạy migration**. Đọc ảnh chụp 2: cột `se_hien_cho_khach` là số thông báo sẽ lộ ra cho người chưa đăng nhập sau bản sửa; biết trước con số đó rồi hãy chạy.
2. Chạy toàn bộ [`../supabase/migrations/20260812_announcements_policy_fix.sql`](../supabase/migrations/20260812_announcements_policy_fix.sql). Nó tạo `public.viewer_is_admin()` (`SECURITY DEFINER`) rồi dựng lại hai policy **có `TO` tường minh**. Tự kiểm trước `COMMIT`: không policy nào còn `{public}` ở cột role, không policy nào còn đọc `profiles`, hàm phải là `SECURITY DEFINER` và `authenticated` phải `EXECUTE` được.
3. Chạy [`../supabase/preflight/20260812_announcements_policy_fix_postflight.sql`](../supabase/preflight/20260812_announcements_policy_fix_postflight.sql). Mọi `must_be_zero` phải bằng 0. Hai dòng cốt lõi: `con_policy_khong_gioi_han_role` và `con_policy_doc_profiles`.
4. **Phép thử thật — catalog không chứng minh được.** Chạy từ máy:

```bash
node --env-file=.env -e 'const u=process.env.NEXT_PUBLIC_SUPABASE_URL,k=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;fetch(`${u}/rest/v1/announcements?select=id,title,is_active&limit=5`,{headers:{apikey:k,Authorization:`Bearer ${k}`}}).then(r=>r.json().then(b=>console.log(r.status,JSON.stringify(b).slice(0,300))))'
```

   Trước sửa `401`; sau sửa `200` kèm danh sách. **Nhánh ngược bắt buộc kiểm** vì bản sửa nới quyền đọc cho khách: thông báo `is_active = false` hoặc đã hết hạn phải **không** xuất hiện trong kết quả. Đối chiếu số dòng trả về với `se_hien_cho_khach` ở preflight — hai con số phải khớp.

Rollback: [`../supabase/rollback/20260812_announcements_policy_fix_rollback.sql`](../supabase/rollback/20260812_announcements_policy_fix_rollback.sql). **Nó khôi phục lại lỗi.** Muốn tạm ẩn hết thông báo mà không rollback thì `UPDATE public.announcements SET is_active = false;` — tức thì, hoàn tác được, không đụng policy.

### Job dọn ảnh quá hạn

```bash
curl -X POST https://<host>/api/essay-ai/uploads-ttl \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"dryRun": true}'
```

`dryRun: true` chỉ đếm, không xoá gì — **luôn chạy nó trước lần thật đầu tiên**, vì xoá tệp không hoàn lại. Bỏ `dryRun` để dọn thật; `limit` mặc định 200 mỗi lượt, tối đa 1000.

Từ `20261222` job dọn cả ảnh bài tập về nhà (`homeworkFound` trong `report`). Database chưa nạp `20261222` thì job trả `HOMEWORK_LOOKUP_FAILED` và không dọn gì.

Đọc `report`: `found` là số ảnh quá hạn tìm được, `filesRemoved` số tệp đã xoá, `marked` số dòng đã đánh dấu, `failed` số ảnh sẽ thử lại lượt sau. `filesRemoved` khác `marked` nghĩa là đã xoá tệp nhưng chưa đánh dấu xong — lượt sau tự sửa (tìm lại đúng những dòng đó, `remove()` trên tệp không tồn tại là no-op).

Thứ tự trong route là **xoá tệp trước, đánh dấu sau**, có chủ đích. Lỗi giữa hai bước để lại tệp đã xoá chưa đánh dấu (lượt sau sửa được). Thứ tự ngược lại để lại dòng "đã dọn" mà tệp còn nằm đó — dung lượng không bao giờ thu hồi và không ai biết để đi tìm.

**Chưa có ảnh nào tới hạn cho tới khoảng 2027-08** (ảnh đầu tiên là 2026-08). Gọi job sớm là vô hại và xác nhận được đường ống chạy đúng khi chưa có gì để mất — nên làm đúng lúc này, không đợi.

### Test quyền pipeline chấm AI bằng JWT thật

Postflight SQL chỉ kiểm cấu hình `GRANT` trong catalog; nó không chứng minh runtime chặn thật. `AGENTS.md` mục 8 yêu cầu negative test bằng JWT thật — dùng script này thay cho việc mò DevTools console:

```bash
node --env-file=.env scripts/essay-ai-permission-check.mjs --email <email-hoc-sinh> --password <mat-khau>
```

Thông tin đăng nhập truyền qua tham số, không hard-code và không đọc từ file, nên không bị commit. Script chỉ đọc, không ghi. `--env-file` là cờ của Node: nó nạp `.env` mà không cần script mở file đó ra.

Script kiểm 9 mục và thoát 1 nếu có mục nào không đạt: học sinh đọc `essay_ai_usage`; học sinh gọi `essay_ai_month_to_date_cost`, `ai_finalize_essay_answer`, `get_essay_grading_package`; `grade-queue` thiếu/sai token và với method `GET`; `stats` chưa đăng nhập và bằng session học sinh. Nó tự dừng nếu tài khoản truyền vào không phải `role = 'student'` — chạy bộ này bằng JWT admin cho kết quả vô nghĩa.

Kết quả chạy 2026-08-04 trên Primary: **9/9 đạt.** Bốn test database đều bị chặn ở lớp `GRANT` (PostgREST code `42501`), không chỉ ở RLS. Test `stats` bằng session học sinh trả đúng **403**, tức nhánh "đăng nhập rồi nhưng không phải admin" đã được xác minh, không phải chỉ nhánh chưa đăng nhập.

Hai test cần ghi dữ liệu không nằm trong script: insert hai dòng cùng `input_hash` (dòng thứ hai phải bị chặn) và xoá `exam_attempt` thử (dòng usage phải biến mất theo CASCADE). Cái thứ nhất đã được xác nhận khi chạy worker thật (xem dưới); cái thứ hai vẫn chưa.

### Kết quả chạy worker thật lần đầu (2026-08-04)

Lượt gọi provider thật đầu tiên của hệ thống, trên attempt thử của chủ dự án (3 câu essay), tổng chi phí **0,00079 USD**. Toàn bộ đạt:

| Kiểm tra | Kết quả |
|---|---|
| `ESSAY_AI_ENABLED=false` | `picked: 0`, 0 dòng usage. Worker đọc cờ **trước** khi query hàng chờ nên không chạm database và không gọi provider |
| Chấm thật, `ESSAY_AI_AUTO_FINALIZE=false` | 3 dòng usage `outcome='pending_review'`, latency 1,8–3,1s |
| `student_answers` | không đổi — `score`, `graded_by`, `graded_at` vẫn `null`, bài vẫn trong hàng chờ giáo viên |
| Gọi lại lượt hai | `skipped: 3`, lý do `already_graded_same_input`, `estimatedCostUsd: 0` — `UNIQUE (input_hash)` chặn gọi provider lần hai |
| Hai lượt song song | 200 và **409** `ALREADY_RUNNING` |
| `essay_ai_month_to_date_cost()` | khớp đúng tổng của 3 dòng |

`triggers` cả 3 bài: `auto_finalize_disabled`, `model_requested_review`, `low_grading_confidence`. Hai cái sau không do cấu hình — DeepSeek tự trả `score=0`, `confidence=0` vì nội dung ba bài là chuỗi vô nghĩa. Mô hình từ chối đoán, đúng hành vi mong muốn.

**Đọc kết quả này đúng mức.** Nó chứng minh đường ống và các cổng fail-closed hoạt động. Nó không nói gì về chất lượng chấm: bài rác thì mô hình nào cũng "qua". Nhánh `auto_finalize` ghi `ai_graded` vẫn chưa được chạy thật lần nào.

### Vận hành worker chấm tự động

**Cách gọi.** Worker không tự chạy — không có scheduler trong app. Một lượt:

```bash
curl -X POST http://localhost:3000/api/essay-ai/grade-queue -H "Authorization: Bearer $CRON_SECRET" -H "Content-Type: application/json" -d '{"limit":5}'
```

`limit` kẹp trong 1..25, mặc định 10. Route trả về báo cáo chỉ gồm số đếm và mã lý do — không có `student_answer_id` hay nội dung bài, nên dán được vào issue mà không rò dữ liệu. Gọi trùng khi lượt trước chưa xong → 409. Sai hoặc thiếu bearer token → 401. `GET` → 405.

Muốn chạy định kỳ thì đặt cron **ngoài** app (Vercel Cron, GitHub Actions, hay task scheduler trên máy) trỏ vào route đó với cùng header. Giữ `CRON_SECRET` như một secret thật: nó cho phép tiêu tiền API.

**Cách đọc dashboard.** `/admin/essay-ai` (chỉ `role = 'admin'`). Trang này trả lời đúng một câu hỏi: *đã đủ bằng chứng để bật `ESSAY_AI_AUTO_FINALIZE` chưa?* Thứ tự đọc theo đúng thứ tự trên trang:

1. **Cờ đang bật** — từ 2026-08-06 `ESSAY_AI_AUTO_FINALIZE` là `true`. Thấy `false` nghĩa là ai đó đã tắt (hoặc env production chưa đồng bộ với `.env` local), không phải trạng thái mong đợi nữa.
2. **Trạng thái cổng chặn tự động** (dải màu trên cùng khối số liệu chấm đè). Đây là cái worker đang **thực thi**, không phải khuyến nghị: vàng nghĩa là dù `ESSAY_AI_AUTO_FINALIZE` có bật, worker vẫn không tự chốt bài nào, và câu chi tiết nói rõ chặn vì lý do gì. Lưu ý hai điều:
   - Cổng chặn cả khi **chưa đủ bài đối chiếu**, không chỉ khi tỷ lệ xấu. Đó là trạng thái hiện tại và là đúng.
   - Cổng xanh **không** phải giấy phép bật cờ. Điều kiện OCR snapshot và benchmark vẫn còn nguyên; cổng chỉ nói "số liệu chấm đè không phản đối".
   - Cổng tính lại mỗi lượt worker chứ không chốt cứng, nên quanh ngưỡng nó có thể mở lại giữa các lượt. Muốn dừng chắc chắn thì tắt cờ bằng tay.
3. **Tỷ lệ giáo viên chấm đè** và độ lớn trung bình của override. Đây là chỉ số quyết định. "Chưa có bài nào vừa được AI chấm vừa được giáo viên duyệt lại" nghĩa là chưa đủ bằng chứng — không phải nghĩa là tốt.
4. **Sai nghiêm trọng** — số bài giáo viên sửa lệch quá 20% thang điểm. Mỗi bài ở đây là một học sinh lẽ ra đã nhận điểm sai nếu auto-chốt bật.
5. **Chi phí** đặt dưới cùng có chủ ý: nó dễ nhìn và dễ gây yên tâm sai. Chi phí thấp không nói gì về chất lượng chấm.
6. **Phân bố `triggers`** cho biết pipeline đang bị chặn ở đâu. `auto_finalize_disabled` chiếm gần hết là bình thường khi cờ đang tắt; `override_rate_exceeded` là dấu vết của cổng tự động ở mục 2.

Benchmark là nguồn bằng chứng thứ hai, độc lập với dashboard: xem [`../fixtures/essay-ai/README.md`](../fixtures/essay-ai/README.md).

**Đọc dòng `provider failed` trong nhật ký Vercel.** Khi DeepSeek không chấm được một câu, worker ghi `[essay-ai worker] provider failed: <loại> (HTTP <mã>) model=<tên>` và để câu đó lại cho giáo viên. Dòng này cố ý không kèm nội dung phản hồi, vì trong đó có thể có bài làm. Gói Hobby chỉ giữ nhật ký từng dòng 1 giờ, nhưng mục Runtime Errors vẫn giữ nguyên dòng này vài ngày.

| Dòng nhật ký | Nghĩa | Việc cần làm |
|---|---|---|
| `insufficient_balance (HTTP 402)` | Tài khoản DeepSeek hết tiền | Nạp tiền ở platform.deepseek.com |
| `auth (HTTP 401)` | `DEEPSEEK_API_KEY` sai hoặc đã bị thu hồi | Đặt khoá mới trên Vercel rồi deploy lại |
| `unknown (HTTP 400)`, `unknown (HTTP 422)` | DeepSeek từ chối request: sai định dạng, sai tham số, hoặc tên model không còn dùng được | So `model=` với danh sách model hiện hành của DeepSeek trước, rồi mới xem tham số |
| `rate_limit (HTTP 429)` | Gọi quá dày. Đã thử 3 lần | Giãn các lượt chấm |
| `network (HTTP 5xx)` | DeepSeek lỗi hoặc quá tải. Đã thử 3 lần | Xem status.deepseek.com |
| `network`, `timeout` | Không kết nối được, hoặc quá 60 giây chưa có phản hồi. Đã thử 3 lần | Như trên |
| `network (HTTP 200)` | Đứt kết nối khi đang nhận kết quả. Đã thử 3 lần | Như trên |
| `invalid_response` | DeepSeek trả lời nhưng không đọc ra điểm; có thêm `(HTTP 200)` nghĩa là không phải JSON. Đã thử 3 lần | Lặp lại nhiều thì xem lại prompt và model |
| `unknown (TypeError)` hoặc tên lỗi khác | Lỗi trong mã của web, không phải của DeepSeek | Sửa mã |

Phân loại nằm ở `src/lib/essay-ai/provider-failure.ts`.

**Câu đã hỏng thì các lượt sau không gọi AI nữa**, kể cả khi đã nạp tiền: dòng `provider_error` trong `essay_ai_usage` vẫn giữ `input_hash` của câu đó, nên worker bỏ qua với lý do `already_graded_same_input` chừng nào bài làm, rubric và model chưa đổi. Hiện giáo viên phải chấm tay các câu này.

**Cách tắt.** Ba mức, từ nhẹ đến nặng:

| Muốn | Làm |
|---|---|
| Dừng điểm AI hiện ra với học sinh | `ESSAY_AI_AUTO_FINALIZE=false` + restart. Worker vẫn chấm và ghi gợi ý, bài vẫn về hàng chờ giáo viên |
| Dừng mọi lượt gọi provider (dừng tiêu tiền) | `ESSAY_AI_ENABLED=false` + restart. Worker thoát sớm, không insert dòng usage nào |
| Dừng cả điểm gọi worker | Xoá `CRON_SECRET` khỏi env → route trả 503. Hoặc tắt cron bên ngoài |

Tắt cờ không xoá điểm đã chốt. Bài đang `ai_graded` vẫn `ai_graded` và học sinh vẫn thấy nhãn "Điểm do AI chấm — giáo viên sẽ xem lại"; giáo viên chấm đè qua `EssayGradingPanel` để đưa về `approved`.

Ngoài ba mức trên còn một mức **tự động**: cổng chặn theo mức chấm đè (`src/lib/essay-ai/override-guard.ts`). Worker tính lại mỗi lượt trên cửa sổ 90 ngày và tự hạ auto-chốt xuống `pending_review` khi giáo viên đang phải sửa điểm quá nhiều, hoặc khi chưa đủ bài đối chiếu để biết AI chấm đúng hay sai. Không cần ai can thiệp, và trạng thái hiện trên dashboard (mục 2 phần "Cách đọc dashboard"). Ba biến `ESSAY_AI_OVERRIDE_*` ở mục 2 điều chỉnh ngưỡng; ngưỡng mặc định là **thận trọng chứ chưa có bằng chứng thật đứng sau** — `docs/ESSAY_AUTO_GRADING_PLAN.md` mục 10.1 là chỗ chốt lại sau benchmark. Cổng này chỉ siết, không nới: nó không bao giờ tự bật auto-chốt khi cờ đang tắt.

## 8sexies. Nạp `20260827_homework_test_phase.sql` — đoạn kiểm tra trong bài tập

**ĐÃ NẠP trên Primary ngày 2026-08-28**, hậu kiểm cấu trúc đạt. Giữ lại mục này làm hồ sơ và làm
hướng dẫn cho môi trường khác. Chưa chạy E2E bằng tài khoản thật — xem bước 5 và 6.

Lưu ý thứ tự nếu nạp ở nơi khác: **migration trước, code sau.** Không có cột `phase` thì trang tạo
bài tập lỗi ngay khi lưu (`column "phase" of relation "homework_questions" does not exist`).

Ghi nhận từ lượt nạp thật: bước 4 (mốc đối chiếu) trả **một** dòng chứ không phải 0 — attempt
`a4c41cfe…` nộp ngày 15/06/2026. Đã truy nguyên, **không phải lỗi đang sống**: bài đó được chấm
trước hardening `20260722` (lưu điểm thô 5,00, chưa quy đổi thang 10), và bài tập của nó đã phình từ
20 lên 158 câu sau khi em đó nộp — thời đó `can_edit_homework_question_links` chưa tồn tại để chặn.
Nếu chạy lại mốc đối chiếu, kỳ vọng đúng dòng này, không phải 0 dòng.

Migration làm ba việc: thêm `homework_questions.phase` (`practice` | `test`, mặc định `practice`),
rồi viết đè ba hàm runtime để câu `test` không lộ gì khi đang làm và chỉ đoạn `test` tính điểm.
`check_homework_answer` **rebase trên `20260806`**, không phải `20260722` — lấy nhầm bản là mất bậc
thang Đúng/Sai 1,0/0,5/0,25/0,1.

Thứ tự:

1. Đọc phần đầu file: bất biến, lý do rebase và đường hoàn tác nằm ngay trong header.
2. Chạy toàn bộ [`../supabase/migrations/20260827_homework_test_phase.sql`](../supabase/migrations/20260827_homework_test_phase.sql).
   Nó mở `BEGIN;` và **có** `COMMIT;` ở cuối. Khối `DO $$` đầu file dừng ngay nếu một trong ba hàm
   chưa tồn tại — đó là dấu hiệu kho migration lệch với database, đừng chạy tiếp.
3. Chạy khối hậu kiểm ở cuối file (đang để dạng chú thích, bỏ `--` rồi chạy). Mọi cột `must_be_zero`
   phải bằng 0.
4. **Mốc đối chiếu — chạy TRƯỚC và SAU.** Truy vấn cuối khối hậu kiểm so `homework_attempts.score`
   đã lưu với điểm tính lại bằng công thức cũ, trên mọi attempt đã nộp. Phải trả **0 dòng** ở cả hai
   lượt. Migration không đụng vào điểm đã lưu, nên truy vấn này **không** chứng minh hàm mới đúng —
   nó chỉ xác nhận công thức cũ tái tạo được dữ liệu cũ, để nếu sau này có con số lệch thì biết chắc
   nó đến từ hàm mới. Chạy lượt "trước" mà đã ra dòng thì dừng và tìm hiểu trước khi nạp.
5. **Phép thử hồi quy thật:** sau khi nạp, cho một tài khoản học sinh làm và nộp **một bài tập KHÔNG
   có đoạn kiểm tra** (mọi câu `phase = 'practice'`). Điểm phải bằng đúng điểm công thức cũ cho ra.
   Đây mới là chỗ chứng minh nhánh tương thích ngược còn nguyên — không phải bước 4.
6. Sau đó mới smoke tính năng mới: tạo một bài tập có cả câu "Luyện" và câu "Kiểm tra", giao
   với **"Hiện phản hồi ngay" bật**, rồi kiểm bằng học sinh thật:
   - đoạn luyện: trả lời xong hiện đúng/sai **và lời giải**;
   - đoạn kiểm tra: nằm cuối, gom một phần, trả lời xong **không** hiện gì;
   - tải lại trang giữa đoạn kiểm tra: vẫn không lộ đáp án câu đã làm;
   - nộp bài: điểm khớp với riêng đoạn kiểm tra, không phải toàn bài.

Rollback: chạy lại `get_homework_attempt_questions` + `submit_homework_attempt` từ
`20260722_runtime_security_hardening.sql` và `check_homework_answer` từ
`20260806_moet_scoring_scale.sql`, rồi `ALTER TABLE public.homework_questions DROP COLUMN phase;`.
Không mất dữ liệu bài làm: cột chỉ mô tả cấu trúc đề.

## 8septies. Nạp `20260830_question_audit.sql` — rà soát ngân hàng câu hỏi bằng AI

**ĐÃ NẠP** — xác minh 2026-09-07: hai bảng `question_audit_runs` và `question_audit_findings` đọc được qua PostgREST. Giữ mục này làm hồ sơ.

Migration tạo hai bảng (`question_audit_runs`, `question_audit_findings`), một hàm đếm attempt bị
ảnh hưởng, và `apply_question_audit_finding` — **đường ghi duy nhất** của công cụ. Không có policy
nào cho `authenticated`: hai bảng chỉ `service_role` chạm tới, mọi truy cập đi qua route handler đã
tự kiểm `role = 'admin'`. Đó là chủ ý sau ba lỗi RLS ngày 2026-08-07 — không có policy thì không có
policy nào chạm bảng khác.

**Thứ tự: migration trước, code sau.** Chưa có bảng thì trang `/admin/questions/audit` mở được nhưng
bấm "Bắt đầu quét" sẽ lỗi `relation "question_audit_runs" does not exist`.

1. Đọc header file: bất biến và đường hoàn tác nằm ngay trong đó.
2. Chạy toàn bộ [`../supabase/migrations/20260830_question_audit.sql`](../supabase/migrations/20260830_question_audit.sql).
   File mở `BEGIN;` và **có** `COMMIT;`. Khối `DO $$` cuối file là hậu kiểm chạy trong cùng
   transaction: `thua_quyen` và `thieu_ham` đều phải `= 0`, sai thì transaction tự huỷ.
3. **Negative test bằng anon key qua PostgREST** (postflight đọc catalog KHÔNG thay được bước này —
   bài học `20260809`). `SELECT` trên `question_audit_runs` và `question_audit_findings` bằng anon
   key phải trả **lỗi quyền**, không phải mảng rỗng. Mảng rỗng nghĩa là `REVOKE` chưa ăn.
4. Đặt biến môi trường server (xem `.env.example`): `QUESTION_AUDIT_ENABLED=true` và
   `DEEPSEEK_API_KEY`. Thiếu cờ thì bốn route `/api/admin/questions/audit/*` trả 503 — fail-closed,
   không phải lỗi.
5. **Chạy thử trên MỘT bài nhỏ trước, không phải cả chương.** Vào `/admin/questions/audit`, chọn
   phạm vi tới mức "Bài", bấm "Bắt đầu quét". Thanh tiến trình nhích theo từng lô 5 câu; kết quả
   hiện dần ngay trong lúc chạy. Xem cột chi phí ở cuối để biết một chương thật sẽ tốn bao nhiêu.
6. **Đối chiếu tay 20 câu** rồi ghi con số "công cụ nói đúng bao nhiêu phần" vào
   [`QUESTION_AUDIT_PLAN.md`](QUESTION_AUDIT_PLAN.md) mục 10. Chưa có con số thì chưa biết nên tin
   nó tới đâu — và đừng bấm "Áp dụng" hàng loạt trước khi có con số đó.
7. Kiểm cổng xác nhận hai bước: tìm một finding có "N bài đã nộp có câu này", bấm "Áp dụng" —
   nút phải đổi thành "Bấm lần nữa để xác nhận", không được ghi ngay.

Đóng tab giữa lượt quét là an toàn: con trỏ nằm ở `question_audit_runs.next_index`, mở lại lượt đó
trong mục "Lượt quét gần đây" rồi bấm "Chạy tiếp".

Rollback: [`../supabase/rollback/20260830_question_audit_rollback.sql`](../supabase/rollback/20260830_question_audit_rollback.sql).
Nó **không** hoàn tác những bản sửa đã áp vào `answers`/`questions` — giá trị cũ nằm ở cột
`question_audit_findings.gia_tri_cu`, xuất ra trước khi chạy rollback nếu cần lần lại.

## 8octies. Nạp `20260831_question_audit_full_check.sql` — soát cả đề, đáp án, lời giải

**ĐÃ NẠP** — xác minh 2026-09-07: ba cột `loi_de`, `mo_ta_dap_an`, `mo_ta_loi_giai` đều có trên `question_audit_findings`.

Vá ba lỗi lộ ra ở lượt chạy thật đầu tiên (2026-08-30):

1. Hợp đồng v1 bắt model chọn MỘT kết luận, và "cả hai sai" thì không đề xuất gì —
   nuốt mất đúng nhóm câu của một đợt nhập OCR hỏng.
2. Bản sửa lời giải luôn ghi vào `questions.explanation`, kể cả khi lỗi nằm ở
   `questions.solution`. **Đây là ghi sai dữ liệu**, không phải thiếu tính năng.
3. Không có nhánh nào để nói "đề bài sai".

Migration thêm năm cột mô tả/đề xuất theo từng phần, thêm kết luận `de_sai`, và
thay thân `apply_question_audit_finding` để áp mọi bản sửa có trong finding —
đáp án và/hoặc hai ô lời giải — trong **một** transaction. Chữ ký hàm giữ nguyên
`(uuid, uuid, integer)` để REVOKE/GRANT của `20260830` còn hiệu lực; đổi chữ ký
sẽ tạo hàm mới không có REVOKE, tức là mở rộng quyền một cách im lặng.

**Thứ tự: migration trước, code sau.** Chưa có năm cột mới thì mỗi lô quét sẽ lỗi
`column "de_xuat_explanation" does not exist` và lượt quét đếm hết vào cột "Lỗi".

1. Chạy toàn bộ [`../supabase/migrations/20260831_question_audit_full_check.sql`](../supabase/migrations/20260831_question_audit_full_check.sql).
   Có `BEGIN`/`COMMIT` và khối hậu kiểm trong cùng transaction: `thieu_cot` và
   `thua_quyen` đều phải `= 0`.
2. Deploy code mới, rồi **quét lại** chương đã quét bằng v1. Kết quả cũ vẫn đọc
   được nhưng không có mô tả lỗi theo từng phần — chúng được sinh bằng hợp đồng
   cũ, không tự nâng cấp.
3. Kiểm nhanh trên trang: một câu sai cả hai phải hiện nút **"Áp dụng (đáp án +
   giải thích)"** — nhãn nút liệt kê đúng những ô sẽ bị ghi. Nút chỉ ghi một ô
   khi chỉ có một bản sửa.
4. Bộ lọc **"Đề bài sai"** là nhóm KHÔNG có nút áp dụng. Nếu thấy nút ở đó thì
   có gì đó sai, dừng lại và báo.

Rollback: [`../supabase/rollback/20260831_question_audit_full_check_rollback.sql`](../supabase/rollback/20260831_question_audit_full_check_rollback.sql).
**Có mất dữ liệu** — nó xoá năm cột mới, tức là mất mô tả lỗi theo phần và các
bản sửa `solution` chưa áp. File có sẵn câu SELECT để xuất ra trước.

## 8nonies. Nạp `20260901_question_audit_scope.sql` — quét câu chưa phân loại và quét toàn bộ

**ĐÃ NẠP** — xác minh 2026-09-07: hàm `question_audit_scope_ids` tồn tại (gọi qua PostgREST chạy tới thân hàm).

Vá một điểm mù và một cái bẫy im lặng:

1. **Câu chưa phân loại là điểm mù hoàn toàn.** Truy vấn cũ nối trong với
   `question_taxonomy`, nên câu không có dòng phân loại thì **không lượt quét nào
   chạm tới được** — chọn phạm vi kiểu gì cũng vậy. Đó đúng là nhóm nguy hiểm
   nhất: đợt nhập mới thường chưa kịp phân loại tay.
2. **Trần 1000 dòng của PostgREST.** Supabase đặt `db-max-rows` mặc định 1000, nên
   `.limit(2000)` từ client vẫn chỉ nhận về 1000 dòng **im lặng**. Một lượt "quét
   toàn bộ" dựng bằng truy vấn thường sẽ tự cắt cụt mà không báo gì.

Migration thêm `question_audit_scope_ids(...)` trả `jsonb {ids, total}` — vô hướng
nên không đụng trần đó, và `total` là số đếm **trước** khi cắt, để trang nói thẳng
"phạm vi có N câu, lượt này chạy M câu".

**Thứ tự: migration trước, code sau.** Route `start` gọi hàm này ở **mọi** chế độ,
kể cả quét theo chương — chưa có hàm thì nút "Bắt đầu quét" lỗi hoàn toàn.

1. Chạy [`../supabase/migrations/20260901_question_audit_scope.sql`](../supabase/migrations/20260901_question_audit_scope.sql).
   Khối hậu kiểm **gọi thật** hàm một lượt và kiểm rằng chế độ `taxonomy` không
   phạm vi vẫn báo `SCOPE_REQUIRED` — nếu không, "theo chương" sẽ âm thầm biến
   thành "toàn bộ ngân hàng".
2. Đếm nhóm điểm mù trước khi quét:

   ```sql
   SELECT (public.question_audit_scope_ids('chua_phan_loai'))->>'total' AS chua_phan_loai, (public.question_audit_scope_ids('tat_ca'))->>'total' AS tong_cong;
   ```

3. Trên trang: ba nút chế độ, và một dòng xem trước hiện **số câu + ước tính chi
   phí** trước khi bấm. Ước tính đo từ chi phí THẬT của các lượt đã chạy, nên lần
   đầu nó ghi "chưa đo được" — quét một bài nhỏ trước rồi con số mới hiện.
4. Hai chế độ mới bắt **bấm hai lần**. Nút đổi sang đỏ và ghi rõ số câu.
5. Trần mỗi lượt vẫn là `QUESTION_AUDIT_MAX_QUESTIONS` (mặc định 300), hàm chặn
   cứng ở 5000. Phạm vi lớn hơn trần thì quét nhiều lượt — trạng thái duyệt lưu
   theo từng dòng nên không mất việc đã xử.

Rollback: [`../supabase/rollback/20260901_question_audit_scope_rollback.sql`](../supabase/rollback/20260901_question_audit_scope_rollback.sql).
**Deploy code cũ TRƯỚC rồi mới chạy rollback** — xoá hàm trong khi code mới còn
chạy sẽ làm nút quét lỗi ở mọi chế độ.

## 8decies. Nạp `20260902_question_audit_incremental.sql` — quét dần dần

**ĐÃ NẠP** — xác minh 2026-09-07: `question_audit_select_scope` nhận đủ **8 tham số** của bản này (bản cũ 6 tham số thì PostgREST đã trả `PGRST202`).

Vá một lỗi im lặng: `question_audit_scope_ids` lấy `ORDER BY id LIMIT p_limit`,
mà trần mặc định là 300 câu/lượt còn ngân hàng có 1436 câu. Bấm "Toàn bộ ngân
hàng" năm lần sẽ quét **đúng 300 câu đầu năm lần**, và 1136 câu còn lại không bao
giờ tới lượt — mỗi lượt trông vẫn "chạy xong 300/300" nên không có dấu hiệu gì.

Hàm MỚI `question_audit_select_scope` thêm `p_offset` (phân trang cho tab Gợi ý
AI) và `p_bo_qua_da_quet` (loại câu đã có finding). Hàm cũ **giữ nguyên**, không
drop — code cũ vẫn chạy, và rollback code không cần rollback database.

1. Chạy [`../supabase/migrations/20260902_question_audit_incremental.sql`](../supabase/migrations/20260902_question_audit_incremental.sql).
   Hậu kiểm gọi thật hàm và kiểm rằng bật `p_bo_qua_da_quet` cho tập **nhỏ hơn
   hoặc bằng** — lớn hơn nghĩa là mệnh đề lọc đang nới ra thay vì siết lại.
2. Deploy code. Trang quét có thêm ô tick **"Bỏ qua câu đã quét ở lượt trước"**,
   mặc định BẬT.
3. Xem còn bao nhiêu câu chưa quét lần nào:

   ```sql
   SELECT (public.question_audit_select_scope('tat_ca', NULL,NULL,NULL,NULL, 1, 0, true))->>'total';
   ```

   Con số đó giảm sau mỗi lượt. Về 0 là đã phủ hết ngân hàng.

**Cùng đợt này, hai bản sửa không cần migration:**

- **Trang kết quả không còn đứng hình.** Trước đây nạp tới 400 dòng một lần, mỗi
  dòng kèm nội dung câu và toàn bộ phương án, rồi render tất cả bằng MathJax —
  và làm lại việc đó sau **mỗi** lô 5 câu. Giờ phân trang 25 dòng có nút "Tải
  thêm", và trong lúc quét chỉ làm mới danh sách sau mỗi 6 lô. Thanh tiến trình
  vẫn nhích sau mỗi lô.
- **Tab "Gợi ý AI" chọn được phạm vi**: câu đang chọn / toàn bộ câu chưa phân
  loại / toàn bộ ngân hàng. Hai chế độ sau lấy id từ server và gọi từng trang 50
  câu, có thanh tiến trình và nút Dừng. Chế độ "toàn bộ ngân hàng" **bỏ tick
  sẵn mọi dòng** vì nó ghi đè lên phân loại tay.

## 8undecies. Nạp `20260903_question_audit_fix_apply.sql` — SỬA LỖI, nút Áp dụng không chạy

**CHƯA XÁC MINH ĐƯỢC — ưu tiên cao.** Hàm `apply_question_audit_finding` có tồn tại, nhưng nó đã tồn tại từ `20260830` **với đúng chữ ký này**, nên gọi qua PostgREST không phân biệt được bản cũ hay bản đã vá. Muốn biết chắc phải đọc thân hàm bằng `pg_get_functiondef` (tìm `array_append(v_applied, 'dap_an'::text)`) — cần kết nối Postgres trực tiếp. Nếu chưa nạp thì nút "Áp dụng" ở `/admin/questions/audit` hỏng hoàn toàn với **mọi** đề xuất.

Triệu chứng: bấm Áp dụng trả 409 kèm `malformed array literal`, không phụ thuộc
dạng câu hay loại kết luận.

Nguyên nhân, trong `20260831`:

```sql
v_applied := v_applied || 'dap_an';   -- text[] || unknown
```

Toán hạng phải là literal **chưa có kiểu**. Toán tử `||` khớp được cả
`anyarray || anyelement` lẫn `anyarray || anyarray`; Postgres chọn dạng thứ hai,
tức là cố đọc `dap_an` như một array literal. Sửa bằng
`array_append(v_applied, 'dap_an'::text)`.

**Bài học vào postflight.** `20260831` đếm cột và đếm quyền, đạt hết, trong khi
hàm hỏng hoàn toàn — vì lỗi này chỉ nổ **lúc chạy**. Postflight của `20260903`
**gọi thật** hàm với một id không tồn tại và bắt buộc nó phải đi tới
`FINDING_NOT_FOUND`; lỗi khác là fail. Migration nào đụng thân hàm PL/pgSQL cũng
nên làm vậy.

1. Chạy [`../supabase/migrations/20260903_question_audit_fix_apply.sql`](../supabase/migrations/20260903_question_audit_fix_apply.sql).
2. Mở lại lượt quét cũ, bấm Áp dụng trên một dòng bất kỳ. Không cần quét lại:
   bản hỏng ném lỗi **trước** khi ghi, nên không có dữ liệu nào bị sửa dở và mọi
   finding vẫn ở `cho_duyet`.

Không cần rollback: bản trước không áp dụng được gì.

## 8duodecies. Nạp `20260904_homework_session_difficulty.sql` — mỗi đoạn bài tập là một đường dốc

**ĐÃ NẠP** — xác minh 2026-09-06 bằng `pg_get_functiondef`: thân hàm live của `get_homework_attempt_questions` có `cognitive_level`, mà chuỗi đó không xuất hiện ở đâu trong `20260827_homework_test_phase.sql`, nên bản live đúng là bản của file này.

Migration trả thêm `cognitive_level` và `difficulty` vào payload của
`get_homework_attempt_questions`. Luật xếp nằm ở client
([`../src/lib/homework/session-order.ts`](../src/lib/homework/session-order.ts),
hàm thuần, 10 test): rải đều từng mức ra khắp các đoạn TRƯỚC, rồi mới sắp tăng
dần TRONG từng đoạn. Làm ngược lại — sắp cả bài rồi cắt — cho ra đoạn cuối gồm
mười câu vận dụng cao liên tiếp, đúng thứ cần tránh.

Thân hàm chép nguyên từ `20260827`; hai trường mới **cố ý** nằm ngoài mọi mệnh
đề `v_reveal`/`show_feedback_immediately`. Độ khó đã hiện công khai thành nhãn
NB/TH/VD/VDC ở giao diện học sinh và biết mức của một câu không cho biết đáp án
của nó. Đặt cổng vào đây thì học sinh **đang làm bài dở** nhận `NULL`, mọi câu
tụt về `NB`, và bài mất đường dốc đúng lúc cần nó nhất.

1. Chạy [`../supabase/migrations/20260904_homework_session_difficulty.sql`](../supabase/migrations/20260904_homework_session_difficulty.sql).
2. Chạy hậu kiểm ở cuối file. Cột `must_be_zero_thieu_truong_moi` bắt được đúng
   ca "chạy nhầm file cũ đè lên".
3. Mở một bài tập bằng tài khoản học sinh, xem đoạn đầu có đủ cả NB lẫn VD
   không. **Đừng kiểm bằng Supabase SQL Editor** — editor chạy bằng vai trò chủ
   sở hữu nên `auth.uid()` là NULL và hàm ném `UNAUTHENTICATED`.

Hoàn tác: chạy lại khối `get_homework_attempt_questions` của `20260827`. Không
có thay đổi schema nào để lùi.

**Bài đang làm dở xếp lại MỘT LẦN.** `homework_answers` khoá theo `question_id`
nên không mất câu trả lời; học sinh chỉ thấy một câu đã làm nằm ở đoạn khác.

## 8tredecies. Nạp `20260905_practice_exams_no_timer.sql` — gỡ đồng hồ khỏi đề ôn tập

**ĐÃ NẠP** (chủ dự án nạp 2026-09-03) — hậu kiểm lại 2026-09-07: không còn đề ôn tập nào mang `duration <> 0`.

Triệu chứng: đề ôn tập theo chương hiện thời gian làm bài tính bằng phút và đếm
ngược như đề thi.

Nguyên nhân ở `/admin/exams/[examId]/publish`, ba lỗi cùng một chỗ: ô "Thời gian
làm bài" hiện cho **mọi** đề; prefill `data.duration || 90` (số 0 là falsy nên đề
ôn tập lưu đúng 0 vẫn hiện thành 90); `handleSave` ghi `duration: duration` vô
điều kiện. Mà muốn xuất bản thì **bắt buộc** qua trang đó — nên mọi đề ôn tập
từng xuất bản đều đã bị đóng dấu 90 phút, im lặng.

Phần còn lại của hệ thống vốn đúng: `duration = 0` là không giới hạn, trigger
chốt hạn nộp của `20260722` chỉ chạy với `simulation`, và trang tạo đề ghi đúng
0. Chỉ một màn hình làm hỏng cả chuỗi.

Bản sửa source chặn đường ghi lại; file SQL này dọn phần đã ghi rồi.

1. Chạy phần **TIỀN KIỂM** ở đầu file để xem sẽ đụng vào đề nào.
2. Chạy [`../supabase/migrations/20260905_practice_exams_no_timer.sql`](../supabase/migrations/20260905_practice_exams_no_timer.sql).
3. Chạy hậu kiểm. Cột `must_be_zero_de_thi_mat_gio` là chốt theo hướng ngược:
   đề **thi** đã xuất bản mà `duration = 0` là mất luôn phép chặn nộp muộn phía
   server — dừng lại xem, đừng bỏ qua.
4. Mở một đề ôn tập ở trang xuất bản. Phải thấy "Hạn làm bài" với hai ô **ngày**,
   không còn ô "Thời gian làm bài (phút)".

Hoặc chạy cả hậu kiểm của `20260905` lẫn `20260906` bằng một lệnh:

```powershell
npm.cmd run exams:check-practice
```

Không có đường lùi, và không giả vờ là có: giá trị cũ là rác do lỗi sinh ra chứ
không phải lựa chọn của giáo viên. Muốn giữ dấu vết thì lưu kết quả tiền kiểm.

Với bài **đang làm dở**: đây là nới lỏng, không phải siết. Học sinh mất đồng hồ
đếm ngược và không còn bị tự động nộp. Không bài nào bị chấm lại.

## 8quaterdecies. Nạp `20260906_practice_exams_unlimited_attempts.sql` — đề ôn tập làm lại tuỳ ý

**ĐÃ NẠP** (chủ dự án nạp 2026-09-03) — hậu kiểm lại 2026-09-07: không còn đề ôn tập nào mang `max_attempts <> 0`.

Đề ôn tập theo chương chỉ làm được một lần. Ôn tập là để học sinh luyện tới khi
chắc, nên giới hạn lượt ở đây trái với chính mục đích của nó.

Quy ước `max_attempts = 0` = không giới hạn **đã có sẵn** từ `20260722`
(`start_exam_attempt` chỉ chặn khi `COALESCE(max_attempts, 1) > 0`) và `20260803`
(`attempts_remaining = NULL`), và giao diện học sinh cũng đã đúng — trang chuẩn
bị thi tự bỏ phần "/N lượt". Không phải sửa một dòng SQL runtime nào; chỉ cần dữ
liệu mang đúng giá trị.

Chỗ hỏng vẫn là trang cấu hình, y hệt lỗi `duration`: `data.max_attempts || 1`
nuốt mất số 0, ô nhập đặt `min={1}` nên không gõ 0 vào được, và `handleSave` ghi
lại vô điều kiện.

1. Chạy phần **TIỀN KIỂM** ở đầu file.
2. Chạy [`../supabase/migrations/20260906_practice_exams_unlimited_attempts.sql`](../supabase/migrations/20260906_practice_exams_unlimited_attempts.sql).
3. Chạy hậu kiểm. `must_be_zero_de_thi_mat_gioi_han` bắt ca ngược: đề **thi** mà
   làm lại vô hạn là hỏng cả việc chấm.
4. Mở một đề ôn tập ở trang xuất bản — ô "Số lần làm tối đa" phải hiện chữ
   "Không giới hạn" chứ không phải ô nhập số.

`npm run exams:check-practice` chạy cả bốn phép kiểm của hai file, kể cả hai
chốt ngược. Script chỉ đọc bảng `exams`; nó cũng báo khi database KHÔNG có đề ôn
tập nào, vì "0 đề sai trên 0 đề" đạt một cách rỗng và không chứng minh được gì.

Nới lỏng, không siết: học sinh đã dùng hết lượt sẽ vào làm lại được. Không lượt
làm nào bị xoá, không điểm nào đổi.

## 8quindecies. Nạp `20260907_fix_profile_class_ids.sql` — hồ sơ mang lớp không có thật

**ĐÃ NẠP** (chủ dự án nạp 2026-09-04) — hậu kiểm lại 2026-09-07: 16/17 hồ sơ có `class_id` khớp `classes.id`; một hồ sơ còn `9/1` là ca lớp 9 đã biết, chủ dự án chốt để nguyên.

Form đăng ký cũ hỏi "Lớp" bằng ô **chữ tự do** ("VD: 12A1") và ghi thẳng vào
`profiles.class_id` — trong khi cột đó là **khoá** trỏ tới `classes.id`, có dạng
`class_1781517811246`. Không có FOREIGN KEY nào chặn, nên database nhận tuốt.

Đo trên Primary 2026-09-04: **5 hồ sơ** mang `"10a1"`, `"12"`, `"9/1"`, `"10"`,
`"10A5"`. Không giá trị nào trỏ tới lớp nào.

Hỏng theo kiểu **vắng mặt**, nên không màn hình nào báo lỗi: bài tập giao theo
lớp không tới được họ (`homework_assignment_recipients` khớp bằng `class_id`), họ
biến mất khỏi bộ lọc lớp ở `/admin/students`, và `classes.student_count` đếm
thiếu. Nhìn hồ sơ vẫn thấy "có lớp".

1. Chạy **PHẦN 1** (tiền kiểm) ở đầu file.
2. Chạy [`../supabase/migrations/20260907_fix_profile_class_ids.sql`](../supabase/migrations/20260907_fix_profile_class_ids.sql).
3. Đọc **PHẦN 3**. File chỉ sửa khối 10/11/12 và chỉ khi khối đó có **đúng một**
   lớp; ca còn lại phải người quyết. Dữ liệu 2026-09-04 còn đúng một ca: `"9/1"`
   — học sinh lớp 9, mà `classes.grade` lẫn `profiles.grade` đều
   `CHECK IN (10, 11, 12)`.
4. Hậu kiểm chỉ về 0 **sau khi** đã xử lý xong PHẦN 3. Chạy ngay sau bước 2 thì
   nó còn đúng số ca của PHẦN 3 — đó là đúng, không phải lỗi.

Chạy thử logic trên dữ liệu thật trước khi nạp: sửa 4 dòng, để lại 1.

Bản sửa source đi kèm: form đăng ký giờ là ô **chọn** 10/11/12, và client không
còn được gửi `class_id` — server tra ra khoá lớp thật. Nhận khoá từ client là mở
lại đúng cái cửa vừa đóng.

**Còn nợ một FOREIGN KEY.** Gốc của lỗi là `profiles.class_id` không có FK sang
`classes.id`. Chưa thêm được vì dữ liệu chưa sạch (ca lớp 9), và vì `ON DELETE`
phải là `SET NULL` chứ tuyệt đối không `CASCADE` — xoá một lớp mà cascade là xoá
luôn hồ sơ học sinh. Ghi chú đầy đủ ở cuối file migration.

### Mọi đường ghi `class_id` — rà ngày 2026-09-04

Bốn chỗ, và chỉ hai chỗ được phép ghi khoá lớp:

| Chỗ | Trước | Sau |
|---|---|---|
| Form đăng ký | ô gõ tự do | chọn khối 10/11/12, **server** tra ra khoá |
| `/admin/users` | ô gõ tự do | ô chọn lớp có thật |
| `/admin/classes` | đã đúng — ghi khoá thật | không đổi |
| `/student/settings` | ô gõ tự do, ghi cột **không tồn tại** | bỏ hẳn ô |

Học sinh **không được** đổi lớp của chính mình: trigger `protect_profile_writes`
(`20260722:2393`) ném `PROFILE_SECURITY_FIELD_UPDATE_FORBIDDEN` khi `class_id`
đổi. Và học sinh cũng **không đọc được** bảng `classes` (RLS chỉ mở cho admin và
giáo viên chủ nhiệm). Ô ở `/student/settings` vừa không đọc vừa không ghi được —
nên bỏ, không phải làm xám.

**Lỗi kèm theo, đã sửa cùng đợt:** `/student/settings` select và update cột
`profiles.class_name`, **không tồn tại**. PostgREST trả `42703` cho cả câu, và
chỗ đó chỉ hứng `data` chứ không hứng `error` — nên form hiện **trống trơn** (kể
cả Họ và tên) và nút "Lưu thay đổi" **chưa bao giờ chạy được**, không một thông
báo nào. Một cột sai làm chết cả hai chiều đọc và ghi.

Ba trạng thái của `class_id` phải phân biệt được ở mọi màn hình — dùng
[`describeClassId`](../src/lib/classes/class-options.ts): `NULL` = chưa xếp lớp;
khớp = tên lớp; không khớp = **hiện nguyên giá trị rác** kèm "không khớp lớp
nào". Gộp hai trạng thái cuối thành một chữ "Lớp khác" chính là cách lỗi này sống
sót lâu như vậy.

### Cách xếp lớp cho học sinh bằng tay

`/admin/classes` → chọn lớp ở cột trái → ba nhóm hiện bên phải:

- **Chưa có lớp** — `class_id` là NULL.
- **Trong lớp này**.
- **Lớp khác** — bấm dấu **+** để chuyển sang lớp đang chọn.

Học sinh có `class_id` hỏng nằm ở nhóm **Lớp khác**, và từ 2026-09-04 hiện nguyên
giá trị rác kèm chữ "không khớp lớp nào" — trước đây mọi dòng đều ghi "Lớp khác"
nên hồ sơ hỏng trông y hệt hồ sơ đang ở một lớp thật.

## 8sexdecies. Nạp `20260908_get_my_grade.sql` — `/learn` tự mở đúng lớp của học sinh

**ĐÃ NẠP** — xác minh 2026-09-06: `to_regprocedure('public.get_my_grade()')` khác NULL, gọi qua PostgREST trả `null` (đúng, vì service key không có `auth.uid()`).

Phiên học sinh không có đường nào biết lớp của mình: `profiles.grade` NULL ở
23/24 hồ sơ, còn `classes.grade` thì RLS (`20260722`) chỉ mở cho admin và giáo viên
chủ nhiệm. Hàm `get_my_grade()` là `SECURITY DEFINER` trả ĐÚNG MỘT số nguyên về
chính người gọi — cùng khuôn với các helper `get_my_*` của `20260722`.

**Cố ý KHÔNG backfill `profiles.grade` từ `classes.grade`.** `AssessmentListPage`
lọc đề bằng `query.eq('grade', studentGrade)` khi cột đó có giá trị; hiện có 3 đề
mang `grade = NULL`, 2 trong đó đã xuất bản — điền `profiles.grade` là lập tức
**giấu hai đề đó khỏi mọi học sinh**. Hàm này chỉ phục vụ sắp xếp giao diện.

1. Chạy [`../supabase/migrations/20260908_get_my_grade.sql`](../supabase/migrations/20260908_get_my_grade.sql).
2. Hậu kiểm ở cuối file (3 cột `must_be_zero`).
3. Kiểm hành vi bằng JWT học sinh đã xếp lớp: `select public.get_my_grade();`.
   **Supabase SQL Editor không dùng được** — editor chạy bằng vai trò chủ sở hữu
   nên `auth.uid()` là NULL và hàm luôn trả NULL, trông y hệt “hàm hỏng”.

Hoàn tác: `DROP FUNCTION public.get_my_grade();`. Không đổi dữ liệu.

## 8septendecies. Nạp `20260909_exams_grade_updatable.sql` — sửa được lớp của đề

**ĐÃ NẠP** — xác minh 2026-09-06: `has_column_privilege('authenticated', 'public.exams', 'grade', 'UPDATE')` trả `true`.

`20260722:3346` grant UPDATE trên `exams` theo **danh sách cột đóng**, và `grade`
không có trong đó. Nên lớp chỉ đặt được đúng một lần lúc tạo đề; hai đề đã xuất
bản đang mang `grade = NULL` không có đường nào sửa ngoài việc xoá đi tạo lại — mà
tạo lại thì mất hết lượt làm của học sinh đã nộp.

Cùng họ với lỗi ngày 2026-09-03 (`max_attempts` trong câu INSERT làm đứt cả trang
tạo đề). Danh sách cột đóng là quyết định đúng, nhưng nó đòi mỗi cột mới phải được
cấp quyền tường minh — xem mục 9.

1. Chạy [`../supabase/migrations/20260909_exams_grade_updatable.sql`](../supabase/migrations/20260909_exams_grade_updatable.sql).
2. Hậu kiểm (2 cột). Cột thứ hai là chốt ngược: `scoring_profile` **không**
   được trở thành UPDATE được — đổi hồ sơ điểm của đề đã có câu làm mọi trọng số
   thành sai thang.
3. Mở `/admin/exams/<id>/publish`, chọn **Lớp**, bấm Lưu.

### Cách cho đề thi thử chỉ hiện với lớp 12

Đặt `exams.grade = 12` cho đề thi thử. `exams.grade = NULL` nghĩa là **đề cho mọi
lớp**, không phải đề thiếu dữ liệu — bộ lọc của học sinh dùng
`grade.is.null,grade.eq.<khối>` chứ không dùng `.eq()` trần. Dùng `.eq()` thì hai đề
`grade = NULL` đang xuất bản biến mất khỏi **tất cả** học sinh cùng lúc, im lặng.

**"Thi thử" và "Thi học kì" cùng là `exam_mode = 'simulation'`**, chỉ khác
`scoring_profile` (`moet_standard` vs `custom`). Không chặn được nhóm này bằng
`exam_mode`; lớp là đường đúng.

**CẢNH BÁO cho kế hoạch "lớp 10/11 có thi học kì".** `student_has_feature('simulation')`
mặc định **TẮT** cho gói `basic`, mà 17/22 học sinh đang là `basic`. Các em đó
không thấy **bất kỳ đề `simulation` nào**, kể cả thi học kì, bất kể cột lớp. Muốn
lớp 10/11 thi học kì được thì phải nâng các em lên `full` ở `/admin/access`.

## 8octodecies. Nạp `20260910_them_chuong_day_so.sql` — thêm chương Dãy số vào cây cũ

**ĐÃ NẠP** — xác minh 2026-09-06: `categories` có 4 bản ghi khớp "dãy số"/"cấp số".

Cây phân loại cũ có "Cấp số cộng" và "Cấp số nhân" nhưng **không** có "Dãy số",
trong khi ngân hàng có 112 câu thuộc mạch này (phần lớn từ bộ đề OCR giữa kì lớp
11). Không có chỗ để xếp, chúng bị đẩy đi nơi khác: 52 câu sang "Tổ hợp và nhị
thức Newton", 36 câu sang "Thống kê liên tục", 8 câu sang "Lượng giác (Lớp 11)",
và **0 câu** vào đúng chương.

Ba mục con đặt theo đúng khuôn của hai chương hàng xóm (một mục lý thuyết, một
mục Đúng/Sai, một mục vận dụng) — lệch khuôn thì màn chọn câu hiện ba chương cạnh
nhau với ba kiểu chia khác nhau.

Sau khi nạp, chạy lớp luật để xếp lại:

```powershell
npm.cmd run questions:classify-rules              # chạy thử
npm.cmd run questions:classify-rules -- --ghi     # ghi thật
```

Kết quả lượt 2026-09-05: 112 câu dãy số từ **0 → 110** vào đúng chương; toàn ngân
hàng 1324 → 1511 câu đã phân loại. Mặc định script **không ghi đè** câu đã phân
loại; `--sua-sai` mới cho phép, và chỉ với câu mà hàng rào luật khẳng định đang
sai. Mọi lượt ghi để lại file hoàn tác `.taxonomy-added-*.json` /
`.taxonomy-backup-*.json` (đã gitignore).

## 8novendecies. Nạp `20260920_feedback_anticheat_rls.sql` — hai lỗ quyền ở góp ý và nhật ký chống gian lận

**CHƯA NẠP.** File migration viết 2026-09-20, checklist này viết 2026-10-27. Chạy
nó cần quyền database nên chỉ chủ dự án làm được — phiên AI không chạy được bước
nào ở đây. Vì vậy mọi con số dưới đây là **kỳ vọng**, không phải kết quả đo.

Hai lỗ, [`VIEC_DANG_MO.md`](VIEC_DANG_MO.md) mục A19 và A20:

- **A19 — `question_feedbacks`.** Toàn bộ SQL của repo chỉ có đúng một policy cho
  bảng này (`"Admin can manage all feedbacks"`, `database/FIX_ADMIN_RLS_COMPLETE.sql:154`),
  và **không file nào** chạy `ENABLE ROW LEVEL SECURITY` cho nó. Hai trạng thái,
  hai lỗi trái ngược nhau: RLS đang **tắt** thì ai đăng nhập cũng `SELECT` được
  góp ý của mọi học sinh khác, kèm tên người gửi và nội dung họ viết; RLS đang
  **bật** thì học sinh nhận `42501`, nút "Gửi góp ý" ở `/result` hỏng với tất cả
  và hộp việc `/admin/feedback` không bao giờ có gì mới. Chỉ database đang chạy
  mới biết là cái nào — **preflight trả lời câu đó trước khi chạy bất cứ gì**.
- **A20 — `anti_cheat_logs`.** `"System can insert anti-cheat logs" FOR INSERT
  WITH CHECK (true)` (`database/EXAM_SYSTEM_SCHEMA.sql:496`) không ràng buộc
  `attempt_id` phải thuộc người gọi. Ai đăng nhập cũng chèn được bản ghi "chuyển
  tab" vào lượt thi của **bất kỳ** học sinh nào nếu biết `attempt_id`. Một cuốn
  sổ ai cũng viết vào được thì không còn là bằng chứng.

Migration bật RLS **và** tạo policy trong **cùng một transaction**. Bật RLS trước
khi có policy là chặn đứng đường ghi đang chạy, nên hai việc không tách file
được. Phạm vi: một hàm helper mới (`owns_exam_attempt`), bật RLS cho một bảng,
dựng lại năm policy. Không đổi dữ liệu, không đổi cấu trúc, không đổi `GRANT`.

### Hai thứ sẽ đổi thấy được — quyết trước khi chạy, không phải sau

**1. Tài khoản `role = 'teacher'` sẽ thấy hộp góp ý RỖNG.** `src/middleware.ts`
cho cả `teacher` lẫn `admin` vào `/admin`, nhưng policy của bảng này là exact
`admin`. Hôm nay giáo viên đọc được góp ý **chỉ vì RLS đang tắt** — đọc nhờ một
lỗi, không nhờ một quyền. Ba chỗ rỗng theo cùng lúc: [`/admin/feedback`](../src/app/admin/feedback/page.tsx),
thẻ đếm "góp ý chờ xem" ở [`/admin`](../src/app/admin/page.tsx), và cột góp ý
trong [`/admin/questions`](../src/app/admin/questions/page.tsx). Migration cố ý
**không** nới sang `teacher`: `AGENTS.md` mục 4 xếp sai lệch teacher/admin là
**P1 đang mở** và dặn thẳng "không nới policy riêng lẻ để chữa triệu chứng" —
sửa nó phải đồng bộ middleware, handler, RLS và UI trong một lần. Nếu chủ dự án
đang xem góp ý bằng tài khoản `teacher` thì xử lý chuyện đó **trước** bước 1.

**2. Nếu preflight cho biết RLS đang TẮT** thì sau migration học sinh mất đường
đọc góp ý của người khác — đó chính là mục đích. Không dòng nào bị xoá: preflight
đếm sẵn `tong_dong` và `gop_y_lac_luot_thi` để biết bản sửa đụng tới bao nhiêu
dòng trước khi chạm vào gì.

Chạy SQL bằng gì: xem mục 8 ("Chạy SQL bằng gì") — dán trọn file vào Supabase SQL
Editor, hoặc `psql`.

### Thứ tự

1. **Preflight** — [`../supabase/preflight/20260920_feedback_anticheat_rls_preflight.sql`](../supabase/preflight/20260920_feedback_anticheat_rls_preflight.sql).
   Chỉ đọc. Đọc bảng kết luận ở câu lệnh cuối, và **đọc khác preflight thường**:
   - Bốn dòng `chan_*` phải **= 0**. Hai dòng `chan_thieu_ham_*` đòi
     `viewer_is_admin()` (từ `20260812`, mục 8quinquies) và
     `can_manage_exam_attempt(text)` (từ `20260722`, mục 8) — cả hai migration
     đó đã xác minh live, nên hai dòng này ra 0 là bình thường; khác 0 nghĩa là
     database này không phải Primary như tưởng, **dừng lại**.
   - `xac_nhan_loi_A19_rls_dang_tat` — **đây là câu trả lời quan trọng nhất của
     cả file**. `1` = RLS đang tắt (góp ý đang lộ chéo giữa học sinh). `0` = RLS
     đang bật (nút "Gửi góp ý" đang hỏng với mọi học sinh). Đối chiếu với ảnh
     chụp 1. Hai kết quả dẫn tới hai cách đọc bước 5 khác nhau.
   - `xac_nhan_loi_A19_khong_co_policy_hoc_sinh` kỳ vọng **0**,
     `xac_nhan_loi_A20_insert_with_check_true` kỳ vọng **1**,
     `xac_nhan_loi_policy_khong_co_TO` kỳ vọng **≥ 2**. Các dòng
     `xac_nhan_loi_*` ra ngược kỳ vọng nghĩa là ai đó đã sửa ngoài quy trình —
     **đừng chạy migration**, tìm hiểu vì sao trước, vì postflight sẽ "đạt" dù
     trạng thái thật là gì.
   - `ham_owns_exam_attempt_da_ton_tai` thường **0**; khác 0 nghĩa là migration
     đã chạy rồi, nhảy xuống bước 3.
2. **Migration** — chạy trọn [`../supabase/migrations/20260920_feedback_anticheat_rls.sql`](../supabase/migrations/20260920_feedback_anticheat_rls.sql)
   một lần. Nó tự kiểm **trước `COMMIT`** và raise một trong các mã này nếu
   không đạt: `THIEU_BANG`, `THIEU_HAM`, `RLS_CHUA_BAT`,
   `CON_POLICY_KHONG_GIOI_HAN_ROLE`, `CON_DOC_BANG_KHAC`,
   `INSERT_KHONG_RANG_BUOC`, `HAM_SAI`, `THIEU_QUYEN_EXECUTE`. Raise là
   transaction rollback trọn vẹn — không có trạng thái nửa vời, chạy lại được
   sau khi sửa nguyên nhân. `THIEU_QUYEN_EXECUTE` đáng để ý nhất: thiếu
   `EXECUTE` trên `owns_exam_attempt()` thì học sinh nhận **lỗi** thay vì ghi
   được, tức lỗ A19 đổi thành lỗi A19.
3. **Postflight** — [`../supabase/preflight/20260920_feedback_anticheat_rls_postflight.sql`](../supabase/preflight/20260920_feedback_anticheat_rls_postflight.sql).
   Mọi dòng `must_be_zero` phải **= 0** (13 dòng). Bốn dòng dễ bị bỏ qua mà quan
   trọng: `ham_thieu_search_path` (`SECURITY DEFINER` không cố định `search_path`
   là đường leo quyền kinh điển), `anon_van_goi_duoc_ham` (khách không được gọi
   helper), `hoc_sinh_sua_xoa_duoc_gop_y` (gửi rồi thì không sửa, không rút), và
   `policy_cu_con_sot`. Đọc cả ảnh chụp `policy_sau_khi_sua`: cột `ap_cho_role`
   không được còn `{public}` ở dòng nào.
4. **Phép thử thật bằng JWT — không bỏ được.** `AGENTS.md` mục 4 nói thẳng:
   postflight đọc catalog **không** chứng minh được lớp lỗi này; `20260809` từng
   có postflight đạt toàn bộ trong khi tính năng hỏng hoàn toàn.

```bash
# Chỉ các nhánh PHẢI-BỊ-CHẶN. Không ghi gì.
node --env-file=.env scripts/feedback-anticheat-rls-check.mjs \
  --email <email-hoc-sinh-test> --password '<mat-khau>'

# Thêm các nhánh PHẢI-CHO-QUA. GHI THẬT, để lại dòng rác.
node --env-file=.env scripts/feedback-anticheat-rls-check.mjs \
  --email <email-hoc-sinh-test> --password '<mat-khau>' --write
```

   [`scripts/feedback-anticheat-rls-check.mjs`](../scripts/feedback-anticheat-rls-check.mjs)
   đăng nhập bằng anon key qua đúng con đường production (PostgREST) và chạy 6
   phép thử: (1) gửi góp ý vào lượt thi người khác → phải `42501`; (2) ghi
   `anti_cheat_logs` vào lượt thi người khác → phải `42501`; (3) đọc
   `question_feedbacks` → chỉ thấy dòng của mình; (4) học sinh đọc
   `anti_cheat_logs` → phải không thấy gì; (5) gửi góp ý cho lượt thi của mình →
   phải ghi được; (6) ghi `anti_cheat_logs` cho lượt thi của mình → phải ghi
   được. Phép 5 và 6 chỉ chạy với `--write`.

   Ba điều kiện để kết quả có nghĩa:
   - Tài khoản truyền vào phải là `role = 'student'`. Chạy bộ này bằng JWT admin
     cho kết quả vô nghĩa.
   - Phép 1 và 2 — **hai phép quan trọng nhất** — cần một `exam_attempts.id`
     không thuộc học sinh đang đăng nhập: truyền `--other-attempt <id>`, hoặc để
     `SUPABASE_SERVICE_KEY` có trong `.env` cho script tự tìm. Không có cả hai
     thì hai phép đó bị **BỎ QUA**, và bỏ qua **không phải là đạt** — đó là lý do
     script thoát `2` chứ không phải `0`. Mã thoát: `0` đạt hết, `1` có phép
     không đạt, `2` có phép bị bỏ qua.
   - **Tuyệt đối không dùng Supabase SQL Editor để kiểm.** Editor chạy bằng vai
     trò chủ sở hữu nên `auth.uid()` là `NULL` và mọi policy trông như bị bỏ qua.
5. **Dọn rác và kiểm hai luồng thật trên UI.** Chạy `--write` xong, script in
   sẵn các câu `DELETE` ở cuối — chạy chúng bằng service role.

   Rồi kiểm bằng tay, vì script chỉ chứng minh lớp database:
   - Học sinh mở `/result/<attemptId>` của lượt thi **của chính mình** → "Gửi
     góp ý" phải hiện "Đã gửi góp ý thành công!", và dòng đó phải xuất hiện ở
     `/admin/feedback` khi xem bằng tài khoản `admin`. Nếu preflight bước 1 cho
     biết RLS **đang bật** thì đây đúng là luồng đang hỏng — kiểm nó là kiểm bản
     sửa, không phải kiểm lại cái đã chạy.
   - Vào phòng thi, chuyển tab vài lần, rồi đếm bằng service role:
     `select count(*) from public.anti_cheat_logs where attempt_id = '<id>';`
     — phải tăng. **Không tin vào giao diện ở bước này:**
     [`useExamAntiCheat`](../src/hooks/useExamAntiCheat.ts) chỉ `console.warn`
     khi bị từ chối và không bao giờ nói gì với học sinh, nên một đường ghi hỏng
     trông y hệt "không có gì xảy ra". Sổ trống không phải bằng chứng trung thực.

   Một chỗ **sẽ không thấy đổi gì**, đúng như thiết kế: dấu "đã gửi góp ý" ở
   `/result` hiện nằm trong state React và chưa bao giờ được đọc lại từ
   database, nên policy `question_feedbacks_student_read` mới không làm giao diện
   khác đi hôm nay. Nó có mặt để bản sau đọc lại được; đừng tìm một thay đổi
   không tồn tại rồi kết luận policy hỏng.

**Rollback:** [`../supabase/rollback/20260920_feedback_anticheat_rls_rollback.sql`](../supabase/rollback/20260920_feedback_anticheat_rls_rollback.sql).
**Nó khôi phục lại cả hai lỗ** — `anti_cheat_logs` trở về `WITH CHECK (true)`, và
`question_feedbacks` trở về chỉ có policy admin. File cố ý **không** tắt lại RLS:
tắt là mở lại đường cho mọi người đọc góp ý của nhau, nên muốn vậy phải gõ tay,
có ý thức (`ALTER TABLE public.question_feedbacks DISABLE ROW LEVEL SECURITY;`).
Không mất dữ liệu — chỉ đổi policy và gỡ một hàm.

**Nếu triệu chứng sau khi nạp là "học sinh không gửi được góp ý" thì đừng
rollback vội.** Policy mới đòi **cả hai** điều kiện (`student_id = auth.uid()`
**và** `owns_exam_attempt(attempt_id)`), nên nhiều khả năng là `attempt_id`
không thuộc học sinh đó — preflight có cột `gop_y_lac_luot_thi` đếm sẵn số dòng
cũ kiểu này. Chạy script ở bước 4 để biết nhánh nào hỏng trước khi mở lại cả
cánh cửa.

Sau khi nạp xong: sửa dòng trạng thái đầu mục này kèm ngày và kết quả đo thật,
và đóng A19/A20 trong [`VIEC_DANG_MO.md`](VIEC_DANG_MO.md).

## 8vicies. Nạp `20261027_landing_exam_catalog.sql` — phân loại đề ở trang chủ

**CHƯA NẠP** (viết 2026-10-27). Cần quyền database nên chỉ chủ dự án chạy được.

Trang chủ là chỗ **duy nhất** người lạ nhìn thấy đề trước khi có tài khoản, và
hôm nay nó đổ ra một danh sách phẳng: không lớp, không loại đề. Thứ phân loại
duy nhất đang chạy là dải màu bên trái card, băm từ `exams.subject` — mà cả
ngân hàng chỉ có môn Toán, nên **mọi đề ra cùng một màu**.

Dữ liệu phân loại nằm sẵn trong bảng (`grade`, `exam_mode`); cái thiếu là
**quyền đọc**. `20260722:3339` cấp cho `anon` theo danh sách cột đóng, không có
`grade` và `description`; và policy `anon_read_published_simulation_exams` chỉ
cho `exam_mode = 'simulation'`, nên **đề ôn tập chưa bao giờ xuất hiện trên
trang chủ** — đúng loại đề dễ mời người lạ làm thử nhất (không bấm giờ, không
giới hạn lượt) lại là loại bị giấu.

**Mã trang chủ đã chạy được ở CẢ HAI phía.** Chưa nạp file này thì
`getPublishedExamCatalog()` bị từ chối câu select đầy đủ (42501), tự rơi về câu
cũ, và hàng chip lọc theo lớp **tự ẩn**. Nạp file này là bật phân loại lên, chứ
không phải sửa một trang đang hỏng — nên không có áp lực thời gian, và có thể
rollback bất cứ lúc nào mà trang chủ vẫn nguyên vẹn.

### Thứ tự

1. **Preflight** — [`../supabase/preflight/20261027_landing_exam_catalog_preflight.sql`](../supabase/preflight/20261027_landing_exam_catalog_preflight.sql).
   - Ba dòng `chan_*` phải **= 0**; bốn dòng `xac_nhan_*` kỳ vọng **= 1** (đó là
     trạng thái "chưa mở" của hôm nay). Ra ngược kỳ vọng nghĩa là có người đã
     cấp quyền ngoài quy trình — **dừng lại**, postflight sẽ "đạt" bất kể.
   - **Ảnh chụp 3 là phần phải đọc bằng mắt, không lướt.** Nó in toàn bộ
     `description` của đề đã xuất bản — sau migration những dòng chữ đó là nội
     dung **công khai**. Có ghi chú nội bộ (tên học sinh, "đề lớp thầy B",
     "chưa sửa xong") thì sửa **trước**, đừng chạy rồi sửa.
   - Ảnh chụp 4 cho biết trước trang chủ sẽ hiện ra gì: số đề theo lớp và theo
     loại, và danh sách đề ôn tập sắp xuất hiện lần đầu.
2. **Migration** — [`../supabase/migrations/20261027_landing_exam_catalog.sql`](../supabase/migrations/20261027_landing_exam_catalog.sql).
   Cấp `SELECT (grade, description)` trên `exams` và `SELECT (id, exam_id)` trên
   `exam_questions` cho `anon`, rồi thay policy `anon_read_published_simulation_exams`
   bằng `anon_read_published_exam_catalog` (nhận cả `practice`). Tự kiểm trước
   `COMMIT`, trong đó có hai **chốt ngược**: `anon` không được đọc
   `created_by`/`class_id`/`max_attempts`/`passing_score`/`total_score`/
   `start_time`/`end_time`/`scoring_profile`, và không được đọc `questions` hay
   `answers`. Raise là rollback trọn vẹn, chạy lại được.
3. **Postflight** — [`../supabase/preflight/20261027_landing_exam_catalog_postflight.sql`](../supabase/preflight/20261027_landing_exam_catalog_postflight.sql).
   Mọi `must_be_zero` phải **= 0** (12 dòng). Hai dòng quan trọng nhất là
   `anon_doc_duoc_cot_khong_nen_doc` và `policy_khong_con_rang_buoc_is_published`
   — mất vế `is_published` là lộ đề nháp cho cả Internet.
4. **Phép thử thật bằng anon key** — catalog không chứng minh được:

```bash
node --env-file=.env -e 'const u=process.env.NEXT_PUBLIC_SUPABASE_URL,k=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;const g=(q)=>fetch(`${u}/rest/v1/exams?${q}`,{headers:{apikey:k,Authorization:`Bearer ${k}`}}).then(r=>r.json().then(b=>console.log(q,"→",r.status,JSON.stringify(b).slice(0,300))));g("select=id,title,grade,exam_mode&is_published=eq.true");g("select=id,created_by&limit=1");g("select=id,title&is_published=eq.false")'
```

   Đọc ba dòng kết quả, theo đúng thứ tự:
   - Câu 1: trước migration **403 `42501`**, sau migration **200** kèm `grade`.
   - Câu 2 (**chốt ngược**): phải **vẫn 403** — `created_by` không được mở.
   - Câu 3 (**chốt ngược**): phải trả **mảng rỗng** — đề chưa xuất bản không
     được lộ. Trả về dòng nào là dừng và rollback ngay.
5. **Nhìn bằng mắt.** Mở trang chủ ở chế độ ẩn danh: phải thấy hàng chip
   `Tất cả lớp · Lớp 10 · Lớp 11 · Lớp 12` và `Thi thử · Ôn tập`, mỗi chip kèm
   số đề. Bấm một chip → URL thành `/?lop=12#exams` và danh sách đổi theo. Đường
   dẫn đó **gửi được**: dán vào nhóm Zalo lớp 12 là học sinh mở ra thấy đúng đề
   của mình.

**Rollback:** [`../supabase/rollback/20261027_landing_exam_catalog_rollback.sql`](../supabase/rollback/20261027_landing_exam_catalog_rollback.sql).
Thu lại hai cột, trả policy về bản chỉ `simulation`. **Trang chủ không hỏng sau
khi rollback** — mã tự rơi về câu select cũ và ẩn phần lọc theo lớp. Thứ mất đi
là phân loại và tab "Ôn tập", không phải khối đề.

Sau khi nạp xong: sửa dòng trạng thái đầu mục này kèm ngày, và cập nhật dòng
`20261027` ở mục 0.

## 8unvicies. Nạp `20261210_exam_public_private.sql` — đề Công khai / Riêng

**ĐÃ NẠP 2026-12-10** (postflight đạt). Ngày 2026-12-11 thầy mở Công khai 30 đề
trường bằng SQL Editor; phép thử bằng anon key 9/9. Cần quyền database nên chỉ
chủ dự án chạy được.
**Cần `20261027` nạp trước** (mục 8vicies): file này viết lại hai policy của nó.

Thầy chốt 2026-12-10: đề mang tên trường thì Công khai để quảng bá, đề tự soạn từ
ngân hàng câu hỏi thì Riêng. Trước file này app không chọn được theo từng đề:
quyền làm đề đi theo gói, và bật Thi thử cho gói Cơ bản là mở MỌI đề thi thử, kể
cả đề tự soạn.

Sau file này (chỉ đổi với học sinh; admin và giáo viên giữ nguyên):

| | Đề Riêng (mặc định) | Đề Công khai |
|---|---|---|
| Học sinh gói Đầy đủ | làm được | làm được |
| Tài khoản tự đăng ký (gói Cơ bản) | không | làm được, công tắc gói bật tắt thế nào cũng vậy |
| Khách chưa đăng nhập | không thấy | thấy trong danh mục trang chủ |

Đề gắn lớp (`class_id`) vẫn chỉ cho lớp đó. Công tắc Ôn tập / Thi thử ở
`/admin/access` chỉ còn ẩn/hiện mục menu (Thi thử kèm bảng xếp hạng) của gói Cơ
bản. Bài tập về nhà không đổi. Bài đã làm vẫn xem lại được.

### Hai thứ đổi ngay lúc chạy — quyết trước

- **Mọi đề thành Riêng.** Từ lúc chạy tới lúc thầy mở Công khai, trang chủ không
  hiện đề nào và tài khoản gói Cơ bản không làm được đề nào, kể cả đề ôn tập. Làm
  liền một mạch: migration → push code → mở Công khai.
- **Bài đang làm dở của gói Cơ bản trên đề Riêng không tải tiếp, không nộp được.**
  Ảnh chụp 3 của preflight liệt kê; có dòng nào thì đợi các em nộp xong.

### Thứ tự

1. **Preflight** — [`../supabase/preflight/20261210_exam_public_private_preflight.sql`](../supabase/preflight/20261210_exam_public_private_preflight.sql).
   Mọi `chan_*` phải **= 0**; `xac_nhan_chua_co_cot_is_public` kỳ vọng **= 1**.
   - `chan_thieu_policy_20261027` khác 0: chạy mục 8vicies trước.
   - `chan_ham_thieu_hoac_khac_repo` khác 0: trên database có bản hàm khác repo
     (ảnh chụp 1 chỉ hàm nào). Migration sẽ tự dừng ở đó. Đừng sửa tay cho khớp:
     gửi kết quả ảnh chụp 1 để đối chiếu trước.
   - Ảnh chụp 2 liệt kê đề đã xuất bản; cột `goi_y_de_truong` đoán đề mang tên
     trường theo tên đề. Đánh dấu trước những đề sẽ mở Công khai.
2. **Migration** — chạy trọn [`../supabase/migrations/20261210_exam_public_private.sql`](../supabase/migrations/20261210_exam_public_private.sql).
   Có cổng kiểm và tự kiểm trước `COMMIT`; raise là rollback trọn vẹn, sửa
   nguyên nhân rồi chạy lại được. Chạy lại khi đã nạp cũng an toàn.
3. **Postflight** — [`../supabase/preflight/20261210_exam_public_private_postflight.sql`](../supabase/preflight/20261210_exam_public_private_postflight.sql).
   Mọi `chan_*` phải **= 0**.
4. **Push code.** Code mới đọc cột `is_public`: push trước bước 2 là trang danh
   sách đề và trang xuất bản lỗi.
5. **Mở Công khai** ở `/admin/exams`: lọc theo loại đề nếu cần, tích chọn đề mang
   tên trường (hoặc "Chọn tất cả N đề đang hiện"), bấm **Mở công khai**. Từng đề
   thì ở mục "Ai được làm đề" trang xuất bản.
6. **Phép thử thật bằng anon key** — catalog không chứng minh được RLS:

```bash
node --env-file=.env -e 'const u=process.env.NEXT_PUBLIC_SUPABASE_URL,k=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;const g=(p,o={})=>fetch(`${u}/rest/v1/${p}`,{...o,headers:{apikey:k,Authorization:`Bearer ${k}`,"Content-Type":"application/json"}}).then(r=>r.text().then(b=>console.log(p,"→",r.status,b.slice(0,300))));g("exams?select=id,title,exam_mode&is_published=eq.true");g("exam_questions?select=exam_id&limit=5");g("exams?select=id,created_by&limit=1");g("rpc/student_can_open_exam",{method:"POST",body:JSON.stringify({p_is_public:true})})'
```

   Đọc bốn dòng kết quả:
   - Câu 1: **200**, chỉ gồm đề đã mở Công khai. Giữa bước 3 và bước 5 là **mảng
     rỗng** — đúng, không phải lỗi. Có đề Riêng trong đó là dừng và rollback.
   - Câu 2: **200**, chỉ câu của đề Công khai (giữa bước 3 và 5: mảng rỗng).
   - Câu 3 (**chốt ngược**): vẫn **403** — `created_by` không được mở.
   - Câu 4 (**chốt ngược**): **không được 200** (thường 401, mã `42501`) — khách
     không gọi được `student_can_open_exam`.
7. **Thử bằng tài khoản học sinh thật**, gói Cơ bản (ví dụ tài khoản thử):
   - Mở link một đề Công khai: vào được, bấm Bắt đầu được.
   - Mở link một đề Riêng: báo "Đề này chưa mở cho tài khoản của bạn".
   - Học sinh gói Đầy đủ mở cùng đề Riêng đó: vào được.

Phép thử trên Postgres trong máy (PGlite, 192 phép, gồm cả hai lần cố ý làm hỏng
migration để chắc phép thử bắt được) đã chạy với bản này ngày 2026-12-10; nó
không thay được bước 6 và 7.

**Rollback:** [`../supabase/rollback/20261210_exam_public_private_rollback.sql`](../supabase/rollback/20261210_exam_public_private_rollback.sql).
Đưa sáu hàm và hai policy về bản cũ, xoá hai hàm mới, thu quyền UPDATE
(`is_public`), **giữ cột `is_public`** (chạy lại migration là dùng lại ngay lựa
chọn cũ). Revert code trước hoặc cùng lúc. Sau rollback quyền làm đề lại đi theo
gói như trước.

Sau khi nạp xong: sửa dòng trạng thái đầu mục này kèm ngày, và cập nhật dòng
`20261210` ở mục 0.

## 8duovicies. Nạp `20261211_public_exams_simulation_only.sql` — đề Công khai là đề thi thử

**ĐÃ NẠP 2026-12-11.** Thầy dán migration vào SQL Editor. Preflight sạch: 1 bài ôn
tập làm dở bị bỏ; chưa em nào nộp bài trên 30 đề nên không ai mất lượt. Postflight
không chạy riêng: khối tự kiểm cuối migration đòi đúng các điều đó trước `COMMIT`,
và 30 đề đã đổi nên khối đó đã đạt. Phép thử bằng anon key 10/10: khách thấy đúng
30 đề trường, cả 30 là thi thử 90 phút. Còn bước 6 và 7.

Thầy chốt 2026-12-11: thi thử (đồng hồ, giới hạn lượt) thì Công khai; ôn tập
(không đồng hồ, làm lại không giới hạn) thì Riêng, vì mở cho đông người thì số bài
ôn tập, và dung lượng, không có trần. Nhưng 30 đề trường mở Công khai hôm
2026-12-11 đều là đề ôn tập. File này, trong một giao dịch:

- chuyển đúng 30 đề đó (danh sách id viết cứng trong file) sang thi thử: 90 phút,
  2 lượt, luôn mở (bỏ khung ngày), nộp xong xem điểm và đáp án ngay; vẫn Công khai;
- chuyển bài ôn tập đang làm dở trên 30 đề sang `abandoned`: hàm nộp bài ôn tập
  từ chối đề không còn là ôn tập, còn trang thi thử tính giờ từ lúc bắt đầu bài cũ;
- thêm ràng buộc `exams_practice_never_public`: database từ chối mọi đề ôn tập
  Công khai.

Không định nghĩa lại hàm hay policy nào. Trang quản trị không tự làm được việc
đầu vì `exam_mode` cố ý không nằm trong danh sách cột được UPDATE.

### Đổi ngay lúc chạy — đọc trước

- **Bài đã nộp tính vào 2 lượt.** `start_exam_attempt` đếm mọi bài đã nộp của đề,
  kể cả bài làm lúc đề còn là ôn tập. Em đã nộp 2 bài một đề là hết lượt đề đó
  (`canh_bao_hoc_sinh_het_luot_ngay` của preflight). Cần thì tăng số lượt ở trang
  xuất bản của đề.
- **Bài ôn tập đang làm dở bị bỏ** (`canh_bao_bai_dang_lam_do_se_bo`). Em đó mở
  lại đề là bắt đầu lượt mới, có đồng hồ.
- Bài cũ vẫn xem lại được, từ nay hiện như bài thi thử.
- Đề mới vẫn mặc định Riêng. Muốn Công khai thì đề phải là đề thi thử.

### Thứ tự

Khi máy không vào được database (mạng không có IPv6), thầy dán từng file vào
Supabase → SQL Editor → New query → Run.

1. **Preflight** — [`../supabase/preflight/20261211_public_exams_simulation_only_preflight.sql`](../supabase/preflight/20261211_public_exams_simulation_only_preflight.sql).
   Một bảng. Mọi `chan_*` **= 0**; `xac_nhan_dang_co_de_on_tap_cong_khai` **= 1**;
   đọc hai dòng `canh_bao_*`.
   - `chan_de_khong_dung_trang_thai` hoặc `chan_tap_cong_khai_da_doi` khác 0: tập
     đề Công khai không còn đúng 30 đề trường (có ai đã đổi ở `/admin/exams`). Dừng
     và xem lại; đừng sửa file cho khớp.
   - `chan_co_cau_tu_luan`, `chan_diem_cau_khong_hop_le`, `chan_de_khong_co_cau`:
     hàm nộp bài thi thử khắt khe hơn hàm ôn tập (từ chối cả bài nếu một câu có
     điểm trống hoặc 0; tự luận phải chờ chấm). Sửa đề trước.
   - `chan_ket_qua_cu_se_bi_an`: có bài đã nộp chưa ở trạng thái chấm xong; đề thi
     thử chỉ hiện kết quả bài đã chấm xong.
2. **Migration** — chạy trọn [`../supabase/migrations/20261211_public_exams_simulation_only.sql`](../supabase/migrations/20261211_public_exams_simulation_only.sql).
   Tự dừng và không đổi gì nếu một điều kiện ở bước 1 sai, nếu danh sách id trong
   file bị sửa, hoặc nếu đã nạp rồi.
3. **Postflight** — [`../supabase/preflight/20261211_public_exams_simulation_only_postflight.sql`](../supabase/preflight/20261211_public_exams_simulation_only_postflight.sql).
   Mọi `chan_*` **= 0**.
4. **Phép thử bằng anon key** — câu lệnh ở mục 8unvicies bước 6. Câu 1 vẫn đúng 30
   đề trường, giờ `exam_mode` là `simulation`; ba câu chốt ngược giữ nguyên.
5. **Push code**: trang xuất bản khoá Công khai cho đề ôn tập, "Mở công khai" hàng
   loạt bỏ qua đề ôn tập. Code chạy đúng cả trước lẫn sau migration.
6. **`/admin/access`, gói Cơ bản:** bật Thi thử, tắt Ôn tập (không còn đề ôn tập
   nào các em làm được).
7. **Thử bằng tài khoản gói Cơ bản:** mở link một đề trường → trang chuẩn bị ghi 90
   phút, còn 2 lượt; làm, nộp, thấy điểm và đáp án.

Diễn tập trên PGlite (bảng dựng tay, không có RLS, không có hàm thật) ngày
2026-12-11: 50 phép đạt, gồm 10 trường hợp cố ý làm hỏng để chắc migration tự dừng
mà không đổi gì. Nó không thay được bước 4 và 7.

**Rollback:** [`../supabase/rollback/20261211_public_exams_simulation_only_rollback.sql`](../supabase/rollback/20261211_public_exams_simulation_only_rollback.sql).
Bỏ ràng buộc, đưa 30 đề về ôn tập (0 phút, không giới hạn lượt). Không khôi phục
bài đã bỏ và khung ngày cũ. 30 đề vẫn Công khai sau khi gỡ.

Sau khi nạp xong: sửa dòng trạng thái đầu mục này kèm ngày, và cập nhật dòng
`20261211` ở mục 0.

## 8trevicies. Nạp `20261213_guest_exam_links.sql` — link làm bài cho khách

**CHƯA NẠP.** Viết 2026-12-13 theo yêu cầu: học sinh mới làm bài kiểm tra đầu vào
không cần tài khoản.

- Giáo viên tạo link ở trang xuất bản đề (bảng "Link làm bài cho khách"), một link
  cho một học sinh, cho đề thi thử Công khai hoặc Riêng. Hạn nhận link mặc định 7
  ngày. Em mở link, nhập họ tên, làm bài; nộp xong link thành trang xem kết quả,
  ai có link cũng xem được. Bài giữ lâu dài.
- Khách tự vào đề Công khai: `/l/new?exam=<id>` (lối vào ở `/login` khi bấm một đề
  ở trang chủ). Theo giới hạn lượt của đề; kết quả xem được 3 ngày; ảnh dọn sau 3
  ngày.
- Link luôn là khách. Tài khoản đang đăng nhập được mời đăng xuất.

### Đổi ngay lúc chạy — đọc trước

- Thêm cột `profiles.is_guest` (mặc định false), hai bảng mới, 12 hàm mới.
- Định nghĩa lại bốn hàm (chép nguyên văn + chỗ có chú thích `20261213`):
  `protect_profile_security_fields`, `get_simulation_leaderboard`,
  `protect_student_exam_attempt_writes`, `get_exam_attempt_questions`. Với tài
  khoản thật, hành vi không đổi.
- **Code phải vào SAU migration.** Code mới lọc `is_guest` ở trang quản trị và ở
  lượt cron chấm tự luận; gộp code trước là các trang đó và cron lỗi.

### Thứ tự

1. **Bật Turnstile** cho Supabase Auth nếu chưa bật (mục 3bis). Bắt buộc trước bước
   2: không có CAPTCHA thì ai cũng tạo được khách hàng loạt.
2. **Bật Anonymous Sign-ins**: Supabase → Authentication → Sign In / Providers →
   Allow anonymous sign-ins.
3. **Preflight** — [`../supabase/preflight/20261213_guest_exam_links_preflight.sql`](../supabase/preflight/20261213_guest_exam_links_preflight.sql).
   Mọi `chan_*` **= 0**. Đọc ảnh chụp 2 (ràng buộc thật trên `profiles`,
   `exam_attempts`) và 3 (trigger thật, kể cả trên `auth.users`): ràng buộc hay
   trigger nào không có trong repo thì dừng và hỏi trước.
4. **Migration** — chạy trọn [`../supabase/migrations/20261213_guest_exam_links.sql`](../supabase/migrations/20261213_guest_exam_links.sql).
   Tự dừng không đổi gì nếu một hàm trên database khác bản repo, và tự kiểm quyền
   trước `COMMIT`.
5. **Postflight** — [`../supabase/preflight/20261213_guest_exam_links_postflight.sql`](../supabase/preflight/20261213_guest_exam_links_postflight.sql).
   Mọi `chan_*` **= 0**.
6. **Phép thử bằng anon key**:
   `node --env-file=.env scripts/guest-link-permission-check.mjs` — nhóm A và V
   không ghi gì.
7. **Gộp PR.** Trên site thật: tạo một link cho đề thử, mở ở cửa sổ ẩn danh, nhập
   tên, làm (có câu tự luận), nộp → thấy kết quả; mở link ở máy khác → cùng kết
   quả; trang kết quả của đề có nhãn "Khách".
8. **Phép thử bằng JWT** — chạy lại script với `--guest-token`, `--link`,
   `--student-token` (tài khoản thử), `--admin-token --exam-id` (cách lấy token ở
   đầu script). Nhóm admin tạo rồi thu hồi một link nhãn `kiem-thu-quyen`.

**Hạn mức AI của khách** (đếm theo bài làm; bài qua link giáo viên không tính):
2 bài mỗi khách, 5 bài mỗi IP mỗi 24 giờ, 100 bài mỗi 24 giờ cả site. Đổi bằng
biến môi trường ở mục 3. Hết lượt: ảnh vẫn lưu, tự luận chờ giáo viên chấm. Đếm
lượt đã dùng: `SELECT COUNT(*) FROM public.guest_ai_usage WHERE created_at > now() - interval '24 hours';`

**Rollback:** [`../supabase/rollback/20261213_guest_exam_links_rollback.sql`](../supabase/rollback/20261213_guest_exam_links_rollback.sql).
Revert PR **trước**, rồi chạy file: đưa bốn hàm về bản cũ, xoá hàm mới, giữ cột và
hai bảng (không mất dữ liệu). Tắt Anonymous Sign-ins.

**Còn mở:** chưa dọn user ẩn danh và bài của khách tự vào sau 3 ngày (chỉ dọn
ảnh, qua job dọn ảnh hiện có). Người xem bằng link không thấy ảnh bài làm.

Sau khi nạp xong: sửa dòng trạng thái đầu mục này kèm ngày, và dòng `20261213` ở
mục 0.

## 8quatervicies. Nạp `20261222_homework_essay.sql` — tự luận trong bài tập

**ĐÃ NẠP 2026-12-22** (qua công cụ migration của Supabase, có dòng
`20261222_homework_essay` trong `supabase_migrations.schema_migrations`). Preflight và
postflight mọi `chan_*` = 0; `thong_tin_diem_bai_cu_khac_cong_thuc` = 1 cả trước lẫn sau;
12 bài làm và 184 câu trả lời còn nguyên. **Còn lại: bước 4** (gộp code, thử trên site).

Học sinh nộp bài tự luận ngay trong Bài tập về nhà, giáo viên chấm tay. Mô tả tính năng ở
`ESSAY_GRADING.md`, mục cuối.

### Đổi ngay lúc chạy — đọc trước

- Thêm bốn cột vào `homework_answers`, bảng `homework_answer_uploads`, một policy đọc ảnh
  trên `storage.objects`, bảy hàm công khai và bốn hàm nội bộ.
- Định nghĩa lại `get_homework_attempt_questions`, `submit_homework_attempt`,
  `can_attach_question_to_homework`. Bài không có tự luận: cách chấm và điểm không đổi.
- Không sửa dòng dữ liệu nào. Code cũ chạy bình thường trên database mới.
- **Code nên vào SAU migration.** Code vào trước thì bài cũ vẫn làm được, nhưng thêm câu
  tự luận vào bài sẽ bị database từ chối và job dọn ảnh báo lỗi.

### Thứ tự

1. **Preflight** — [`../supabase/preflight/20261222_homework_essay_preflight.sql`](../supabase/preflight/20261222_homework_essay_preflight.sql).
   Mọi `chan_*` **= 0**. Ghi lại `thong_tin_diem_bai_cu_khac_cong_thuc`.
2. **Migration** — chạy trọn [`../supabase/migrations/20261222_homework_essay.sql`](../supabase/migrations/20261222_homework_essay.sql).
   Tự dừng không đổi gì nếu một trong ba hàm trên database khác bản repo.
3. **Postflight** — [`../supabase/preflight/20261222_homework_essay_postflight.sql`](../supabase/preflight/20261222_homework_essay_postflight.sql).
   Mọi `chan_*` **= 0**; dòng thông tin ở bước 1 không đổi.
4. **Gộp code**, rồi thử trên site thật bằng một tài khoản học sinh thử: giao một bài có
   câu tự luận, nộp một ảnh và một đoạn chữ, chấm, xem điểm. Tài khoản thử thứ hai không
   mở được `/homework/<attemptId>` của tài khoản thứ nhất.

**Rollback:** [`../supabase/rollback/20261222_homework_essay_rollback.sql`](../supabase/rollback/20261222_homework_essay_rollback.sql).
Revert code trước. File **từ chối chạy** khi đã có bài tự luận hoặc ảnh nộp, để không xoá
bài của học sinh.

**Đã kiểm ngày 2026-12-22** trên PostgreSQL 16 ở máy thử, với bản chép của các hàm trên
Primary: 76/76 phép thử quyền và chấm điểm, hoàn tác sạch, và trọn luồng tạo → giao →
nộp → chấm → xem điểm bằng trình duyệt qua PostgREST thật. **Chưa kiểm:** Storage và
JWT của Supabase thật (bước 4).

Xong bước 4: sửa dòng trạng thái đầu mục này kèm ngày, và dòng `20261222` ở mục 0.

## 8quinvicies. Nạp `20261223_admin_otp_lockdown.sql` — khoá bảng mã OTP của admin

**ĐÃ NẠP 2026-12-23**, sau khi code đã deploy (có dòng `20261223_admin_otp_lockdown`
trong `supabase_migrations.schema_migrations`). Hậu kiểm đạt, 43 dòng cũ còn nguyên.
**Còn lại:** gửi thử một mã thật khi bật OTP lần đầu.

Trước đó `admin_otp_codes` để RLS tắt và cho `anon` đọc, ghi, sửa, xoá. Migration bật
RLS và thu quyền, chỉ còn server chạm được. Không đổi cấu trúc, không xoá dòng nào.

### Thứ tự

1. **Deploy code trước.** Code cũ đọc bảng bằng phiên người dùng; áp migration sớm
   mà OTP đang bật là không admin nào nhận được mã.
2. Chạy `supabase/preflight/20261223_admin_otp_lockdown_preflight.sql`. Cần
   `service_role_du_quyen = true` và `policy_dang_co = 0`.
3. Áp `supabase/migrations/20261223_admin_otp_lockdown.sql`.
4. Chạy postflight, phải thấy `DAT`. Rồi gọi REST bằng anon key như ghi ở cuối file
   đó: phải ra 401.

Đã thử trên Postgres và PostgREST cục bộ ngày 2026-12-23: trước và sau migration,
luồng gửi và nhập mã chạy như nhau; `anon` bị từ chối 42501.

### Bật OTP lần đầu

Đặt `RESEND_API_KEY`, `EMAIL_FROM` rồi vào `/admin/settings` gạt công tắc. Trang gửi
thử một mã ngay và không cho bật nếu gửi hỏng. Thấy mã trong hộp thư rồi mới bấm Lưu.
Lỡ khoá cửa: sửa `site_settings`, dòng `admin.settings`, `requireAdminOTP` thành
`false` trong Supabase Studio.

Đổi `SUPABASE_SERVICE_KEY` làm mọi cookie bước hai hết hiệu lực: admin nhập mã lại
một lần, không cần làm gì thêm.

## 8sexvicies. Nạp `20261224_sgk_knowledge_tree.sql` — cây SGK gắn câu hỏi

**ĐÃ NẠP 2026-12-23** (`supabase_migrations` ghi `20261223081120`). Mô tả ở
[`SGK_TREE.md`](SGK_TREE.md). Preflight và postflight mọi `chan_*` = 0; 4991/4994 câu có
bài, 85 câu cần xem lại, 160 liên kết gắn tay còn nguyên. Khung bài, bản đồ, quy tắc và
từng dòng liên kết khớp md5 với bản đã thử ở máy thử. Log 5 phút sau đó không có lỗi.

Nạp qua connector Supabase: file dài 100 KB nên được chuyển từng phần vào schema tạm
`sgk_nap`, dựng lại, so md5 với file trong repo rồi chạy nguyên văn trong một giao dịch.
Vì vậy dòng trong `supabase_migrations` chỉ chứa lệnh gọi; nội dung thật là file trong repo.

Schema tạm đã xoá cùng ngày.

**Thử quyền trên Primary 2026-12-23** (đặt vai trò và JWT claims trong một khối tự huỷ):
anon và học sinh không sửa được bài giảng, liên kết, không gọi được "Gắn lại"; học sinh
thấy 111 mục, 29 bài đọc được, 0 dòng cây cũ; admin sửa được, gắn lại 500 câu mất 0,78 giây.

**Code lên site 2026-12-23** (commit `4d66506`), trang chủ và `/learn` trả 200.
**Còn lại:** thử màn hình bằng tài khoản thật ở bước 4.

### Đổi ngay lúc chạy — đọc trước

- Thêm chương, bài cho đủ sách Toán 10, 11, 12 và 82 khung bài chưa có bài giảng. Chuyển
  bài "Cực trị" về Bài 1 lớp 12, "Ôn tập đạo hàm" về Phụ lục, xoá một mục rỗng.
- Thêm khoảng 5000 dòng vào `question_knowledge_links`. 160 liên kết gắn tay giữ nguyên.
- Ba bảng có trigger mới: `questions`, `answers`, `question_taxonomy`. Repo
  `question-bank` ghi vào cùng các bảng đó; trigger hỏng chỉ sinh WARNING.
- Học sinh không còn đọc được cây cũ. Anon không còn sửa được bài giảng và liên kết.
- Không sửa câu hỏi, đề, bài làm hay điểm.
- **Migration TRƯỚC, code SAU.** `/learn` mới gọi `get_sgk_tree()`, thiếu hàm thì trang
  báo lỗi. Trong lúc chờ code mới, bộ lọc chương ở `/bookmarks` của học sinh chỉ còn
  chương SGK; các màn khác chạy như cũ.

### Thứ tự

1. **Preflight** — [`../supabase/preflight/20261224_sgk_knowledge_tree_preflight.sql`](../supabase/preflight/20261224_sgk_knowledge_tree_preflight.sql).
   Mọi `chan_*` **= 0**.
2. **Migration** — chạy trọn [`../supabase/migrations/20261224_sgk_knowledge_tree.sql`](../supabase/migrations/20261224_sgk_knowledge_tree.sql)
   lúc ít người dùng. Tự dừng và không đổi gì nếu hàm trên database khác bản repo, hoặc
   gắn được dưới 98% số câu.
3. **Postflight** — [`../supabase/preflight/20261224_sgk_knowledge_tree_postflight.sql`](../supabase/preflight/20261224_sgk_knowledge_tree_postflight.sql).
   Mọi `chan_*` **= 0**.
4. **Gộp code**, rồi thử trên site bằng một tài khoản học sinh thử (`/learn`, lịch sử,
   bookmark) và một tài khoản admin (`/admin/knowledge-links`, thêm một câu, sửa một bài
   giảng, chạy đồng bộ một câu từ `question-bank`).

**Rollback:** [`../supabase/rollback/20261224_sgk_knowledge_tree_rollback.sql`](../supabase/rollback/20261224_sgk_knowledge_tree_rollback.sql).
Revert code trước. File **từ chối chạy** khi đã có người soạn bài vào khung hoặc gắn tay
câu vào khung. Không trả lại quyền ghi cho anon.

**Đã kiểm ngày 2026-12-23** trên PostgreSQL 16 với bản chép ngân hàng và bản chép các hàm
trên Primary: nạp dưới 5 giây, hoàn tác về như cũ, quyền của anon/học sinh/admin, trigger,
và `/learn` cùng `/admin/knowledge-links` bằng trình duyệt qua PostgREST thật.
**Chưa kiểm:** đăng nhập thật trên site, đồng bộ từ `question-bank` (bước 4).

## 8septvicies. Nạp `20261225_attempt_mode.sql` — chọn Thi thử hay Ôn tập khi vào đề

**ĐÃ NẠP 2026-12-24** lúc 7 giờ sáng, không ai đang làm bài. Luật ở `AGENTS.md`, mục "Mode
đánh giá". Preflight và postflight mọi `chan_*` = 0; dấu vân tay 66 lượt cũ trùng trước và sau.

Nạp qua connector Supabase bằng một khối `DO`: gửi phần khác biệt, database ghép với thân
hàm đang có thành đúng file trong repo, so md5 rồi mới chạy. Vì vậy dòng trong
`supabase_migrations` chứa khối đó, không chứa nguyên văn file.

**Thử trên Primary 2026-12-24** (vai học sinh gói Cơ bản, khối tự huỷ): chọn được hai chế
độ; lời gọi một tham số của code cũ vẫn chạy; đang dở Ôn tập mà xin Thi thử thì nhận lại
lượt cũ; đáp án chỉ mở sau khi nộp; nộp sai chế độ, lượt thứ 3 và đề Riêng đều bị từ chối.
**Còn lại:** thử màn hình bằng tài khoản thật ở bước 4.

### Đổi ngay lúc chạy — đọc trước

- Thêm cột `exam_attempts.attempt_mode`, điền theo loại đề của từng lượt đã có. Không sửa
  điểm, trạng thái, câu trả lời, đề hay câu hỏi.
- Bảng xếp hạng đổi ngay: chỉ tính lượt Thi thử nộp đầu tiên của mỗi đề.
- **Migration TRƯỚC, code SAU.** Code cũ gọi `start_exam_attempt` một tham số vẫn chạy như
  cũ. Code mới đọc cột `attempt_mode`, thiếu cột là hỏng danh sách đề và trang làm bài.
- Nạp lúc không ai làm bài: file cần khoá bảng `exam_attempts` trong chốc lát, chờ quá 5
  giây thì tự dừng.

### Thứ tự

1. **Preflight** — [`../supabase/preflight/20261225_attempt_mode_preflight.sql`](../supabase/preflight/20261225_attempt_mode_preflight.sql).
   Mọi `chan_*` **= 0**; ghi lại các dòng `ghi_lai_*`.
2. **Migration** — chạy trọn [`../supabase/migrations/20261225_attempt_mode.sql`](../supabase/migrations/20261225_attempt_mode.sql).
   Tự dừng nếu một hàm trên database khác bản đã đọc.
3. **Postflight** — [`../supabase/preflight/20261225_attempt_mode_postflight.sql`](../supabase/preflight/20261225_attempt_mode_postflight.sql).
   Mọi `chan_*` **= 0**; các dòng `so_*` khớp preflight.
4. **Gộp code**, rồi thử trên site bằng một tài khoản gói Cơ bản: Ôn tập một đề có tự luận,
   nộp, xem lời giải; Thi thử đề đó, nộp; đề báo hết lượt.

**Rollback:** [`../supabase/rollback/20261225_attempt_mode_rollback.sql`](../supabase/rollback/20261225_attempt_mode_rollback.sql).
Đưa code cũ lên trước. File từ chối chạy khi còn lượt Ôn tập của đề thi đang làm dở; nếu đã
có lượt như thế nộp rồi thì giữ lại cột để còn dấu vết.

**Đã kiểm ngày 2026-12-23** trên PostgreSQL 16 với bản chép cấu trúc và hàm của Primary:
nạp, postflight, hoàn tác, nạp lại; 62 tình huống theo vai trò (chọn chế độ, lượt chung,
khách, tự luận, nộp hai lần, xếp hạng). Giao diện chạy bằng trình duyệt trên bản dựng
production, gọi các RPC thật qua một cầu nối PostgREST tự viết.
**Chưa kiểm:** PostgREST và đăng nhập thật của Supabase (bước 4).

## 8octovicies. Nạp `20261226_lock_archive_tables.sql` — khoá 5 bảng lưu trữ cũ

**ĐÃ NẠP 2026-12-24**, postflight mọi `chan_*` = 0. Bật RLS, thu quyền của `anon` và `authenticated`; không xoá
bảng hay dòng nào, `service_role` giữ nguyên quyền. Độc lập với `20261225` và với code.

1. **Preflight** — [`../supabase/preflight/20261226_lock_archive_tables_preflight.sql`](../supabase/preflight/20261226_lock_archive_tables_preflight.sql).
2. **Migration** — [`../supabase/migrations/20261226_lock_archive_tables.sql`](../supabase/migrations/20261226_lock_archive_tables.sql).
3. **Postflight** — [`../supabase/preflight/20261226_lock_archive_tables_postflight.sql`](../supabase/preflight/20261226_lock_archive_tables_postflight.sql). Mọi `chan_*` **= 0**.

**Rollback:** [`../supabase/rollback/20261226_lock_archive_tables_rollback.sql`](../supabase/rollback/20261226_lock_archive_tables_rollback.sql) (mở lại quyền cho mọi người, chỉ dùng khi có thứ thật sự cần).

## 8novovicies. Nạp `20261227` và `20261228` — bốn nhóm quyền, tự luyện theo bài

**ĐÃ NẠP 2026-12-24**, sau một lần diễn tập trọn chuỗi trong giao dịch ROLLBACK trên Primary.
Bảng bốn nhóm ở `FEATURES.md`, mục Học sinh. Nạp thẳng hai file trong repo qua `DATABASE_URL`
(driver `pg`), nên `supabase_migrations` **không có dòng** cho hai migration này.

**Thử trên Primary 2026-12-24:** anon key qua PostgREST bị từ chối 42501 ở cả 10 hàm và bảng
`lesson_practice_results`; tài khoản thường, Đầy đủ, trong lớp, khách đúng quyền và bốc đúng kho
câu; một bài thật của khách (giao dịch tự huỷ): khách thấy điểm, không thấy đáp án, tài khoản
thường thấy đủ, nhận bài bằng mã được, sai mã bị chặn.
**Còn lại:** đăng ký thật từ trang kết quả bằng email và Google (bước 5).

### Đổi ngay lúc chạy — đọc trước

- `20261227`: khách tự vào đề Công khai không còn xem được đáp án và lời giải, kể cả bài đã
  nộp trước đó. Học sinh đang thuộc lớp mà gói thường mở được đề Riêng và Phân tích.
- `20261228`: chỉ thêm một bảng và bốn hàm, chưa ai gọi tới khi code lên.
- Không sửa điểm, lượt làm, câu hỏi, đề hay gói tài khoản.
- **Migration TRƯỚC, code SAU.** Code cũ chạy được với migration mới. Code mới chạy được khi
  chưa nạp: không hiện khối đăng ký, không hiện thẻ tự luyện, quyền lùi về gói trong hồ sơ.

### Thứ tự

1. [`20261227 preflight`](../supabase/preflight/20261227_account_gate_and_class_access_preflight.sql): mọi `chan_*` **= 0**, ghi lại `ghi_lai_*`.
2. [`20261227 migration`](../supabase/migrations/20261227_account_gate_and_class_access.sql), rồi [`postflight`](../supabase/preflight/20261227_account_gate_and_class_access_postflight.sql): mọi `chan_*` **= 0**.
3. [`20261228 preflight`](../supabase/preflight/20261228_lesson_practice_preflight.sql) → [`migration`](../supabase/migrations/20261228_lesson_practice.sql) → [`postflight`](../supabase/preflight/20261228_lesson_practice_postflight.sql).
4. Thử bằng anon key thật qua PostgREST như ghi ở đầu postflight `20261227`.
5. Đưa code lên, rồi thử trên site: làm một đề Công khai không đăng nhập, đăng ký từ trang kết quả, xem bài trong lịch sử; tự luyện một bài; mở Cây tri thức trong một bài tập.

**Rollback:** revert code, chạy rollback `20261228` rồi mới tới `20261227`. Rollback `20261228`
xoá kết quả tự luyện; rollback `20261227` giữ các bài đã chuyển sang tài khoản.

**Đã kiểm 2026-12-24** trên Postgres trong bộ nhớ (PGlite) với hàm lấy từ repo và vai trò
anon/authenticated: 62/62, gồm nạp, hoàn tác, nạp lại và bốn file kiểm.

### Đo khách thành tài khoản

```sql
SELECT count(*) FILTER (WHERE attempt_id IS NOT NULL) AS khach_lam_bai,
       count(claim_requested_at) AS bam_dang_ky,
       count(account_claimed_at) AS thanh_tai_khoan
FROM guest_exam_links WHERE kind = 'self';
```

## 8tricies. Nạp `20261229_student_account_deletion.sql` — học sinh tự xoá tài khoản

Google Play và App Store bắt buộc app có tạo tài khoản phải cho người dùng tự xoá.
Chưa nạp file này thì `/xoa-tai-khoan` và nút xoá trong app báo "chưa sẵn sàng", không
xoá gì. Nạp trước hay sau khi đẩy code đều được.

1. **Preflight** — [`20261229_student_account_deletion_preflight.sql`](../supabase/preflight/20261229_student_account_deletion_preflight.sql).
   Mọi dòng `chan_*` phải = 0. Đọc ảnh chụp 1: dòng `hanh_vi` = `a`/`r` mà `ham_da_xu_ly` = false
   phải là cột chỉ giáo viên/admin mới có (máy thử có 6: `admin_otp_codes`, `announcements`,
   `classes`, `essay_grading_reviews`, `exams`, `posts`). Có bảng khác chứa id học sinh thì
   thêm vào danh sách trong migration trước khi nạp.
2. **Migration** — [`20261229_student_account_deletion.sql`](../supabase/migrations/20261229_student_account_deletion.sql). Chỉ tạo một hàm, không đổi dữ liệu.
3. **Postflight** — [`20261229_student_account_deletion_postflight.sql`](../supabase/preflight/20261229_student_account_deletion_postflight.sql). Mọi dòng = 0.
4. **Thử thật** — tạo rồi xoá tài khoản thử do chính script dựng lên, không đụng tài khoản thật:

   ```bash
   node --env-file=.env scripts/account-deletion-check.mjs --base-url <url-web> --write
   ```

**Thêm bảng mới có cột id học sinh thì phải thêm vào danh sách trong hàm** (migration mới,
`CREATE OR REPLACE`), kể cả khi khoá ngoại là `SET NULL`: `SET NULL` để lại họ tên hay nội
dung của người đã xoá tài khoản. Sửa kèm trang `/chinh-sach-bao-mat`.

**Đã kiểm 2026-12-24**: hàm trên PostgreSQL 16 trong máy với schema và trigger lấy từ repo
(25 bảng có dấu vết về 0, học sinh khác còn nguyên, bốn ca phải chặn đều chặn); route với
Supabase giả, 11/11 ca, gồm thứ tự xoá ảnh → dữ liệu → `auth.users`. **Chưa** chạy trên
database thật.

Rollback: [`20261229_student_account_deletion_rollback.sql`](../supabase/rollback/20261229_student_account_deletion_rollback.sql).
Gỡ hàm thì không ai xoá được tài khoản; tài khoản đã xoá không khôi phục được.

## 8untricies. Nạp `20261230_question_duplicates.sql` — duyệt câu trùng

**ĐÃ NẠP 2026-12-27** lúc 14 giờ 25 (`supabase_migrations` ghi `20261227072511`), không ai đang
làm bài. Preflight và postflight mọi `chan_*` = 0, đủ 6.812 câu. Thiết kế và số đo ở
[`DUPLICATE_SCAN_PLAN.md`](DUPLICATE_SCAN_PLAN.md) mục 5.

Nạp qua connector Supabase vì mạng không có IPv6: file được chuyển từng phần vào schema tạm
`nap_20261230`, so md5 với file trong repo rồi chạy nguyên văn trong một giao dịch. Vì vậy dòng
trong `supabase_migrations` chỉ chứa lệnh gọi; nội dung thật là file trong repo. Schema tạm **còn
trên Primary** vì lệnh xoá phải có thầy bấm xác nhận; nó chỉ chứa chữ của các file SQL này, khách
và học sinh không đọc được. Xoá bằng `DROP TABLE nap_20261230.tep; DROP SCHEMA nap_20261230;`.

**Diễn tập trên Primary** cùng ngày, trong một khối tự huỷ: nạp mất 0,3 giây; quét, gộp, hoàn tác
và "Không phải trùng" chạy đúng bằng vai `service_role`; file rollback đưa ba hàm và view về đúng
bản cũ. Sau khi nạp, đo thêm ở cỡ thật, cũng tự huỷ: ghi 851 cặp mất 0,5 giây, đọc hàng chờ 1,1
giây (2,7 MB), gộp 425 câu 0,3 giây. Mỗi lệnh gọi qua PostgREST có hạn 8 giây.

**Trigger có trên Primary mà repo không có:** `update_questions_updated_at` đổi
`questions.updated_at` ở mọi lần ghi, nên gộp và hoàn tác cũng đổi giờ này. Đã đọc mã hai app:
web chỉ hiện nó, `question-bank` (`smart-sync.ts`, `supabase-pull.ts`) không so nó khi đẩy hay kéo.

### Đổi ngay lúc chạy — đọc trước

- Thêm hai cột vào `questions` và hai bảng mới, tất cả đều trống. Không sửa câu hỏi, đề hay điểm nào.
- Thay ba hàm và một view để chúng bỏ qua câu đã gộp. Chưa gộp câu nào thì số đếm không đổi.
- Tự luyện không còn đưa ra bản trùng của câu nằm trong đề Riêng hay bài tập. Phần này dựa
  vào kết quả quét nên **chỉ có tác dụng sau lượt quét đầu tiên**.
- **Migration TRƯỚC, code SAU.** Code cũ chạy bình thường trên database mới. Code mới trên
  database cũ thì hỏng mọi trang chọn câu, vì chúng lọc theo cột chưa có.

### Thứ tự

1. [`Preflight`](../supabase/preflight/20261230_question_duplicates_preflight.sql): mọi `chan_*` **= 0**, ghi lại `ghi_lai_so_cau`.
2. [`Migration`](../supabase/migrations/20261230_question_duplicates.sql). Báo `TIEN_KIEM` là hàm trên database không phải bản repo: dừng, không sửa số trong file cho qua.
3. [`Postflight`](../supabase/preflight/20261230_question_duplicates_postflight.sql): mọi `chan_*` **= 0**, `ghi_lai_so_cau` bằng bước 1. Chạy **trước khi gộp câu nào**, vì nó kiểm là chưa có câu đã gộp.
4. Đưa code lên, mở `/admin/questions/duplicates`, bấm "Quét ngay". Thời gian quét nằm ở cột
   `duration_ms` của `question_duplicate_runs`; route có tối đa 300 giây.
5. Thử trên site: gộp một cặp, mở thẻ "Đã xử lý", bấm "Hoàn tác".

**Rollback:** revert code trước, rồi chạy [`rollback`](../supabase/rollback/20261230_question_duplicates_rollback.sql).
Mọi câu đã gộp hiện lại như cũ và mất các quyết định "không phải trùng". Không câu hỏi hay
bài làm nào bị xoá.

**Đã kiểm trong máy 2026-12-27:** migration trên PGlite 59/59; trang và route chạy với Supabase
giả nạp bản sao kho 5.321 câu: quét 4–5 giây, gộp loạt 178 câu rồi hoàn tác, sửa câu, "Không phải
trùng", 21/21 ca qua HTTP. **Trên PostgREST thật** mới kiểm bằng khoá công khai: hai khoá ngoại mà
thẻ "Đã xử lý" dùng để nối câu đều nhận đúng tên.

## 8duotricies. Nạp `20261231_taxonomy_missing_chapters.sql` — các chương còn thiếu của cây cũ

**ĐÃ NẠP 2026-12-30** lúc 0 giờ 39 (`supabase_migrations` ghi `20261229173917`), không ai đang làm
bài. Cây cũ từ 24 chương, 74 bài, 116 dạng lên 28, 85, 128; `sgk_taxonomy_map` từ 130 lên 147
dòng. App question-bank ở máy thầy có đúng các mục đó: so md5 cả cây, trùng id, tên và thứ tự.

Nạp qua connector Supabase: phần giữa `BEGIN` và `COMMIT` chạy nguyên văn trong một khối `DO`, so
md5 với file trong repo trước khi chạy. **Diễn tập trên Primary** ngay trước đó, trong khối tự huỷ:
nạp mất 0,12 giây, chạy hai lần không sinh trùng, 400 câu đối chứng không câu nào đổi bài SGK, 22
câu mẫu (mỗi mục mới một câu) được trigger gắn đúng bài.

### Đổi ngay lúc chạy — đọc trước

- Chỉ thêm mục và dòng nối, không đụng `question_taxonomy`: chưa xếp câu nào vào thì `/learn` không đổi.
- Có chương "Giới hạn" thì luật gợi ý cùng tên bắt đầu chạy, và nó đang viết quá rộng
  ([`VIEC_DANG_MO.md`](VIEC_DANG_MO.md) mục A3).

### Thứ tự

1. [`Migration`](../supabase/migrations/20261231_taxonomy_missing_chapters.sql). Báo `TIEN_KIEM` là
   database thiếu chủ đề, chương hoặc bài SGK mà file trỏ tới: dừng, không bỏ dòng đó cho qua.
2. Thêm đúng các id đó vào app question-bank, **rồi mới** xếp câu. Mục chưa có trên web thì câu
   không lên được: app báo và giữ câu ở hàng chờ (trước 2026-12-30 thì mất phân loại trong im lặng).
3. App phải từ bản `ea9b9e2` trở đi. Ở bản cũ hơn, hai nút "📚 Sync Taxonomy (4 bảng)" và "🔥 Force
   Sync" đẩy luôn cây `sgk-*` bản cũ ở máy, đè tên chương, bài học sinh thấy ở `/learn`.

**Rollback:** [`rollback`](../supabase/rollback/20261231_taxonomy_missing_chapters_rollback.sql). File
từ chối chạy khi còn câu nằm trong các mục này; phải xếp các câu đó sang chỗ khác trước.

## 9. Database troubleshooting

Không chạy các setup guide cũ. Trước khi debug UI, xác nhận:

- Bảng/cột thực tế tồn tại.
- Migration đã áp đúng thứ tự.
- RLS policy khớp role/owner.
- Query dùng `student_id` hay `user_id`, `duration` hay `time_limit`, status `submitted` hay `completed`.

Tìm call-site legacy:

```powershell
rg -n "status.*completed|\.eq\('user_id'|time_limit|classes.*description" src
rg -n "theory_mastery|knowledge_block_mastery|process_mastery" src
```

### "permission denied for table exams" khi tạo đề

Thông báo này nói dối về phạm vi: nó KHÔNG có nghĩa là mất quyền trên cả bảng.
`20260722` cấp `INSERT` trên `exams` theo **danh sách cột đóng** — thêm một cột
vào câu INSERT mà cột đó không có trong danh sách thì **cả câu lệnh** bị từ chối,
và Postgres không cho biết cột nào có lỗi.

Danh sách cột được phép INSERT (`20260722:3342`, cộng `scoring_profile` từ
`20260806`):

```
id, title, subject, duration, total_score, passing_score, is_published,
source_exam, grade, exam_mode, session_size, created_by, class_id,
scoring_profile
```

`max_attempts`, `description`, `start_time`, `end_time`,
`show_results_immediately`, `allow_review` **chỉ có quyền UPDATE**, không có
INSERT. Muốn đặt chúng lúc tạo đề thì hoặc UPDATE ngay sau INSERT, hoặc viết
migration `GRANT INSERT (<cột>) ON TABLE public.exams TO authenticated;` như
`20260806` đã làm.

Danh sách cột được phép UPDATE (`20260722:3346`, cộng `grade` từ `20260909` và
`is_public` từ `20261210`):

```
title, description, duration, start_time, end_time, max_attempts,
show_results_immediately, allow_review, is_published, grade, is_public
```

Đã sập một lần ngày 2026-09-03 vì thêm `max_attempts` vào INSERT. Kiểm nhanh khi
gặp lại: bỏ từng cột mới thêm ra khỏi câu INSERT cho tới khi hết lỗi.

Nếu `tsc` báo lỗi trong `.next/dev/types/**`, dừng dev server, xóa đúng thư mục `.next` rồi chạy lại trước khi kết luận source hỏng.

## 10. MCP Supabase

`mcp.json` là công cụ đặc quyền và có thể chạy package qua `npx -y`. Trước khi dùng:

1. Xác minh package chính chủ và pin version.
2. Dùng database role chỉ đọc khi audit.
3. Không truyền service role/database password qua chat/log.
4. Không cho AI tự chạy migration/destructive SQL.
5. Tắt/revoke credential sau phiên nếu là credential tạm.

## 11. Deploy checklist

- `npm ci`, typecheck, lint policy được chấp nhận, build pass.
- Env production đủ; service key không nằm trong bundle/client.
- Supabase redirect URL và `NEXT_PUBLIC_SITE_URL` đúng domain.
- Resend sender/domain đã xác minh nếu OTP bật.
- RLS negative tests pass.
- Migration có backup, preflight, verify và rollback.
- Không deploy pilot essay/hardening trước khi preflight, RLS/trigger/RPC negative tests và teacher-review smoke pass. `20260722` đã live nên practice và homework chấm ở RPC server; JWT negative test vẫn còn thiếu.
- Nếu commit có chạm đường tính điểm: `20260806` đã áp chưa, postflight `must_be_zero=0` chưa, và phép thử 3/4 ý một câu Đúng/Sai ra 0,5 chưa. Xem [`SCORING.md`](SCORING.md).
- Không deploy `.env`, `.ai-cache`, `.next`, tool index hoặc dữ liệu học sinh.
- **Có** deploy `public/tikz/` (529 SVG, 11 MB). Thiếu là mọi hình lý thuyết rơi xuống khung dự phòng.
- Smoke landing, login, một route student, một route admin và các API bảo mật sau deploy.

## 11bis. Vùng chạy hàm: Sydney (`syd1`)

Từ ngày 2026-12-27, `vercel.json` khai `"regions": ["syd1"]`, nên trang dựng ở máy
chủ và mọi route `/api/*` chạy ở Sydney, cùng nơi với Supabase (`ap-southeast-2`).
Trước đó chúng chạy ở `iad1` (Washington) và mỗi lệnh gọi Supabase mất 0,5–0,7 giây.

Thời gian tới byte đầu, đo bằng curl từ Việt Nam ngày 2026-12-27, mỗi trang
10 lần. Số chính là trung vị, trong ngoặc là lần nhanh nhất và chậm nhất:

| Trang | `iad1` | `syd1` |
|---|---|---|
| `/` | 2,73 giây (1,93–5,32) | 0,69 giây (0,51–1,36) |
| `/de-thi` | 1,55 giây (1,01–2,66) | 0,54 giây (0,45–1,05) |
| `/login` | 0,46 giây (0,42–0,61) | 0,38 giây (0,32–1,00) |

- `regions` trong `vercel.json` thắng cài đặt Function Region ở trang Vercel. Muốn
  đổi vùng thì sửa file này.
- Gói Hobby chỉ được một vùng. Khai hai vùng là bản deploy hỏng ngay trước khi build.
- Thêm lịch chạy hay cấu hình khác thì thêm khoá vào file, đừng thay cả file: mất
  `regions` là hàm về lại `iad1` mà không có cảnh báo nào.
- `src/middleware.ts` không theo `regions`. Nó chạy ở vùng gần người truy cập (từ
  Việt Nam thường là `sin1`, Singapore, có lúc là `hkg1`, Hồng Kông).
- Dịch vụ ngoài, rà cùng ngày: Gemini và OpenAI có Úc trong danh sách nước được dùng;
  phần tài liệu đã đọc của DeepSeek, Resend và Turnstile không nêu giới hạn theo
  nơi đặt máy chủ.
  Chưa chạy thử một lượt chấm AI thật từ Sydney.

Xem hàm đang chạy ở đâu và byte đầu mất bao lâu:

```powershell
curl.exe -s -o NUL -D - -w "ttfb=%{time_starttransfer}" https://www.minhmath.id.vn/ | Select-String "x-vercel-id|ttfb"
```

`x-vercel-id` có dạng `sin1::syd1::…`; phần giữa là vùng chạy hàm.

Quay lại vùng cũ: đổi `syd1` thành `iad1` trong `vercel.json` rồi đẩy `main`.

## 12. Hình TikZ của bài lý thuyết

### Dựng SVG

```powershell
npm.cmd run tikz:svg -- --chapters "D:/ToanTHPT/LATEX/HethongtrithucToanTHPT"
```

Cần `pdflatex`, `dvisvgm` **và `pdftocairo`** trong PATH (MiKTeX có sẵn cả ba).
Script đọc `preamble.tex` + `tri-thuc.sty` để lấy màu, `\usetikzlibrary` và khối
`\tikzset`, biên dịch từng `tikzpicture` rồi ghi ra `public/tikz/<khoá>.svg`.

- Chạy lại nhiều lần thoải mái: hình đã có SVG thì bỏ qua. `--force` để làm lại tất cả.
- Muốn dựng lại **vài hình** thì đừng dùng `--force` (nó làm lại cả trăm hình): xoá
  đúng những file `.svg` đó rồi chạy lại, script chỉ dựng cái thiếu.
- **Sửa hình trong `.tex` thì phải chạy lại**, nếu không web vẫn hiện hình cũ.
- Xem lại toàn bộ hình đã dựng: mở `/tikz/_preview.html`.
- Trạng thái 2026-12-24: **510/510 hình trong LaTeX có SVG**, 0 hình trắng. Thư mục có
  529 file: 19 file dôi ra là hình của bản đang chạy trên web, **đừng xoá** cho tới khi
  nhập lại bài lý thuyết. (Đã nhập lại cùng ngày: 19 file này dọn được, chưa dọn.)

### Vật thật cho bài toán thực tế

`preamble.tex` của kho LaTeX có bộ vật mẫu vẽ bằng `.. controls ..`: `tau bien`, `nguoi`,
`cay`, `hai dang`, `may bay`, `khinh khi cau`… Gọi bằng `\pic[scale=0.6] at (3,2) {cay};`.

- `scale` của `tikzpicture` **không** nhân vào vật: `scale` của `\pic` là cỡ thật (cm).
- Khoá hình chỉ băm mã của `tikzpicture`. **Sửa vật mẫu trong `preamble.tex` thì khoá
  không đổi**, script sẽ bỏ qua: phải xoá SVG của các hình có `\pic` rồi dựng lại.

### Đường đi của một hình

```
file .tex  →  latexToMarkdown() bọc thành ```tikz
           →  MathContent: react-markdown gọi component `code`
           →  <TikzRenderer code={...}>
           →  tikzFigureKey(code)  →  <img src="/tikz/<khoá>.svg">
           →  onError  →  TikZJax  →  khung xổ mã
```

Khoá băm từ chính mã nguồn hình (`src/lib/theories/tikz-figure-key.ts`, FNV-1a
hai vòng). Script và component dùng chung hàm đó nên không cần biết nhau: sửa hình
trong `.tex` là ra khoá mới, chạy lại script là có SVG mới, web tự nhặt.

### Năm cái bẫy đã tốn thời gian

Trừ cái thứ tư, tất cả đều hỏng IM LẶNG.

**1. `loading="lazy"` làm hình kẹt ở "Đang tải hình…" (đã sửa 2026-09-04).**
`TikzRenderer` ẩn `<img>` cho tới khi `onLoad` bắn, mà trình duyệt được phép hoãn
vô hạn việc tải một ảnh `lazy` đang bị ẩn — nên **không** `onLoad` mà cũng **không**
`onError`, vòng xoay quay mãi. Nghi can lúc đầu là lệch khoá; bác bỏ được bằng thí
nghiệm trong trình duyệt: `eager` + `display:none` thì `onLoad` vẫn bắn.

**2. dvisvgm 3.6 dịch `opacity=` của TikZ thành 0 (đã sửa 2026-09-07).**
TikZ hiện `opacity=0.7` bằng ExtGState trong PDF. Bản dvisvgm này đọc không ra và
ghi `opacity='0'` — không chỉ cho nét mờ mà cho **mọi nét vẽ sau đó**. Kết quả là
SVG hợp lệ, đúng kích thước, đủ path, đủ màu, và **trắng tinh** khi mở ra.

Tái hiện bằng bốn dòng LaTeX:

```latex
\fill[SoftAccent,opacity=0.7] (0,0) rectangle (3,2);
\draw[thick,Primary] (0,0)--(3,2);
```

→ dvisvgm cho `fill-opacity='0'` **và** `stroke-opacity='0'`; `pdftocairo -svg` trên
đúng file PDF đó cho `fill-opacity="0.7"` và `stroke-opacity="1"`.

Script nay tự xử lý: SVG nào chứa `opacity='0'` thì dựng lại bằng `pdftocairo`, và
nếu **mọi** nét đều trong suốt thì **không ghi file**, báo lỗi. Vẫn để dvisvgm làm
chính vì `--exact-bbox` cắt sát hơn.

**3. `varwidth` trần cắt mép phải hình rộng (đã sửa 2026-12-24).**
`standalone` với `varwidth` không tham số giới hạn bề rộng ở 345pt; hình rộng hơn bị cắt
đúng phần dôi, SVG vẫn hợp lệ. Dấu hiệu: nhiều file cùng `width` 349,6–349,8. Script nay
dùng `varwidth=60cm`; 38 hình đã dựng lại.

**4. dvisvgm treo vô hạn khi chạy song song (đã chặn 2026-12-24).**
Một tiến trình đứng yên 12 phút, CPU 0, cả lô chờ theo. Script nay tắt sau 60 giây và thử
lại một lần.

**5. Hình mất hết chữ, chỉ còn nét vẽ (đã sửa 2026-12-27).**
Các bản dvisvgm chạy song song dùng chung một thư mục tạm và xoá mất font của nhau. Đo dvisvgm
3.2.1: 7/160 lần hỏng, 2 lần ra hình rỗng; cho mỗi hình một `--tmpdir` riêng thì 0/160. Soát 664 SVG
đã đăng: chỉ một hình không có chữ, và mã của nó vốn không ghi chữ.

### Cách kiểm hình trắng

Không có phép kiểm tĩnh nào bắt được lớp lỗi này. Kiểm file thấy đủ path đủ màu;
kiểm HTTP thấy 200 đúng số byte. **Phải vẽ ra rồi đếm điểm ảnh.**

Cách làm khi truy ngày 2026-09-07: nạp cả 111 SVG vào một trang cùng origin, vẽ
từng hình lên canvas 120×120 nền trắng, đếm điểm không trắng.

```js
const cv = document.createElement('canvas'); cv.width = cv.height = 120
const ctx = cv.getContext('2d')
ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 120, 120)
ctx.drawImage(img, 0, 0, 120, 120)
const d = ctx.getImageData(0, 0, 120, 120).data
let ink = 0
for (let i = 0; i < d.length; i += 4) if (d[i] < 245 || d[i+1] < 245 || d[i+2] < 245) ink++
// hình bình thường: 2,19% trở lên. Hình hỏng: đúng 0.
```

Ranh giới rất rõ, không có vùng mờ: bảy hình hỏng cho đúng 0, hình thấp nhất
trong số còn lại là 2,19%.

**Còn nợ:** gói phép kiểm này thành script chạy được ngoài trình duyệt. Chặn cuối
trong `render-tikz-svg.mjs` chỉ bắt được trường hợp **toàn bộ** trong suốt — hình
mất một nửa nét thì vẫn lọt.

Bối cảnh đầy đủ và lý do không dùng TikZJax: [`LATEX_PARSER_DEBUG.md`](LATEX_PARSER_DEBUG.md).

## 13. Bài lý thuyết: nhập từ LaTeX rồi xuất bản

### Nhập

```powershell
npm.cmd run theories:import -- --chapters "D:/ToanTHPT/LATEX/HethongtrithucToanTHPT"
```

**Đưa SVG lên web trước, ghi database sau.** Ghi trước thì bài trỏ tới hình chưa có.

Tên bài trong LaTeX lệch tên trong sách thì khai ở bảng `FRAME_TITLE` của script (4 bài),
đừng để nó tạo bài thứ hai cạnh khung trống. Chạy thử 2026-12-24: 92 bài, **15 tạo mới, 77
cập nhật**; 15 bài mới là phụ lục và bài tự luận ngoài khung SGK.

Bài giống hệt bản trên web (tên, nội dung, từng khối) thì script báo **GIỮ NGUYÊN** và không
ghi. Bài cũ mà hiện "CẬP NHẬT" nghĩa là file `.tex` hoặc bộ chuyển đã đổi, hoặc có người sửa
trên web; xem lại trước khi `--ghi`, vì bản trên web sẽ bị thay. Đợt 2026-12-25: 119 bài,
**0 tạo mới, 27 cập nhật, 92 giữ nguyên**.

Bộ chuyển LaTeX bỏ qua lệnh nó không biết và để nguyên chữ lệnh trong bài. Ngày 2026-12-24
quét 92 bài thấy 1553 dòng như vậy (chú thích `%`, `\newline`, `\mbox`, `\phim`, bảng xếp ý
a) b) c)…), nay còn 0. Dùng lệnh LaTeX mới trong bài thì soát lại nội dung trước khi `--ghi`.

`--ghi` thay toàn bộ khối tri thức của từng bài. Script tự dừng nếu có câu hỏi hoặc mục tiêu
bài tập gắn tới tận khối, vì khoá ngoại sẽ xoá chúng theo.

Mặc định chạy thử, thêm `--ghi` mới ghi. Bài mới vào ở **dạng nháp**
(`is_published = false`) — xuất bản là quyết định của giáo viên. Bài đã có thì chỉ
cập nhật nội dung, **không** đụng `is_published`.

Khoá đối chiếu là **(chương, tiêu đề bài lý thuyết)**, không phải tên section. Lần
chạy đầu khớp nhầm theo tên section và báo "28 tạo mới, 1 cập nhật" — đúng ra là
25/4; nếu ghi thật thì đã tạo 3 bản trùng và để nguyên 3 bản hỏng đang cho học
sinh đọc. Con số lệch trong bản chạy thử là dấu hiệu đáng dừng lại.

### Kiểm công thức

```powershell
npm.cmd run theories:check-math
```

Chạy **chính MathJax của trình duyệt** (`mathjax-full` có sẵn trong
`node_modules`) trên `theories.content_md` đọc từ database — tức đúng thứ học sinh
nhận, không phải file `.tex`, cũng không phải kết quả parser chạy lại. Nếu parser
và dữ liệu đã nạp lệch nhau thì đây là chỗ duy nhất nhìn thấy được.

Quét bằng regex **không** thay thế được: đã thử tìm môi trường lạ, lệnh ngoài danh
sách, `$$` lẻ cặp — sạch trơn, trong khi `/learn` vẫn hiện chữ đỏ. Lỗi MathJax phần
lớn là lỗi **ngữ pháp** (thiếu `}`, `&` sai số cột, `\left` không có `\right`).

Trạng thái 2026-12-25: 27195 công thức trong 119 bài có nội dung, **0 lỗi**.

Phép kiểm này không thấy lệnh lạ nằm trong `\text{...}`: MathJax không báo lỗi mà in nguyên
chữ lệnh. Đã gặp với `\phim` trong bảng công thức của hai bài giới hạn.

Nó cũng không chạy qua `MathContent.tsx`, nên lỗi ở bước chuẩn hoá trước khi hiển thị thì lọt: ngày
2026-12-25 có 20 hình bị bảng công thức thế chỗ mà phép kiểm vẫn báo 0 lỗi. Đổi bộ chuyển hoặc
`latex-normalize.ts` thì mở thử một bài có cả hình lẫn bảng công thức.

### Xuất bản

```powershell
npm.cmd run theories:publish            # chạy thử
npm.cmd run theories:publish -- --ghi   # ghi thật
```

Xuất bản mọi bài còn nháp, kèm chấm sao độ khó theo bảng trong script. Chạy **ba
phép kiểm chặn trước khi ghi**, và không ghi gì nếu có bài hỏng:

| Kiểm | Vì sao |
|---|---|
| đủ chuỗi `section → category → topic` | `/learn` join bằng PostgREST; thiếu mắt xích thì bài rơi khỏi cây, xuất bản rồi mà không ai thấy |
| mọi hình TikZ đã có SVG dựng sẵn | thiếu thì rơi xuống TikZJax, mà TikZJax không có `tkz-tab` và không biết màu riêng của bộ bài → ra khung mã nguồn |
| công thức sạch | chạy riêng bằng `theories:check-math` |

**Độ khó (`theories.difficulty_level`, 1..5)** chỉ hiện thành sao ở
`/admin/theories`. Không khoá bài, không lọc bài, không đụng tới điểm. Trình nhập
đặt cứng `3` cho mọi bài tạo mới, nên số 3 của một bài mới nhập **không phải một
đánh giá**. Script chỉ chấm bài còn nháp — bài đã xuất bản là bài giáo viên đã
duyệt.

Hoàn tác: `.theories-published-<dấu thời gian>.json` (đã gitignore) giữ trạng thái
cũ của đúng những bài bị đổi; PATCH ngược lại là về nguyên trạng.

### Hai cây taxonomy chạy song song

Ngân hàng câu hỏi phân loại theo **cây cũ** (`topics`/`categories` không có tiền
tố), còn lý thuyết và `/learn` dùng cây **`sgk-*`**. Câu nối sang bài SGK qua
`question_knowledge_links` (`20261224`, xem `SGK_TREE.md`), không qua
`question_taxonomy`. Khi viết script đụng taxonomy, **lọc bỏ `sgk-*`** nếu đang làm
việc với câu hỏi.

## 14. Đặt lại mật khẩu học sinh

Từ 2026-11-11 có nút ở **`/admin/users`**: biểu tượng chìa khoá trong cột "Thao
tác", chỉ hiện ở dòng **học sinh**. Bấm → chọn kiểu mật khẩu → hộp thoại hiện
mật khẩu mới **đúng một lần** kèm nút "Chép tin nhắn gửi học sinh".

| Kiểu | Giá trị | Dùng khi |
|---|---|---|
| Mật khẩu mặc định | cố định, đặt ở server (`src/app/api/admin/reset-password/route.ts`) | học sinh đang ngồi cạnh, đăng nhập ngay |
| Mật khẩu ngẫu nhiên | 9 ký tự, cùng định dạng mật khẩu tạm lúc tạo tài khoản | báo qua tin nhắn, chưa đăng nhập ngay |

Cả hai kiểu đều **bật `must_change_password`**: đăng nhập xong học sinh bị
middleware đưa thẳng sang `/change-password`, đi đâu cũng bị đưa về đó, cho tới
khi đặt mật khẩu mới từ 8 ký tự.

**Rủi ro của mật khẩu mặc định.** Giá trị cố định thì đoán được. Từ lúc đặt lại
tới lúc học sinh đăng nhập, ai biết email của em cũng vào được **trước**, bị bắt
đổi mật khẩu — tức là tự đặt mật khẩu của họ và giữ luôn tài khoản. Nên chỉ đặt
lại ngay trước khi báo, hoặc dùng mật khẩu ngẫu nhiên.

**Nếu Supabase từ chối** ("Supabase từ chối mật khẩu này vì chính sách mật khẩu
của project"): project đặt chính sách mật khẩu mạnh hơn mặc định của Supabase
(6 ký tự), nên mật khẩu mặc định không qua. Chọn mật khẩu ngẫu nhiên, hoặc nới
ở Supabase → Authentication → Policies. Khi lỗi, cờ bắt đổi mật khẩu được trả
về như trước — không có trạng thái nửa vời.

**Giới hạn: không đăng xuất các phiên đang mở.** Supabase Auth không có API
admin nào đăng xuất một user theo id. Đặt lại vì **nghi tài khoản bị người khác
dùng** thì còn phải xoá phiên, nếu không người đang đăng nhập sẵn sẽ bị đưa tới
`/change-password` và tự đặt được mật khẩu mới. Chạy trong SQL Editor, **sau**
khi đã bấm đặt lại:

```sql
delete from auth.sessions
where user_id = (select id from auth.users where lower(email) = lower('email-hoc-sinh@example.com'));
```

Xoá phiên là cắt refresh token; access token đang cầm trên máy kia có thể còn
dùng được tới khi hết hạn (mặc định của Supabase là 1 giờ).

**Kiểm quyền bằng session thật** — chỉ đọc, mọi phép đều phải bị từ chối nên
không mật khẩu nào bị đổi:

```bash
node --env-file=.env scripts/reset-password-permission-check.mjs \
  --base-url https://<domain> \
  --student-email <hs-test> --student-password '<mk>' \
  --admin-email <admin> --admin-password '<mk>'
```

Năm phép: chưa đăng nhập → 401; session học sinh → 403 (kể cả đầu vào rác —
kiểm quyền phải đứng trước kiểm đầu vào); admin đặt lại chính mình → 403; admin
đặt lại id không tồn tại → 404. Chạy thêm một lần với `--student-email` là tài
khoản **giáo viên**: giáo viên vào được `/admin` nhưng route phải trả 403.
