# Bản chạy thử bộ dò câu trùng

Mã nghiên cứu đi kèm [`../DUPLICATE_SCAN_PLAN.md`](../DUPLICATE_SCAN_PLAN.md). App không dùng thư mục này. Khi thư viện TypeScript thật đã thay được nó thì xoá cả thư mục, giữ lại `labels.json` làm dữ liệu kiểm thử.

Chỉ đọc, không ghi vào kho. Cần Node có `node:sqlite`. Nên chạy trên **bản sao** của `app.db`, không trỏ thẳng vào file question-bank đang mở.

```powershell
node --no-warnings docs/duplicate-scan-prototype/scan.mjs "D:/duong-dan/ban-sao/app.db" ket-qua.json
```

| Tệp | Việc |
| --- | --- |
| `scan.mjs` | Quét cả kho, in số cặp theo loại, chấm với nhãn đọc tay |
| `self-check.mjs` | Tự kiểm bộ chuẩn hoá: hai phương án khác nhau trong một câu không được ra cùng khoá |
| `mutate.mjs` | Sửa câu thật rồi xem luật xếp loại; chạy không tham số để xem tên các phép thử |
| `canon.mjs` | Chuẩn hoá đề, phương án, số |
| `math.mjs`, `marks.mjs`, `figure.mjs` | Phần công thức, từ mang nghĩa, hình và bảng biến thiên |
| `engine.mjs` | Đặc trưng của câu và năm đường tìm cặp ứng viên |
| `rules.mjs` | Ngưỡng xếp loại và phần dò chỗ lệch |
| `labels.json` | 688 cặp đã đọc tay: `[id, id, nhãn]` |

Nhãn: `D` cùng một câu; `V` biến thể gần hoặc trùng một phần; `K` cùng câu nhưng đáp án lưu khác nhau; `N` không trùng. Nhãn do Claude đọc và gán, thầy chưa duyệt lại.
