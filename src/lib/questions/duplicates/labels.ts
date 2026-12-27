/** Tên gọi tiếng Việt của các loại cặp và các loại chỗ lệch, dùng chung cho màn duyệt và dòng lệnh. */

import type { DifferenceKind, DuplicateKind } from './rules.ts'

export const KIND_LABELS: Readonly<Record<DuplicateKind, { label: string; hint: string }>> = {
  lech_dap_an: { label: 'Lệch đáp án', hint: 'Cùng đề nhưng đáp án ghi khác nhau, có thể một bên sai' },
  trung: { label: 'Trùng', hint: 'Cùng đề, cùng phương án, cùng đáp án' },
  viet_khac: { label: 'Viết khác', hint: 'Cùng một bài, khác cách viết hoặc vài chỗ nhỏ' },
  nhin_hinh: { label: 'Phải nhìn hình', hint: 'Chữ giống nhau, máy không kết luận được hai hình' },
  mot_phan: { label: 'Trùng một phần', hint: 'Hai câu Đúng/Sai chung ít nhất nửa số ý' },
  khac_dang: { label: 'Khác dạng', hint: 'Cùng một bài ở hai dạng câu hỏi' },
}

export const DIFFERENCE_LABELS: Readonly<Record<DifferenceKind, string>> = {
  con_so: 'Con số',
  cong_thuc: 'Công thức',
  tu_ngu: 'Từ ngữ',
  phuong_an: 'Phương án',
  dap_an: 'Đáp án',
  hinh: 'Hình',
}
