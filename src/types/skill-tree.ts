/**
 * Kiểu dùng chung cho cây tri thức.
 *
 * Đây là module thuần kiểu, không import gì từ React.
 */

import type { MasteryStatus } from '@/lib/analytics/knowledge-mastery'
import type { BlockType } from '@/types/theories'

/**
 * Một bài tiên quyết, kèm `id` để dòng "Nên học trước" bấm mở được bài đó.
 */
export interface SkillTreePrerequisite {
  id: string
  title: string
  /** Chuyên đề của bài tiên quyết — dùng để biết đây có phải quan hệ chéo chuyên đề. */
  group: string
  /**
   * Đã đủ vững chưa, theo `isMasteryAchieved`.
   *
   * `null` nghĩa là CHƯA CÓ BẰNG CHỨNG để kết luận (bài đó chưa được giao bài
   * tập nào). Cố ý tách khỏi `false` — nói "chưa đạt" khi chưa từng đo là dựng
   * ra một kết luận không có dữ liệu, đúng loại lỗi mà mục 2.1 mô tả.
   */
  met: boolean | null
}

export interface SkillTreeItem {
  id: string
  title: string
  /** Đã có bài giảng. `false` = khung bài trong sách, chưa mở đọc được. */
  published: boolean
  /** Id chương trong `categories`. Tên chương trùng nhau giữa ba lớp nên không làm khoá được. */
  chapterId: string
  /** Chương, ví dụ "Chương I. Ứng dụng đạo hàm". */
  group: string
  /**
   * LỚP, ví dụ "Toán 10". Lấy từ `topics` — tầng trên cùng của cây tri thức.
   *
   * Vì sao phải có riêng trường này chứ không gộp vào `group`: cả ba lớp đều có
   * "Chương 1", nên một danh sách chỉ hiện tên chương cho ra ba dòng "Chương 1"
   * khác nhau mà không cách nào phân biệt. Gộp vào `group` thì sửa được chỗ đó
   * nhưng mất khả năng lọc theo lớp, và nhãn chặng dài gấp đôi.
   *
   * `null` khi bài nằm ngoài ba nhánh lớp (các chuyên đề cũ trong `topics`).
   */
  grade: string | null
  answered: number
  total: number
  /** Số câu đã làm nhưng giáo viên chưa mở đáp án nên chưa tính năng lực. */
  pending: number
  /** Số bài tập chưa quá hạn. */
  openAssignments: number
  /** Hạn nộp gần nhất trong các bài tập còn mở. ISO string, `null` khi không có. */
  nextDeadline: string | null
  /** Assignment ứng với `nextDeadline`, để nút "Làm bài" trỏ đúng chỗ. */
  nextAssignmentId: string | null
  /** Mức năng lực dựa trên ĐỘ CHÍNH XÁC. `no_data` khi chưa có câu nào được chấm. */
  mastery: MasteryStatus
  /** Độ chính xác 0-100, `null` khi chưa có bằng chứng đã chấm. */
  accuracy: number | null
  /** Bài tiên quyết. Khóa mềm: vẫn vào được, chỉ để nhắc thứ tự nên học. */
  prerequisites: SkillTreePrerequisite[]
}

export interface SkillTreeLink {
  source: string
  target: string
  relation: 'prerequisite' | 'related' | 'extension'
}

export interface SkillTreeBlock {
  id: string
  theory_id: string
  block_type: BlockType
  title?: string | null
  order_index: number
}

export interface SkillTreeBlockLink {
  source: string
  target: string
  relation: SkillTreeLink['relation']
}

