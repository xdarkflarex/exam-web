# Dữ liệu kiểm bộ dò câu trùng

Dùng cho `src/lib/questions/duplicates/`. App không đọc thư mục này.

| Tệp | Nội dung |
| --- | --- |
| `questions.ts` | Câu hỏi tự soạn, dùng trong `npm test` |
| `mutations.ts` | Các phép sửa thử một câu: đổi cách viết, gõ sai, đổi số, đổi đáp án |
| `labels.json` | 688 cặp câu của kho thật đã đọc tay: `[mã, mã, nhãn]`, chỉ có mã, không có nội dung |

**Kho mã này công khai.** Không chép câu hỏi, đáp án hay lời giải của ngân hàng thật vào đây.

Nhãn trong `labels.json`: `D` cùng một câu; `V` biến thể gần hoặc trùng một phần; `K` cùng câu nhưng đáp án lưu khác nhau; `N` không trùng. Nhãn do Claude đọc và gán ngày 2026-12-27, thầy chưa duyệt lại.

Nhãn đúng với nội dung câu ở lúc đọc. Câu nào sửa đề hoặc đáp án về sau thì đọc lại nhãn của nó trước khi kết luận là luật hỏng; hai cặp đã đổi nhãn vì vậy ngày 2026-12-29.

Kiểm trên kho thật (chỉ đọc, chạy trên **bản sao** của `app.db`, không trỏ vào file question-bank đang mở):

```powershell
npm.cmd run questions:duplicates:check -- "D:/duong-dan/ban-sao/app.db"
```
