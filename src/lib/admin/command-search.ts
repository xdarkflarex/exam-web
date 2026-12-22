/**
 * Tìm trong bảng lệnh quản trị. Thuần: không React, không DOM, có test.
 *
 * Gõ không dấu vẫn ra ("de thi" -> "Đề thi"), vì gõ nhanh thường bỏ dấu. Mọi từ
 * đã gõ đều phải khớp, thứ tự từ không quan trọng.
 */

export interface SearchableCommand {
  label: string
  /** Tên nhóm, tìm được nhưng xếp sau tên lệnh. */
  group: string
  keywords?: string
}

export function foldText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Khớp ở đầu một từ. "thi" khớp "đề thi" nhưng không khớp giữa từ "nghiệm". */
function startsWord(haystack: string, needle: string): boolean {
  return ` ${haystack.replace(/[()/,-]/g, ' ')}`.includes(` ${needle}`)
}

/** Điểm càng nhỏ càng khớp; `null` là không khớp. */
function rank(command: SearchableCommand, query: string, words: string[]): number | null {
  const label = foldText(command.label)
  const rest = foldText(`${command.group} ${command.keywords ?? ''}`)

  if (label === query) return 0
  if (label.startsWith(query)) return 1
  if (words.every((word) => startsWord(label, word))) return 2
  if (words.every((word) => startsWord(label, word) || startsWord(rest, word))) return 3
  if (words.every((word) => label.includes(word))) return 4
  return null
}

export function searchCommands<T extends SearchableCommand>(commands: readonly T[], rawQuery: string): T[] {
  const query = foldText(rawQuery)
  if (!query) return [...commands]
  const words = query.split(' ')

  return commands
    .map((command, index) => ({ command, index, score: rank(command, query, words) }))
    .filter((entry): entry is { command: T; index: number; score: number } => entry.score !== null)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map((entry) => entry.command)
}
