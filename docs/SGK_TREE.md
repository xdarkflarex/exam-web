# Cây kiến thức theo sách giáo khoa

Học sinh thấy **một cây duy nhất**: lớp → chương → bài, theo đúng thứ tự trong sách. Câu
hỏi của ngân hàng gắn vào từng bài. Cây phân loại cũ (taxonomy) vẫn giữ nguyên để quản lý
ngân hàng, chỉ giáo viên và admin thấy.

- Màn học sinh: `/learn`. Màn quản trị: `/admin/knowledge-links` ("Cây SGK và câu hỏi").
- Database: `supabase/migrations/20261224_sgk_knowledge_tree.sql`. Cách nạp: `RUNBOOK.md`
  mục 8sexvicies.

## Nguồn của danh mục bài

Bộ sách được chọn là **Kết nối tri thức với cuộc sống**, suy ra từ tên và số thứ tự các
chương đã có sẵn trong database. Danh sách bài được viết theo hiểu biết chung về bộ sách,
**chưa đối chiếu với bản in**. Sai tên hoặc số bài thì sửa `sections.name` là đủ: liên kết
câu hỏi bám theo id, không theo tên.

Ngoài sách có thêm nhánh "Chuyên đề học tập Toán 12" và "Phụ lục. Kiến thức nền".

## Một câu vào bài bằng cách nào

1. Mỗi nhánh của cây cũ được nối sẵn với một bài, hoặc với một nhóm quy tắc
   (`sgk_taxonomy_map`, 147 dòng).
2. Nhánh cũ rộng hơn một bài thì đọc nội dung câu và đáp án để chọn bài
   (`sgk_content_rules`, 192 dòng, xét theo `priority`).
3. Câu chưa phân loại được xếp bằng nội dung, độ tin cậy tối đa 0,65. Câu ở nhánh mới chưa nối
   cũng vậy, trừ khi nhánh cha đã nối: khi đó câu theo nhánh cha.
4. Kết quả là một liên kết `primary` trong `question_knowledge_links`, `source` là
   `taxonomy_rule`. Dưới 0,7 là "cần xem lại".

Thêm câu, đổi phân loại hoặc sửa nội dung là câu tự xếp lại. **Liên kết chính do giáo viên
gắn tay không bao giờ bị quy tắc ghi đè.** Lỗi trong quy tắc chỉ sinh cảnh báo, không chặn
việc nhập câu.

Đổi quy tắc xong phải bấm "Gắn lại câu hỏi" ở `/admin/knowledge-links`: trigger chỉ chạy
cho câu được sửa.

## Độ chính xác đã đo

Trên bản chép ngân hàng ngày 2026-12-23 (4994 câu), chạy ở máy thử:

| Chỉ số | Kết quả |
|---|---|
| Có bài | 4991 câu |
| Cần xem lại | 85 câu |
| Chưa có bài | 3 câu |
| Đúng bài, đọc tay 120 câu ngẫu nhiên | 113 câu (94%); 7 câu còn lại sai hoặc còn tranh cãi |
| Câu mới, **chưa** phân loại (mô phỏng) | 75% xếp được; trong đó 85% đúng chương, 69% đúng bài |

Dòng cuối là lý do vẫn nên phân loại câu mới theo cây cũ: có phân loại thì xếp bài chính
xác hơn nhiều. Người đọc mẫu là AI, chưa phải giáo viên.

## Khung bài

Bài chưa có bài giảng là một dòng `theories` có id `outline-<section_id>`, chưa xuất bản và
không có nội dung. Học sinh thấy tên bài kèm "Chưa có bài giảng" và vẫn làm được bài tập
được giao. Nhập bài giảng bằng `npm run theories:import` thì nội dung vào đúng khung đó.
`theories:publish` bỏ qua khung trống.

## Toàn bộ cây và số câu

Số câu là số đo ngày 2026-12-23, không tự cập nhật; số hiện tại xem ở `/admin/knowledge-links`.


### Toán 10 — 36 bài, 1089 câu


**Chương I. Mệnh đề và tập hợp**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 1. Mệnh đề | có | 78 |
| Bài 2. Tập hợp và các phép toán trên tập hợp | có | 123 |
| Bài tập cuối chương I | chưa | 19 |

**Chương II. Bất phương trình và hệ bất phương trình bậc nhất hai ẩn**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 3. Bất phương trình bậc nhất hai ẩn | có | 50 |
| Bài 4. Hệ bất phương trình bậc nhất hai ẩn | có | 102 |
| Bài tập cuối chương II | chưa | 14 |

**Chương III. Hệ thức lượng trong tam giác**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 5. Giá trị lượng giác của một góc từ 0° đến 180° | chưa | 53 |
| Bài 6. Hệ thức lượng trong tam giác | chưa | 82 |
| Bài tập cuối chương III | chưa | 0 |

**Chương IV. Vectơ**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 7. Các khái niệm mở đầu | chưa | 6 |
| Bài 8. Tổng và hiệu của hai vectơ | chưa | 18 |
| Bài 9. Tích của một vectơ với một số | chưa | 11 |
| Bài 10. Vectơ trong mặt phẳng toạ độ | chưa | 40 |
| Bài 11. Tích vô hướng của hai vectơ | chưa | 7 |
| Bài tập cuối chương IV | chưa | 5 |

**Chương V. Các số đặc trưng của mẫu số liệu không ghép nhóm**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 12. Số gần đúng và sai số | chưa | 116 |
| Bài 13. Các số đặc trưng đo xu thế trung tâm | chưa | 69 |
| Bài 14. Các số đặc trưng đo độ phân tán | chưa | 66 |
| Bài tập cuối chương V | chưa | 49 |

**Chương VI. Hàm số, đồ thị và ứng dụng**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 15. Hàm số | chưa | 14 |
| Bài 16. Hàm số bậc hai | chưa | 21 |
| Bài 17. Dấu của tam thức bậc hai | chưa | 5 |
| Bài 18. Phương trình quy về phương trình bậc hai | chưa | 2 |
| Bài tập cuối chương VI | chưa | 1 |

**Chương VII. Phương pháp toạ độ trong mặt phẳng**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 19. Phương trình đường thẳng | chưa | 3 |
| Bài 20. Vị trí tương đối giữa hai đường thẳng. Góc và khoảng cách | chưa | 6 |
| Bài 21. Đường tròn trong mặt phẳng toạ độ | chưa | 6 |
| Bài 22. Ba đường conic | chưa | 2 |
| Bài tập cuối chương VII | chưa | 6 |

**Chương VIII. Đại số tổ hợp**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 23. Quy tắc đếm | chưa | 7 |
| Bài 24. Hoán vị, chỉnh hợp và tổ hợp | chưa | 32 |
| Bài 25. Nhị thức Newton | chưa | 1 |
| Bài tập cuối chương VIII | chưa | 0 |

**Chương IX. Tính xác suất theo định nghĩa cổ điển**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 26. Biến cố và định nghĩa cổ điển của xác suất | chưa | 4 |
| Bài 27. Thực hành tính xác suất theo định nghĩa cổ điển | chưa | 57 |
| Bài tập cuối chương IX | chưa | 14 |

### Toán 11 — 42 bài, 1505 câu


**Chương I. Hàm số lượng giác và phương trình lượng giác**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 1. Giá trị lượng giác của góc lượng giác | có | 135 |
| Bài 2. Công thức lượng giác | có | 66 |
| Bài 3. Hàm số lượng giác | có | 106 |
| Bài 4. Phương trình lượng giác cơ bản | có | 121 |
| Bài tập cuối chương I | chưa | 39 |

**Chương II. Dãy số. Cấp số cộng và cấp số nhân**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 5. Dãy số | có | 74 |
| Bài 6. Cấp số cộng | có | 150 |
| Bài 7. Cấp số nhân | có | 138 |
| Bài tập cuối chương II | có | 0 |

**Chương III. Các số đặc trưng đo xu thế trung tâm của mẫu số liệu ghép nhóm**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 8. Mẫu số liệu ghép nhóm | chưa | 30 |
| Bài 9. Các số đặc trưng đo xu thế trung tâm | chưa | 110 |
| Bài tập cuối chương III | chưa | 9 |

**Chương IV. Quan hệ song song trong không gian**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 10. Đường thẳng và mặt phẳng trong không gian | chưa | 22 |
| Bài 11. Hai đường thẳng song song | chưa | 20 |
| Bài 12. Đường thẳng và mặt phẳng song song | chưa | 26 |
| Bài 13. Hai mặt phẳng song song | chưa | 28 |
| Bài 14. Phép chiếu song song | chưa | 11 |
| Bài tập cuối chương IV | chưa | 5 |

**Chương V. Giới hạn. Hàm số liên tục**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 15. Giới hạn của dãy số | chưa | 18 |
| Bài 16. Giới hạn của hàm số | chưa | 19 |
| Bài 17. Hàm số liên tục | chưa | 19 |
| Bài tập cuối chương V | chưa | 6 |

**Chương VI. Hàm số mũ và hàm số lôgarit**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 18. Luỹ thừa với số mũ thực | chưa | 2 |
| Bài 19. Lôgarit | chưa | 19 |
| Bài 20. Hàm số mũ và hàm số lôgarit | chưa | 18 |
| Bài 21. Phương trình, bất phương trình mũ và lôgarit | chưa | 61 |
| Bài tập cuối chương VI | chưa | 13 |

**Chương VII. Quan hệ vuông góc trong không gian**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 22. Hai đường thẳng vuông góc | chưa | 11 |
| Bài 23. Đường thẳng vuông góc với mặt phẳng | chưa | 10 |
| Bài 24. Phép chiếu vuông góc. Góc giữa đường thẳng và mặt phẳng | chưa | 16 |
| Bài 25. Hai mặt phẳng vuông góc | chưa | 31 |
| Bài 26. Khoảng cách | chưa | 63 |
| Bài 27. Thể tích | chưa | 82 |
| Bài tập cuối chương VII | chưa | 5 |

**Chương VIII. Các quy tắc tính xác suất**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 28. Biến cố hợp, biến cố giao, biến cố độc lập | chưa | 0 |
| Bài 29. Công thức cộng xác suất | chưa | 2 |
| Bài 30. Công thức nhân xác suất cho hai biến cố độc lập | chưa | 10 |
| Bài tập cuối chương VIII | chưa | 5 |

**Chương IX. Đạo hàm**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 31. Định nghĩa và ý nghĩa của đạo hàm | chưa | 2 |
| Bài 32. Các quy tắc tính đạo hàm | chưa | 3 |
| Bài 33. Đạo hàm cấp hai | chưa | 0 |
| Bài tập cuối chương IX | chưa | 0 |

### Toán 12 — 33 bài, 2397 câu


**Chương I. Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 1. Tính đơn điệu của hàm số | có | 178 |
| Bài 1. Cực trị của hàm số | có | 110 |
| Bài 2. Giá trị lớn nhất và giá trị nhỏ nhất của hàm số | có | 111 |
| Bài 3. Đường tiệm cận của đồ thị hàm số | có | 146 |
| Bài 4. Khảo sát sự biến thiên và vẽ đồ thị của hàm số | có | 157 |
| Bài 5. Ứng dụng đạo hàm để giải quyết một số vấn đề liên quan đến thực tiễn | có | 224 |
| Bài tập cuối chương I | chưa | 74 |

**Chương II. Vectơ và hệ trục toạ độ trong không gian**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 6. Vectơ trong không gian | có | 102 |
| Bài 7. Hệ trục toạ độ trong không gian | có | 105 |
| Bài 8. Biểu thức toạ độ của các phép toán vectơ | có | 185 |
| Bài tập cuối chương II | có | 26 |

**Chương III. Các số đặc trưng đo mức độ phân tán của mẫu số liệu ghép nhóm**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 9. Khoảng biến thiên và khoảng tứ phân vị | có | 86 |
| Bài 10. Phương sai và độ lệch chuẩn | có | 54 |
| Bài tập cuối chương III | có | 18 |

**Chương IV. Nguyên hàm và tích phân**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 11. Nguyên hàm | chưa | 193 |
| Bài 12. Tích phân | chưa | 163 |
| Bài 13. Ứng dụng hình học của tích phân | chưa | 119 |
| Bài tập cuối chương IV | chưa | 3 |

**Chương V. Phương pháp toạ độ trong không gian**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 14. Phương trình mặt phẳng | chưa | 84 |
| Bài 15. Phương trình đường thẳng trong không gian | chưa | 55 |
| Bài 16. Công thức tính góc trong không gian | chưa | 16 |
| Bài 17. Phương trình mặt cầu | chưa | 50 |
| Bài tập cuối chương V | chưa | 46 |

**Chương VI. Xác suất có điều kiện**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Bài 18. Xác suất có điều kiện | chưa | 10 |
| Bài 19. Công thức xác suất toàn phần và công thức Bayes | chưa | 15 |
| Bài tập cuối chương VI | chưa | 41 |

**Chuyên đề học tập Toán 12**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Chuyên đề 1. Biến ngẫu nhiên rời rạc. Các số đặc trưng của biến ngẫu nhiên rời rạc | chưa | 6 |
| Chuyên đề 2. Ứng dụng toán học để giải quyết một số bài toán tối ưu | chưa | 3 |
| Chuyên đề 3. Ứng dụng toán học trong một số vấn đề liên quan đến tài chính | chưa | 17 |

**Phụ lục. Kiến thức nền**

| Bài | Bài giảng | Số câu |
|---|---|---|
| Hình học THCS cần nhớ | có | 0 |
| Hệ thức lượng, hệ phương trình và tối ưu lớp 10 | có | 0 |
| Ba đường conic lớp 10 | có | 0 |
| Ôn tập đạo hàm | có | 0 |
