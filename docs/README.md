# Bộ tài liệu chuẩn

Bộ này thay thế các wiki/checklist/plan cũ. Mục tiêu là một nguồn sự thật nhỏ, có chủ sở hữu rõ và đủ để người hoặc AI tìm đúng code trước khi sửa.

**Mở phiên làm việc mới thì bắt đầu ở [`VIEC_DANG_MO.md`](VIEC_DANG_MO.md)**: **phần A** là việc còn phải làm, **phần B** là việc chờ chủ dự án quyết, **phần C** là hồ sơ việc đã xong. Làm xong một việc thì chuyển mục đó xuống phần C — đừng xoá, vì phần lớn bài học nằm trong các mục đã xong. Kiến thức dùng lại được thì chuyển hẳn sang `RUNBOOK.md` hoặc `AGENTS.md` rồi để lại con trỏ.

**Số đo trong tài liệu không tự cập nhật và đã từng sai hàng loạt** (xem `AGENTS.md` mục 3). Trước khi dựa vào một con số hay một dòng trạng thái migration, kiểm lại trên hệ thống đang chạy — cách kiểm ở `RUNBOOK.md` mục 0.

## Thứ tự đọc

1. [`../README.md`](../README.md): mục tiêu và chạy nhanh.
2. [`../AGENTS.md`](../AGENTS.md): rào chắn bắt buộc.
3. [`PROJECT_MAP.md`](PROJECT_MAP.md): route, module và luồng dữ liệu.
4. Tài liệu đúng miền:
   - [`FEATURES.md`](FEATURES.md)
   - [`DATA_MODEL.md`](DATA_MODEL.md)
   - [`SCORING.md`](SCORING.md): thang điểm Bộ GD&ĐT, bậc thang Đúng/Sai, quy đổi thang 10. **Đọc trước khi chạm bất cứ đường tính điểm nào**
   - [`ESSAY_GRADING.md`](ESSAY_GRADING.md) cho pilot tự luận simulation, copy/paste AI và giáo viên duyệt
   - [`CLASSIFICATION_RULES.md`](CLASSIFICATION_RULES.md): bộ luật phân loại câu hỏi dùng chung cho `exam-web` và `question-bank`, kèm thang lớp suy ra từ kiến thức. **Đọc trước khi chạm lớp luật hoặc chạy phân loại hàng loạt**
   - [`SGK_TREE.md`](SGK_TREE.md): cây kiến thức theo sách giáo khoa, cách câu hỏi được gắn vào bài, số câu từng bài
   - [`DUPLICATE_SCAN_PLAN.md`](DUPLICATE_SCAN_PLAN.md): số đo câu trùng và thiết kế hệ thống quét định kỳ (xong thư viện, chưa có màn duyệt)
   - [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md)
   - [`DESIGN_TODO.md`](DESIGN_TODO.md): việc design còn lại, có số đo tương phản và 4 bất biến theme không được phá
   - [`STUDENT_SKILL_TREE_REDESIGN.md`](STUDENT_SKILL_TREE_REDESIGN.md): kế hoạch thiết kế lại cây kỹ năng và trang học sinh (chưa thi công)
5. [`RUNBOOK.md`](RUNBOOK.md): setup/verify/deploy.
6. [`SECURITY_AND_AUDIT.md`](SECURITY_AND_AUDIT.md): baseline và backlog rủi ro.

## Quy ước duy trì

- Route, role, mode, bảng, biến môi trường hoặc command đổi thì cập nhật tài liệu trong cùng PR/commit.
- Phát hiện tạm thời đi vào `SECURITY_AND_AUDIT.md`, không tạo thêm file audit có ngày ở root.
- Không commit graph/vector/context pack. Chỉ commit `ai/project.manifest.json`; output nằm trong `.ai-cache/`.
- Mỗi tuyên bố runtime phải ghi rõ là đã test live, kiểm tra tĩnh hay chỉ là giả định.
- Xóa thông tin đã lỗi thời thay vì thêm đoạn “update” chồng lên nội dung cũ.

## Chủ sở hữu theo thay đổi

| Thay đổi | Tài liệu phải xem lại |
|---|---|
| Route/layout/middleware | `PROJECT_MAP.md`, `FEATURES.md` |
| Bảng/view/RPC/RLS/migration | `DATA_MODEL.md`, `SECURITY_AND_AUDIT.md` |
| Trọng số câu, hàm chấm, quy đổi điểm | `SCORING.md`, `DATA_MODEL.md`, `RUNBOOK.md` |
| Câu tự luận/rubric/AI hỗ trợ | `ESSAY_GRADING.md`, `SCORING.md`, `DATA_MODEL.md`, `SECURITY_AND_AUDIT.md` |
| Lớp luật phân loại, cây taxonomy, thang lớp | `CLASSIFICATION_RULES.md`, `SGK_TREE.md`, `DATA_MODEL.md` |
| Env/build/deploy/MCP | `RUNBOOK.md`, `.env.example` |
| UI token/component/UX | `DESIGN_SYSTEM.md` |
| Sửa giao diện sáng/tối, tương phản | `DESIGN_TODO.md` (việc còn lại) + `DESIGN_SYSTEM.md` (quy tắc) |
| Quy tắc AI/index | `AGENTS.md`, `ai/project.manifest.json` |
