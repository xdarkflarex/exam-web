# Quét câu hỏi trùng: kết quả nghiên cứu và thiết kế

Trạng thái ngày 2026-12-29: **bước 1 và 2 ở mục 6 đang chạy trên web**, migration `20261230` đã nạp lên Primary. Bước 4 (chặn lúc nhập) viết xong, chờ vào `main` của question-bank. Chưa bật lịch chạy đêm.

Mọi số đo dưới đây chạy trên **bản sao kho question-bank trên máy** lúc 05:22 ngày 2026-12-25 (5.321 câu), trừ chỗ ghi khác. Ngày 27/12 kho nhập thêm 1.342 câu: số mới ở cuối mục 2.2. Primary lúc nạp migration có 6.812 câu.

Mã nguồn ở `src/lib/questions/duplicates/`, vào từ `scan.ts`. Dữ liệu kiểm và 688 cặp đã đọc tay ở [`fixtures/question-duplicates/`](../fixtures/question-duplicates/README.md).

```powershell
npm.cmd run questions:duplicates -- --email <email giáo viên>
npm.cmd run questions:duplicates -- --db "<bản sao app.db>"
npm.cmd run questions:duplicates:check -- "<bản sao app.db>"
```

Lệnh đầu đọc kho trên web qua RLS, lệnh thứ hai đọc kho trên máy, cả hai không ghi gì. Lệnh thứ ba là phép kiểm phải chạy sau mỗi lần sửa luật, mất khoảng nửa phút. Đường đọc qua web mới thử với máy chủ giả, chưa chạy trên Primary.

## 1. Kết luận

1. **Kho có khoảng 333 câu thừa, tức 6,3 %**, gom thành 276 nhóm. Phần lớn chỗ "phình" là câu mới thật: riêng 22–25/12 thêm 2.011 câu, trong đó 174 câu thừa.
2. **Công cụ cũ chỉ bắt được khoảng 1/5 số cặp trùng**, vì chỉ so phần đề, bỏ qua phương án, đáp án và hình. Bước 1 đã thay nó.
3. **So chữ đơn thuần không dùng được cho đề Toán.** Hai câu giống nhau 98 % vẫn có thể hỏi hai thứ khác nhau ("tứ phân vị thứ nhất" và "thứ ba"), còn hai câu là một bài lại có khi chỉ giống 12 % chữ.
4. **Cách đề xuất** so theo đáp án đúng, bộ phương án, công thức, số và hình; chữ chỉ là phụ. Quét cả kho mất 3–10 giây trên máy của thầy, không gọi AI nên không tốn tiền model.
5. **Hệ thống gồm ba lớp**: chặn lúc nhập, quét định kỳ mỗi đêm, và màn duyệt để gộp hàng loạt. Gộp là ẩn khỏi chỗ chọn câu và hoàn tác được, **không bao giờ xoá**.

## 2. Số đo

### 2.1. Câu thừa theo đợt nhập

| Đợt thêm vào kho | Số câu | Câu thừa | Tỉ lệ |
| --- | ---: | ---: | ---: |
| Trước tháng 11 | 2.418 | 136 | 5,6 % |
| Tháng 11 đến 21/12 | 892 | 23 | 2,6 % |
| 22–25/12 | 2.011 | 174 | 8,7 % |

Trong 174 câu của đợt cuối, 155 câu trùng với câu đã có từ trước. Một bước chặn lúc nhập sẽ giữ được số này ở ngoài kho.

Nguyên nhân gốc: `question-bank/src/services/question-id-generator.ts` sinh id theo số thứ tự hoặc thời gian, nên nhập lại cùng một file luôn tạo câu mới. Không đường nhập nào kiểm trùng.

### 2.2. Kết quả quét: 477 cặp

| Loại | Số cặp | Nghĩa | Cách xử lý |
| --- | ---: | --- | --- |
| Trùng | 184 | Cùng đề, cùng phương án, cùng đáp án | Gộp hàng loạt |
| Viết khác | 221 | Cùng một bài nhưng viết khác | Gộp hàng loạt nếu không có chỗ lệch |
| Lệch đáp án | 9 | Cùng đề nhưng đáp án ghi khác nhau | Xem trước tiên |
| Phải nhìn hình | 32 | Chữ giống nhau, máy không đọc được hình | Xem từng cặp |
| Trùng một phần | 23 | Câu Đúng/Sai chung ít nhất nửa số ý | Chỉ để biết |
| Khác dạng | 8 | Một bài ở hai dạng, như trắc nghiệm và trả lời ngắn | Chỉ để biết |

Mỗi cặp còn được dò **chỗ lệch**: con số, công thức, từ ngữ, phương án, đáp án hoặc hình. Trong 405 cặp "Trùng" và "Viết khác", 206 cặp chỉ khác cách gõ và từ đệm nên gộp hàng loạt được; 199 cặp có chỗ lệch để tô sẵn cho thầy nhìn.

Có 275/276 nhóm mà mọi cặp trong nhóm đều trùng trực tiếp với nhau, nên gộp theo nhóm là an toàn.

**Sau đợt nhập ngày 27/12** (bản sao 6.663 câu, quét lại cùng luật): 776 cặp, khoảng 534 câu thừa thay vì 333. Đợt đó nhập 1.342 câu thì 201 câu (15 %) đã thừa, và 299 cặp có mặt câu của nó. Gộp hàng loạt được 341 cặp, ẩn 292 câu; 17 cặp lệch đáp án; 57 cặp phải nhìn hình.

**Cùng dạng, khác số không phải trùng.** Có 698 câu có "anh em" cùng lời văn nhưng khác số hoặc khác hình. Chúng phải được giữ; chỉ nên cảnh báo khi hai câu như vậy nằm chung một đề.

### 2.3. So các cách làm

Chấm trên cả kho với 441 cặp trùng đã biết. Mỗi cột là số cặp thầy phải đọc để bắt được từng mức.

| Cách so | Bắt 80 % | Bắt 90 % | Bắt 95 % |
| --- | ---: | ---: | ---: |
| `pg_trgm`, đề thô | 8.065 | 16.534 | 39.928 |
| `pg_trgm`, đề và phương án thô | 4.095 | 7.360 | 17.599 |
| `pg_trgm`, đề đã chuẩn hoá | 2.934 | 7.257 | 21.741 |
| Cụm 8 ký tự, đề thô (kiểu script nhập đề) | 4.633 | 11.897 | 37.871 |
| Cụm 5 ký tự, đề đã chuẩn hoá | 2.217 | 5.166 | 14.106 |
| SimHash 64 bit, đề và phương án đã chuẩn hoá | 1.554 | 3.367 | 13.116 |
| MinHash 128, đề và phương án đã chuẩn hoá | 620 | 1.230 | 2.668 |
| Cụm 5 ký tự, đề và phương án đã chuẩn hoá | 598 | 1.113 | 2.319 |
| TF-IDF cosine, đề và phương án đã chuẩn hoá | 638 | 1.099 | 1.529 |

Luật đề xuất: **405 cặp bắt 89,6 %; 469 cặp bắt 99,1 %**, không cặp nào trong số đã đọc là sai hẳn.

Các công cụ và ý tưởng đang có, chấm trên cùng tập:

| Công cụ | Số cặp báo | Bắt được |
| --- | ---: | ---: |
| Công cụ cũ của exam-web (đã bỏ) | 239 | 19,3 % |
| Vân tay nội dung và đáp án (ý cũ ở A11), bộ chuẩn hoá hiện tại | 43 | 9,8 % |
| Vân tay như trên, bộ chuẩn hoá mới | 180 | 40,8 % |
| Script dò trùng lúc nhập đề (cụm 8 ký tự, ngưỡng 0,72) | 311 | 24,7 % |

### 2.4. Thử biến thể

Lấy ngẫu nhiên 1.200 câu thật cho mỗi phép thử, tự động sửa một chỗ rồi xem luật xếp loại thế nào.

| Sửa gì | Kết quả |
| --- | --- |
| Đổi nguồn đề ở đầu câu | 1.200/1.200 ra "Trùng" |
| Đảo thứ tự phương án | 1.200/1.200 ra "Trùng" |
| Đổi cách viết LaTeX và chính tả | 1.200/1.200 ra "Trùng" |
| Gõ sai ba chữ cái | bắt được 1.132 (94,3 %) |
| Cả bốn kiểu trên cùng lúc | bắt được 1.134 (94,5 %) |
| Chỉ đánh sai đáp án | 1.200/1.200 ra "Lệch đáp án" |
| Đổi một số, đổi chỗ hai số, đổi một dấu hoặc một từ, giữ đáp án | 0/4.800 ra "Trùng"; 3.323 ra "Viết khác", tất cả đều có chỗ lệch |
| Đổi số hoặc từ, đổi cả đáp án (câu khác thật) | 0/2.400 ra "Trùng" hoặc "Viết khác" |

Dòng áp chót là trường hợp **một bản bị OCR đọc sai**. Kho hiện chưa có cặp nào như vậy, nhưng sau này gộp hàng loạt có thể giữ nhầm bản sai, nên phép kiểm chặt nhất đặt ở đây. Hai lỗ hổng tìm thấy và vá khi xây bước 1:

- **Đổi chỗ hai con số** ("5 nam và 7 nữ" thành "7 nam và 5 nữ") giữ nguyên tập số: 301/1.500 câu lọt vào nhóm gộp hàng loạt. Nay so cả thứ tự, còn 0.
- **Liệt kê từ mang nghĩa không bao giờ đủ:** chẵn/lẻ, tăng/giảm, nam/nữ đều lọt. Nay làm ngược lại, chỉ liệt kê từ đệm được phép khác; từ nào khác cũng là chỗ lệch.

Vì các chốt này, số cặp gộp hàng loạt được giảm từ 238 (bản nghiên cứu) xuống 206: 20 cặp vì khác một từ, 13 cặp vì hình chỉ có ở một bên hoặc máy không đọc được, và thêm 1 cặp.

### 2.5. Tin được đến đâu

- **Các tỉ lệ 89,6 % và 99,1 % là lạc quan.** Luật được chỉnh trên chính tập nhãn này, và nhiều cặp đúng do chính quy trình này tìm ra.
- **Phép thử độc lập:** 88 câu mà lúc nhập đề đã có người đọc và bỏ vì trùng. Lần chạy đầu, khi luật chưa thấy chúng, bắt 73/88 (83 %). Sau khi sửa luật là 86/88.
- **Còn sót khoảng một chục cặp**, ước từ hai mẫu đọc tay các cặp đáng ngờ không được báo. Bốn cặp sót đã biết mặt là loại viết lại bằng lời khác hoặc biến đổi đại số (`2x+y−1<0` và `2x+y<1`).
- **Loại "Viết khác" nên coi là đúng khoảng 95 % với câu mới**, vì vậy không được tự gộp.
- Chưa thử embedding trên kho này; nhận định ở mục 3 lấy từ tài liệu.

## 3. Tài liệu nói gì

- **Phương án và đáp án quan trọng hơn lời đề.** [Albano và cộng sự](https://ceur-ws.org/Vol-3643/paper4.pdf) làm trên 798 câu trắc nghiệm và thấy đưa cả bộ phương án vào cho kết quả đúng nhất, nhất là khi nhiều câu có lời đề giống hệt. [QDup](https://arxiv.org/abs/2301.05150) chỉ coi hai câu là trùng khi đáp án đúng cũng tương đương.
- **Người quyết định, máy gợi ý.** Cả hai công trình trên đều dừng ở bước đưa cặp đáng ngờ cho người có chuyên môn. QDup còn tách riêng câu trùng với câu liên quan, giống cách tách "trùng" với "cùng dạng khác số" ở đây.
- **`pg_trgm` bỏ ký tự không phải chữ và số, không phân biệt hoa thường** ([tài liệu PostgreSQL](https://www.postgresql.org/docs/current/pgtrgm.html)). Vì vậy `x^2 - 1` và `x^2 + 1` ra cùng một bộ, `F(x)` và `f(x)` cũng vậy.
- **Embedding yếu ở đúng chỗ đề Toán cần.** [HEROS](https://arxiv.org/abs/2306.05083) ghi nhận các bộ mã hoá câu không giám sát gần như không nhạy với phủ định. [ALIGN-SIM](https://aclanthology.org/2024.findings-emnlp.436/) thử 13 bộ và không bộ nào đạt cả năm tiêu chí, trong đó có thay từ trái nghĩa. [ResearchMath-14K](https://arxiv.org/abs/2605.28003) đặt ngưỡng tới 0,9 sau khi đọc tay các cặp sát ngưỡng, vì đoạn bối cảnh chung làm nhiều câu khác nhau trông giống nhau.
- **Tìm cặp ứng viên không cần so gần đúng.** [PPJoin](https://archives.iw3c2.org/www2008/papers/pdf/p131-xiaoA.pdf) lọc theo tiền tố mà không bỏ sót cặp nào trên ngưỡng. Kiểm trên 1.065 câu: 69 cặp, bằng đúng cách so từng đôi một.

## 4. Cách nhận diện

1. **Chuẩn hoá mà không đổi nghĩa toán.** Bỏ nguồn đề ở đầu câu (56 % số câu có), gộp các cách viết `\vec` và `\overrightarrow`, `\dfrac` và `\frac`, `{,}` và `.`, "toạ" và "tọa". Giữ hoa thường, ngoặc vuông và dấu giá trị tuyệt đối trong công thức.
2. **Lấy cặp ứng viên từ năm đường:** lời đề; lời đề và phương án; bộ phương án giống nhau; cùng đáp án và cùng bộ số; cùng một đáp án đặc thù. Từ khoảng 14 triệu cặp còn 5.865 cặp.
3. **Xếp loại** theo đáp án, độ chồng của phương án, công thức, số có dấu, hình và các từ trái nghĩa hay gặp (lớn nhất/nhỏ nhất, đồng biến/nghịch biến, thứ nhất/thứ ba). Bảng biến thiên viết bằng `tkz-tab` được đọc như dữ liệu.
4. **Dò chỗ lệch** giữa hai câu đã được báo. Cặp không có chỗ lệch nào mới được gộp hàng loạt; mọi nơi cho gộp nhiều cặp phải hỏi `canMergeInBulk`.
5. **Tự kiểm bộ chuẩn hoá:** trong một câu, hai phương án khác nhau không bao giờ được ra cùng một khoá. Phép thử này từng lộ 72 cặp bị gộp nhầm, như `[-3;3]` với `(-3;3)`; nay còn 0.

Ngưỡng chính xác nằm trong `rules.ts`. Đổi một ngưỡng thì chạy lại `questions:duplicates:check` và tăng `DUPLICATE_RULES_VERSION`.

## 5. Thiết kế hệ thống

### 5.1. Một thư viện dùng chung

Trước đây có ba bộ dò trùng với ba cách chuẩn hoá: exam-web, script nhập đề và `do_cau_trung.py`. exam-web đã chuyển sang thư viện mới. Khi làm bước 4 thì chép nó sang question-bank bằng cơ chế của `scripts/classify-rules-sync.mjs`, kèm `tikz-extract.ts` và `figure-rules.ts` mà nó dùng.

`normalize.ts` vẫn giữ riêng vì `audit-rules.ts` và phần phân loại đang dựa vào cách chuẩn hoá của nó. `skeletonOf`, `shingles` và `jaccard` trong đó không còn ai dùng; bỏ khi đồng bộ ở bước 4, vì sửa file này là phải chép lại sang question-bank cùng lúc.

### 5.2. Lớp 1: chặn lúc nhập

Nằm trong app question-bank; cách dùng ở `docs/cau-trung.md` của kho đó. Mọi màn nhập dò trước khi ghi, bằng đúng luật ở mục 4:

- Giống hệt (`canMergeInBulk`): chọn sẵn "Dùng câu có sẵn".
- Có chỗ lệch: hiện hai câu cạnh nhau, chỗ lệch ghi rõ, thầy chọn.
- Trùng một phần: chỉ báo, không chặn.

Script nhập đề gọi `importComposedQuestions` thì mặc định **dừng, không ghi gì** khi có câu đã nằm trong kho; muốn đi tiếp phải nói rõ `onDuplicate`.

**Đề nhập có câu dùng lại thì không ráp theo nguồn được**, vì câu dùng lại vẫn mang nguồn của đề cũ. App cho chép mã cả đề theo đúng thứ tự, dán vào ô "Thêm câu theo mã" ở `/admin/exams/create`. Mã của câu đã gộp tự đổi sang câu được giữ.

App chỉ so với kho **trên máy**: câu mới chỉ có trên web thì lớp 2 mới bắt được.

### 5.3. Lớp 2: quét mỗi đêm

`POST /api/admin/questions/duplicates/scan` có hai cách gọi: nút "Quét ngay" (phiên admin) và lịch chạy (`Authorization: Bearer <CRON_SECRET>`).

- **Quét lại cả kho mỗi lần.** Việc này chỉ mất vài giây, và tránh bỏ sót khi `answers` đổi mà `questions.updated_at` không đổi. Đọc phân trang rồi đối chiếu với tổng số câu; đọc thiếu thì dừng, không ghi kết quả thiếu.
- Cặp chưa duyệt mà không còn được báo thì rời danh sách. Cặp đã bấm "Không phải trùng" chỉ hỏi lại khi một trong hai câu đã sửa.
- Chỉ lượt quét xong mới được ghi. Lượt lỗi thì trang vẫn hiện giờ của lượt cũ.

Lịch chạy **chưa bật** (bước 5). Khi bật thì thêm khối `schedules` dưới đây vào `vercel.json`; file này đang giữ `regions` ([`RUNBOOK.md`](RUNBOOK.md) mục 11bis), đừng ghi đè cả file:

```json
{
  "schedules": {
    "quet-cau-trung": {
      "schedule": "0 3 * * *",
      "timezone": "Asia/Ho_Chi_Minh",
      "path": "/api/admin/questions/duplicates/scan",
      "requestMethod": "POST"
    }
  }
}
```

Theo tài liệu Vercel đọc ngày 2026-12-26 ([cấu hình](https://vercel.com/docs/schedules/configuration), [giới hạn](https://vercel.com/docs/schedules/limits), [khái niệm](https://vercel.com/docs/schedules/concepts), [chuyển từ cron](https://vercel.com/docs/schedules/migrate-from-cron-jobs)):

- Gói Hobby cho chạy tối đa 15 phút một lần, lệch giờ tới 15 phút; mỗi đêm một lần là dư.
- Vercel gửi `Authorization: Bearer <CRON_SECRET>` khi biến này được đặt.
- Lượt lỗi **không** được chạy lại, và một lượt có thể bị gửi hai lần. Hai lượt trùng nhau xếp hàng ở database nên không sinh dòng thừa.

Cần kiểm khi bật: tài liệu không nêu đích danh `Asia/Ho_Chi_Minh`, và thời gian quét trên Vercel chưa đo (cột `duration_ms` của `question_duplicate_runs` ghi lại mỗi lượt).

### 5.4. Lớp 3: màn duyệt

Trang `/admin/questions/duplicates`. Các thẻ xếp theo thứ tự việc cần làm:

1. **Lệch đáp án**: có thể là đáp án sai đang phát cho học sinh. Sửa câu được ngay trên trang.
2. **Gộp loạt được**: không có chỗ lệch nào. Chọn tất cả rồi gộp, nút ghi rõ số câu sẽ ẩn.
3. **Có chỗ lệch**: hai câu cạnh nhau, khung vàng ghi đúng chỗ lệch. Gộp từng cặp.
4. **Phải nhìn hình**: hai hình cạnh nhau. Gộp từng cặp.
5. **Trùng một phần** (gồm cả loại "Khác dạng"): nút chính là "Giữ cả hai".
6. **Đã xử lý**: hoàn tác một lượt gộp, hoặc xét lại cặp đã bấm "Không phải trùng".

Câu được gợi ý giữ lại là câu có lời giải, có hình, và đang được dùng nhiều hơn. Cặp mới thấy nằm đầu mỗi thẻ. Nhãn **"Phân loại khác nhau"** nhắc rằng gộp cũng là chọn một phân loại: 62 trong 206 cặp gộp loạt được đang nằm ở hai bài hoặc hai dạng khác nhau.

Máy chủ kiểm lại trước khi gộp: cặp phải còn trong danh sách, nội dung hai câu chưa đổi từ lúc quét, và gộp nhiều cặp một lúc thì mọi cặp phải không có chỗ lệch.

### 5.5. Gộp là đánh dấu, không xoá

Thêm `questions.merged_into` trỏ về câu giữ lại. Câu đã gộp biến khỏi chỗ chọn câu nhưng **vẫn nằm nguyên trong đề cũ, bài cũ và lịch sử làm bài**. Bỏ đánh dấu là hoàn tác.

Không xoá cứng vì:

- `homework_questions`, `homework_answers` và nhiều bảng khác xoá dây chuyền theo `questions`, tức mất bài làm của học sinh.
- `forceFullPushToSupabase` của question-bank đẩy lại toàn bộ câu trên máy, nên câu đã xoá sẽ sống lại. Cột đánh dấu không nằm trong gói đẩy nên không bị ghi đè.

### 5.6. Dữ liệu

| Bảng hoặc cột | Nội dung |
| --- | --- |
| `question_duplicate_runs` | Mỗi lượt quét đã xong: nguồn (định kỳ/tay), phiên bản luật, số câu, số cặp chờ duyệt, số cặp mới, thời gian quét |
| `question_duplicate_pairs` | Khoá là cặp id đã sắp thứ tự; loại, lý do, chỗ lệch, mã băm nội dung hai câu, lúc thấy lần đầu, lúc bấm "Không phải trùng" |
| `questions.merged_into`, `merged_at` | Câu giữ lại, chỉ một tầng. `merged_at` giống nhau cho cả lượt gộp nên hoàn tác được trọn lượt |

Migration `20261230_question_duplicates.sql`, cách nạp ở `RUNBOOK.md` mục 8untricies. Hai bảng bật RLS và không có policy. Quét, gộp và "Không phải trùng" đi qua RPC chỉ `service_role` gọi được, từ route có `requireAdmin`; hoàn tác là đặt hai cột về `NULL`.

### 5.7. Những chỗ lọc câu đã gộp

- **Chọn câu:** `admin/exams/create`, `admin/homework/create`, `admin/questions` (mở theo mã thì vẫn ra), `admin/knowledge-links`, lệnh `questions:duplicates`.
- **SQL:** kho câu tự luyện, số câu mỗi bài của cây SGK, số câu mỗi khối lý thuyết, phạm vi rà soát bằng AI.
- **Không lọc** ở nơi hiển thị đề cũ, bài cũ và thống kê. `admin/questions/sources` cũng không lọc: trang đó đổi tên nguồn cho cả câu đã gộp nên phải đếm đủ.
- **question-bank chưa biết cột này**, nên ExamComposer vẫn hiện câu đã gộp. Làm cùng bước 4.

**Tự luyện từng có thể lộ đáp án của đề Riêng, `20261230` sửa chỗ này.** Bản trước chỉ loại đúng mã câu nằm trong đề Riêng hay bài tập, nên một bản trùng vẫn ra và được chấm; đã tái hiện trên database thử. Bản mới loại luôn các bản đã gộp và các bản máy nghi là trùng, nên **phải quét một lượt thì mới có tác dụng**. Đổi lại, bốc câu chậm hơn một chút: trên Primary, trung bình mỗi bài từ 5,5 ms lên 9,7 ms.

## 6. Thứ tự làm

1. ~~Thư viện và kiểm thử, thay ruột `npm run questions:duplicates`~~: xong 2026-12-27.
2. ~~Migration, route quét và màn duyệt~~: nạp `20261230` rồi đẩy code 2026-12-27.
3. **Dọn các cặp hiện có** trên màn duyệt. Bản kho trên máy ngày 2026-12-29 (6.663 câu) có 777 cặp, trong đó 351 cặp gộp loạt được, gộp xong ẩn 300 câu; 5 cặp lệch đáp án.
4. **Chặn lúc nhập** trong question-bank: viết xong 2026-12-29, kèm ô "Thêm câu theo mã" ở exam-web. Có hiệu lực khi nhánh `claude/chan-cau-trung-luc-nhap` vào `main` của question-bank.
5. **Bật lịch chạy đêm**, sau khi đã đo thời gian quét trên Vercel. Làm kèm con số cặp chờ duyệt trên thanh bên, nếu không thầy không biết đêm qua có cặp mới.

## 7. Câu cần xem lại đáp án

Năm trường hợp tìm được ngày 2026-12-27 nhờ so các bản trùng với nhau **đều đã sửa** trong kho trên máy (đọc lại 2026-12-29). Trường hợp mới nằm ở thẻ "Lệch đáp án" của màn duyệt.
