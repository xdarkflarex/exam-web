/**
 * Các từ trong lời văn có thể làm đổi nghĩa câu hỏi.
 *
 * Danh sách dưới đây là TỪ ĐỆM, tức là những từ được phép khác nhau. Làm ngược
 * lại, liệt kê từ mang nghĩa, thì không bao giờ đủ: chẵn và lẻ, tăng và giảm, nam
 * và nữ, vào và ra. Từ nào không phải từ đệm thì coi như có thể đổi nghĩa.
 *
 * Thêm một từ vào đây là cho phép gộp hàng loạt hai câu khác nhau ở đúng từ đó.
 * Vì vậy "cùng", "lần lượt", "dưới", "ra", "không" cố ý không có mặt.
 */

import { canon, dropTrueFalseLead, plainWording, stripSource } from './canon.ts'
import { proseOf } from './math.ts'

const FILLER = new Set(
  (
    'ấy bên bằng bởi các cái cho chúng có của đã đang đây để đến đó được gì hãy hỏi khi là lại mà mỗi một ' +
    'nào này nếu nên nhau như những ở qua rằng sao sau sẽ ta tại theo thì trên trong từ và vào về vẽ vì với ' +
    'tính tìm xác định biết xét bao nhiêu đáp án kết quả đơn vị vecto'
  ).split(' ')
)

/** Theo thứ tự trong đề và đủ số lần xuất hiện. */
export function contentWords(content: string, type: string): string[] {
  const prose = canon(proseOf(stripSource(content)), { spelledNumbers: false }).toLowerCase()
  const wording = plainWording(type === 'true_false' ? dropTrueFalseLead(prose) : prose)
  return (wording.match(/\p{L}+/gu) ?? []).filter((word) => !FILLER.has(word))
}
