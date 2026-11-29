# Phục dựng giao diện khu học sinh: tiến độ và cách làm tiếp

Tài liệu cho người, hoặc AI, làm tiếp đợt phục dựng giao diện bắt đầu ngày
2026-11-11. File này **không** chứa luật thiết kế. Luật nằm ở `DESIGN_SYSTEM.md`,
đặc biệt mục "Chất liệu lớp học Toán" và "Checklist UI". File này chỉ trả lời
bốn câu: đã làm tới đâu, còn gì, làm một trang theo các bước nào, kiểm ra sao.
Hợp đồng chung cho mọi AI vẫn là `AGENTS.md`.

Ghi ngày 2026-11-29. Bảng "Đã xong" và "Còn lại" là trạng thái tại ngày đó. Ai
làm xong một trang thì sửa bảng ngay trong commit của trang đó. Không có CI, nên
không có gì tự cập nhật hai bảng này.

## 0. Trước khi sửa dòng đầu tiên

1. **Đứng đúng nhánh.** Phần trang kết quả và trang chuẩn bị thi được làm trên
   nhánh `claude/zealous-fermi-s6kib7`, và lúc ghi file này **chưa gộp vào
   `main`**. Kiểm nhanh: nếu `src/components/result/ScoreBox.tsx` không có trên
   nhánh bạn đang đứng thì bạn đang ở bản cũ. Khi đó hãy nhờ chủ dự án gộp nhánh,
   hoặc làm tiếp từ chính nhánh đó.
2. Đọc theo thứ tự: `AGENTS.md`, rồi `docs/PROJECT_MAP.md`, rồi **toàn bộ**
   `docs/DESIGN_SYSTEM.md`, rồi file này.
3. Đọc chú thích của khối "LỚP HỌC TOÁN — VỞ Ô LI & BẢNG XANH" trong
   `src/app/globals.css`. Mỗi lớp ở đó đều có chú thích giải thích vì sao nó
   được viết như vậy. Nhiều lý do trong số đó là một lỗi thật đã gặp.
4. Mở một trang đã làm có cùng kiểu với trang sắp làm và đọc nó trước. Trang
   mẫu cho từng kiểu nằm trong bảng "Chọn chất liệu theo kiểu trang" của
   `DESIGN_SYSTEM.md`.

## 1. Yêu cầu gốc và ba ràng buộc cứng

Chủ dự án yêu cầu: *"phục dựng lại giao diện cho mới hơn, giống website học
tập Toán, với những nút chức năng giữ nguyên"*. Câu đó được hiểu thành ba ràng
buộc. Không ràng buộc nào được nới để đổi lấy giao diện đẹp hơn:

1. **Nút và link giữ nguyên.** Phải giữ cùng một tập phần tử bấm được, cùng
   chữ, cùng `href`, cùng hành vi khi bấm, ở cả màn rộng lẫn điện thoại. Được
   đổi vị trí, màu, hình và icon. Không được bớt nút, thêm nút, đổi chữ trên
   nút hay đổi đích đến.
2. **Logic giữ nguyên từng dòng.** Không sửa state, effect, truy vấn, handler,
   hay thứ tự các điều kiện chính sách. Chỉ được sửa phần JSX trả về,
   `className`, và tách phần trình bày ra component chỉ nhận props. Cách kiểm
   ở mục 6.
3. **Chính sách hiển thị giữ nguyên văn** (`AGENTS.md` mục 4). Không được lộ
   đáp án hay lời giải trước `answer_key_revealed`. Không được hiện điểm tổng
   khi bài còn câu tự luận `pending_review` hoặc khi `result_released = false`.
   Điểm AI chấm phải luôn kèm câu nói điểm đó do AI chấm và có thể thay đổi.

Một số sửa đổi được chấp nhận dù làm khác bản cũ. Chúng đều là sửa trợ năng
hoặc độ tương phản, không đổi hành vi:

- Thêm tên trợ năng cho nút chỉ có icon.
- Dùng `sr-only sm:not-sr-only` thay cho `hidden sm:inline`.
- Thêm `role="status"` cho vòng tải.
- Sửa màu chữ chưa đạt 4,5:1.

Mỗi sửa đổi kiểu này phải ghi vào commit message.

## 2. Đã xong

| Khu | Route | File chính |
|---|---|---|
| Trang chủ | `/` | `src/app/page.tsx`, `src/components/landing/*`, các khối `Posts/Gallery/Video/Enrollment*` trong `src/components` |
| Khung học sinh | mọi trang trong nhóm `(student)` | `src/components/student/StudentSidebar.tsx` |
| Hôm nay | `/student` | `src/app/(student)/student/page.tsx`, `student/TodayHero.tsx`, `student/WeakAreas.tsx` |
| Bài tập, Ôn tập, Thi thử | `/student/homework`, `/student/practice`, `/student/exams` | trang `homework`, `student/AssessmentListPage.tsx` |
| Lịch sử, Phân tích, Cài đặt | `/student/history`, `/student/analytics`, `/student/settings` | từng `page.tsx`, đầu trang dùng `student/PageHero.tsx` |
| Công cụ | `/student/tools/*` | `src/components/tools/ToolsShell.tsx` (vỏ chung của mọi công cụ) |
| Cây kỹ năng, **chỉ phần đầu trang** | `/learn` | đầu trang `.board` trong `src/app/learn/page.tsx`, `learn/layout.tsx` |
| Chuẩn bị thi | `/exam/prepare/[examId]`, màn chờ `/homework/prepare/[examId]` | hai `page.tsx` tương ứng |
| Kết quả | `/result/[attemptId]` | `page.tsx`, `src/components/result/ScoreBox.tsx`, `result/ResultQuestionMap.tsx` |

Các route sau chỉ là lệnh chuyển hướng, không có gì để làm: `/practice`,
`/exam/[attemptId]/result`, `/learn/map`, `/learn/theories/[id]`.

## 3. Còn lại

Thứ tự dưới đây là thứ tự đề xuất, đi từ ít rủi ro tới nhiều rủi ro.

| # | Trang | File | Ghi chú |
|---|---|---|---|
| 1 | Câu đã lưu `/bookmarks` | `src/app/bookmarks/page.tsx` | Dữ liệu đọc qua RPC `get_my_safe_bookmarks`. Đừng thêm truy vấn để hiện đáp án hay lời giải mà RPC không trả. |
| 2 | Mục tiêu `/goals` | `src/app/goals/page.tsx` | Trang dài nhất (~570 dòng). Có form, nên kiểm cả trạng thái lỗi và trạng thái đang lưu. |
| 3 | Huy hiệu `/badges` | `src/app/badges/page.tsx` | Huy hiệu chưa đạt phải nói bằng chữ, không chỉ làm mờ đi. |
| 4 | Bảng xếp hạng `/leaderboard` | `src/app/leaderboard/page.tsx` | Chỉ được lấy đề `simulation` (`AGENTS.md` mục 4). Đổi giao diện không được làm đổi truy vấn. |
| 5 | Thân trang `/learn` | `src/components/theories/LearningPath.tsx`, `TheoryStages.tsx` | Trang có GSAP. Mọi chuyển động mới phải tắt được bằng `prefers-reduced-motion`. |

**Cả bốn trang 1–4 nằm ngoài nhóm `(student)`.** Chúng dùng thanh trên cũ
`src/components/student/StudentHeader.tsx`, không dùng `StudentSidebar`.
`StudentHeader` cũng chưa được phục dựng. Có hai cách làm:

- **Phục dựng `StudentHeader` theo chất liệu mới và giữ nguyên mọi link của
  nó.** Cách này làm được ngay.
- **Đưa bốn trang vào nhóm `(student)`** để chúng dùng chung sidebar. Cách này
  đổi bộ link điều hướng mà học sinh nhìn thấy, tức là đổi sản phẩm. **Phải hỏi
  chủ dự án trước.**

**Ngoài phạm vi, chỉ làm khi chủ dự án yêu cầu riêng:**

- Ba màn làm bài `/exam/[attemptId]`, `/homework/[attemptId]`,
  `/practice/[attemptId]` (`ExamRunner`, `HomeworkRunner`, `PracticeRunner`).
  Đụng vào đây là đụng luồng thi. Xem mục "Runner" của `DESIGN_SYSTEM.md`.
- Các trang tài khoản `/login`, `/signup`, `/change-password`,
  `/complete-profile`.

## 4. Chọn chất liệu cho một trang

Luật nằm ở `DESIGN_SYSTEM.md`, mục "Chất liệu lớp học Toán". Ba phần cần dùng
nhất khi làm một trang:

- **"Chọn chất liệu theo kiểu trang":** kiểu trang nào dùng PageHero, kiểu nào
  dùng bảng xanh, kiểu nào dùng phiếu giấy, kèm trang mẫu cho từng kiểu.
- **"Mẫu class dùng lại":** cặp màu của nút, chip trạng thái, nhãn và tiêu đề.
- **Danh sách quy tắc:** mỗi quy tắc ở đó đến từ một lỗi thật.

Chất liệu mới, nếu thật sự cần, được thêm vào khối "LỚP HỌC TOÁN" của
`globals.css` và ghi vào bảng chất liệu trong `DESIGN_SYSTEM.md`.

## 5. Quy trình cho một trang

1. **Chụp bản "trước" trên `main`.** Chụp ảnh ở chế độ sáng, chế độ tối và khổ
   390px. Ghi lại danh sách link và nút (phụ lục A).
2. **Khoanh vùng logic.** Thường là đoạn từ `export default function …` tới
   `return (` đầu tiên của phần giao diện chính. Không sửa đoạn đó. Ngoại lệ
   duy nhất: xoá một hàm thuần trình bày đã chuyển sang component khác, ví dụ
   `getScoreColor` đã chuyển vào `ScoreBox`.
3. **Viết lại phần trình bày.** Phần tách ra phải là component chỉ nhận props,
   không có hook dữ liệu. `result/ScoreBox.tsx` là mẫu.
4. **Giữ nguyên từng chi tiết sau:** chữ trên nút và link, `href`, `onClick`,
   `disabled`, `aria-pressed`, các `id` dùng để cuộn tới (ví dụ `cau-N` ở trang
   kết quả), và thứ tự các nhánh điều kiện chính sách.
5. **Không thêm con số mới vào bề mặt điểm** (kết quả, lịch sử, phân tích)
   khi chưa đối chiếu cờ công bố. Lý do và ví dụ ở `DESIGN_SYSTEM.md`.
6. **Kiểm tra** theo mục 6.
7. **Cập nhật tài liệu.** Sửa bảng ở mục 2 và 3 của file này. Sửa
   `DESIGN_SYSTEM.md` nếu thêm chất liệu hay quy tắc. Sửa `PROJECT_MAP.md` nếu
   thêm file mà người sau cần biết.
8. **Commit bằng tiếng Việt.** Nói đã đổi gì, ngoại lệ trợ năng nào đã làm (mục
   1), và đã kiểm bằng cách nào.

## 6. Kiểm tra

Bắt buộc, theo `AGENTS.md` mục 8:

- `npx tsc --noEmit --incremental false`
- `npx eslint <file đã sửa>`. Chạy cả trên bản cũ của chính các file đó và so
  số lỗi trước và sau. Lint toàn repo đang đỏ từ trước (`AGENTS.md` mục 9). Yêu
  cầu là không thêm lỗi mới, không phải làm cả repo xanh.
- `npm test`
- `npm run build`. Không có `.env` thì đặt giá trị giả cho
  `NEXT_PUBLIC_SUPABASE_URL` và `NEXT_PUBLIC_SUPABASE_ANON_KEY` (xem
  `VIEC_DANG_MO.md`, phần trạng thái kho code).

Riêng cho đợt này, vì ràng buộc là "nút giữ nguyên":

- **So link và nút với `main`.** Chạy bản `main` ở một cổng riêng bằng
  `git worktree add ../exam-web-main origin/main`, rồi `npm ci` trong thư mục
  đó và `npx next dev -p 3200`. Hai bản phải trỏ vào cùng một Supabase giả (xem
  bên dưới). Worktree chỉ được nhận `.env.local` **giả**, tức file trỏ vào
  mock. Không bao giờ chép `.env` thật (`AGENTS.md` mục 5). So hai tập phần tử
  ở 1280px và 390px bằng script ở phụ lục A. Mọi khác biệt phải giải thích được
  trong commit message.
- **Bấm thử mọi nút có hành vi trên cả hai bản, với cùng dữ liệu.** Bao gồm
  mở và đóng modal, lọc, lưu và bỏ lưu, điều hướng. So kết quả của từng bước.
  Dữ liệu có trạng thái, ví dụ câu đã lưu, phải được đặt lại trước mỗi lượt
  chạy. Không đặt lại thì hai bản bắt đầu từ hai trạng thái khác nhau và trông
  như có lỗi dù không có.
- **So vùng logic.** Lấy đoạn ở bước 2 mục 5 của bản cũ và bản mới rồi so. Chỉ
  được khác ở chỗ xoá hàm trình bày đã chuyển đi.
- **Ảnh chụp:** sáng, tối, 390px. Chụp thêm một lần với
  `reducedMotion: 'reduce'`. Kiểm không có tràn ngang:
  `document.documentElement.scrollWidth` phải bằng `clientWidth`.

**Dữ liệu dùng để kiểm.** Không dùng tài khoản hay dữ liệu học sinh thật
(`AGENTS.md` mục 5). Repo có sẵn một Supabase giả, `scripts/mock-supabase.mjs`.
Nó là một server Node nói đúng phương ngữ PostgREST và GoTrue mà `supabase-js`
gửi đi, nên app chạy với nó mà không phải sửa dòng nào. Mọi dữ liệu trong đó
đều bịa. Nó chứng minh được giao diện và điều hướng. Nó **không** chứng minh
được RLS thật hay transaction thật.

Chạy như sau:

1. Bật mock kèm bộ dữ liệu chụp giao diện:
   `MOCK_UI_DEMO=1 node scripts/mock-supabase.mjs`. Cổng mặc định là 54321.
2. Tạo `.env.local` giả với hai dòng:
   `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` và
   `NEXT_PUBLIC_SUPABASE_ANON_KEY=anon-key-mock`.
3. Chạy app: `npm run dev -- -p 3100`.
4. Đăng nhập bằng tài khoản giả `hocsinh.cu@example.com`, mật khẩu
   `MatKhau123!`.
5. Mỗi lần chạy lại mock, dữ liệu quay về trạng thái ban đầu. Dùng việc này để
   đặt lại dữ liệu giữa hai lượt bấm thử.

Bộ dữ liệu bật bằng `MOCK_UI_DEMO=1` nằm ở `scripts/mock-supabase-ui-demo.mjs`.
Nó có lịch sử làm bài, bài tập về nhà, cây kỹ năng, bảng xếp hạng, một lượt thi
đang dở cho `/exam/prepare/exam-gk1-11`, và năm lượt kết quả. Mỗi lượt kết quả
ứng với một trạng thái của trang `/result`: `/result/demo-ketqua`,
`demo-on-tap`, `demo-chua-cong-bo`, `demo-cho-cham`, `demo-ai-cham`.

**Còn trống, phải bổ sung vào file đó trước khi làm trang tương ứng:** bảng
`badges`, `user_badges`, `user_goals`, và RPC `get_my_safe_bookmarks`. Bản hiện
tại của RPC này luôn trả mảng rỗng. Dựng dữ liệu theo đúng kiểu trả về của bảng
và RPC thật: đọc migration, đừng đoán.

Học sinh gói `basic` không bắt đầu được lượt thi mới; trang báo "Tài khoản của
bạn chưa được mở tính năng này". Mở cổng điều khiển
`http://127.0.0.1:54322/tier?value=full` để chuyển mọi học sinh trong mock sang
gói đầy đủ.

**Bẫy môi trường đã gặp:**

- Sửa `globals.css` lúc dev server đang tắt thì lần chạy sau có thể nhận CSS
  cũ. Xoá `.next` rồi chạy lại.
- Turbopack từ chối `node_modules` là symlink trong một worktree. Hãy chạy
  `npm ci` trong worktree. Trên Linux có thể dùng `cp -al node_modules` để chép
  bằng hard link cho nhanh.
- Playwright **không** có trong `package.json`. Chạy script từ một thư mục
  ngoài repo có cài riêng `playwright`. Đừng thêm dependency vào dự án chỉ để
  chụp ảnh. Trong file `.mjs`, nạp nó bằng `createRequire` nếu `import` báo lỗi.
- Máy không ra được Internet thì MathJax (tải từ `cdn.jsdelivr.net`) không chạy
  và công thức hiện thành mã TeX thô. Trong Playwright, chuyển hướng các request
  đó về `node_modules/@mathjax/…`.

## Phụ lục A. So link và nút giữa hai bản

Script thu mọi `a[href]`, `button` và `input[type=submit]` của một trang. Tên
của mỗi phần tử được tính gần với tên trợ năng: bỏ phần `aria-hidden`, ưu tiên
`aria-label`. Sau đó script so số lần xuất hiện của từng phần tử giữa bản A và
bản B. Đặt `APP_A` và `APP_B` là địa chỉ hai bản. Đặt `UI_EMAIL` và `UI_PASSWORD`
là tài khoản **thử**.

```js
// node parity.mjs 1280 /student /bookmarks …
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const [A, B] = [process.env.APP_A, process.env.APP_B]
const [, , width = '1280', ...paths] = process.argv

async function collect(base) {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: +width, height: 900 } })
  // Chặn MathJax ở CẢ HAI bản: link chứa công thức sẽ giữ nguyên mã TeX, nên
  // tên của nó không phụ thuộc việc MathJax đã vẽ xong hay chưa.
  await ctx.route('**/cdn.jsdelivr.net/**', (r) => r.fulfill({ status: 404, body: '' }))
  const page = await ctx.newPage()
  await page.goto(`${base}/login`)
  await page.locator('input[type="email"]').fill(process.env.UI_EMAIL)
  await page.locator('input[type="password"]').fill(process.env.UI_PASSWORD)
  await page.getByRole('button', { name: /Đăng nhập/i }).last().click()
  await page.waitForURL(/\/student/)
  const out = {}
  for (const path of paths) {
    await page.goto(`${base}${path}`)
    await page.waitForLoadState('networkidle').catch(() => {})
    out[path] = await page.evaluate(() => [...document.querySelectorAll('a[href], button, input[type=submit]')]
      .map((el) => {
        const clone = el.cloneNode(true)
        clone.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove())
        const name = (el.getAttribute('aria-label') || clone.textContent || '').replace(/\s+/g, ' ').trim()
          .replace(/\d{1,2}:\d{2}(:\d{2})?/g, '#t') // đồng hồ đếm ngược đổi theo giây
        return `${el.tagName.toLowerCase()} ${el.getAttribute('href') ?? ''} « ${name} »`
      }))
  }
  await browser.close()
  return out
}

const [a, b] = [await collect(A), await collect(B)]
for (const path of paths) {
  const count = (list) => list.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map())
  const [ca, cb] = [count(a[path]), count(b[path])]
  const diff = [...new Set([...ca.keys(), ...cb.keys()])].filter((k) => ca.get(k) !== cb.get(k))
  console.log(`${diff.length ? '≠' : '='} ${path}: cũ ${a[path].length}, mới ${b[path].length}`)
  for (const k of diff) console.log(`   ${k}  (cũ ${ca.get(k) ?? 0}, mới ${cb.get(k) ?? 0})`)
}
```

Script này dùng `textContent`, nên nó **không** bắt được một nút mất tên trên
điện thoại vì chữ bị `hidden`. Lỗi đó phải kiểm riêng. Gọi
`locator.ariaSnapshot()` trên vùng chứa nút ở khổ 390px. Nút không có tên sẽ
hiện là `- button` trơn, không kèm chữ trong ngoặc kép.
