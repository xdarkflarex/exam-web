/**
 * Đưa mỗi phương án trắc nghiệm A, B, C, D xuống một dòng riêng.
 *
 * `\choice{…}{…}{…}{…}` trong LaTeX thành bốn dòng `**A.** …`, `**B.** …` liền nhau.
 * Markdown coi xuống dòng đơn là dấu cách, nên trên web cả bốn dính thành một đoạn.
 * Trình chuyển LaTeX có thêm hai dấu cách cuối dòng để ngắt cứng, nhưng bước dọn
 * khoảng trắng của nó xoá mất, và 19 bài trên database đã lưu bản không có ngắt.
 *
 * Sửa lúc hiển thị thì khỏi nhập lại bài. Chỉ đụng dòng nằm ngay trước phương án kế
 * tiếp: mọi xuống dòng đơn khác giữ nguyên, vì LaTeX hay ngắt dòng giữa câu.
 */

const OPTION = /^\*\*([A-D])\.\*\*(?=\s)/

export function breakChoiceLines(markdown: string): string {
  if (!markdown.includes('**B.**')) return markdown

  const lines = markdown.split('\n')
  for (let i = 1; i < lines.length; i++) {
    const previous = OPTION.exec(lines[i - 1])?.[1]
    const current = OPTION.exec(lines[i])?.[1]
    if (!previous || !current || current.charCodeAt(0) !== previous.charCodeAt(0) + 1) continue
    lines[i - 1] = `${lines[i - 1].trimEnd()}  `
  }
  return lines.join('\n')
}
