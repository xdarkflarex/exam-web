'use client'

import { useMemo } from 'react'
import { sgkLessonLabels, type SgkTreeRow } from '@/lib/theories/sgk-tree'

interface Props {
  tree: SgkTreeRow[]
  value: string
  onChange: (theoryId: string) => void
}

/** Ô chọn một bài SGK, gom theo lớp và chương. */
export default function LessonSelect({ tree, value, onChange }: Props) {
  const { chapters, labels } = useMemo(() => {
    const byChapter = new Map<string, { name: string; rows: SgkTreeRow[] }>()
    for (const row of tree) {
      const chapter = byChapter.get(row.category_id) || { name: `${row.topic_name}: ${row.category_name}`, rows: [] }
      chapter.rows.push(row)
      byChapter.set(row.category_id, chapter)
    }
    return { chapters: [...byChapter.entries()], labels: sgkLessonLabels(tree) }
  }, [tree])

  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-teal-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
    >
      {!value && <option value="">Chọn bài</option>}
      {chapters.map(([id, chapter]) => (
        <optgroup key={id} label={chapter.name}>
          {chapter.rows.map((row) => (
            <option key={row.theory_id} value={row.theory_id}>{labels.get(row.theory_id)}</option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}
