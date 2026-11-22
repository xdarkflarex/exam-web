/**
 * Bước 1 — chọn lớp. Nhóm radio thật (`input type="radio"` cùng `name`): bàn
 * phím đi bằng phím mũi tên, trình đọc màn hình đọc "1 trên 5, đã chọn".
 *
 * Vòng focus ghi thẳng teal-700 / teal-400 thay vì `ring-teal-500`: khối sửa
 * tương phản trong `globals.css` chỉ phủ bốn biến thể của `ring-teal-500`, và
 * `has-[:focus-visible]:` trên nhãn là biến thể thứ năm.
 */

export interface ClassOption {
  /** Giá trị `?lop=`: id lớp, hoặc `tat-ca` / `chua-xep-lop`. */
  value: string
  label: string
  /** Số học sinh trong phạm vi này. */
  count: number
}

interface ClassPickerProps {
  options: readonly ClassOption[]
  value: string | null
  onChange: (value: string) => void
  labelledBy: string
}

export default function ClassPicker({ options, value, onChange, labelledBy }: ClassPickerProps) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const selected = option.value === value
        return (
          <label
            key={option.value}
            className={`inline-flex cursor-pointer items-baseline gap-2 rounded-xl border px-4 py-2 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-700 has-[:focus-visible]:ring-offset-2 dark:has-[:focus-visible]:ring-teal-400 dark:has-[:focus-visible]:ring-offset-slate-800 ${
              selected
                ? 'border-teal-700 bg-teal-700 text-white shadow-sm dark:border-teal-400 dark:bg-teal-400 dark:text-teal-950'
                : 'border-slate-300 bg-white text-slate-700 hover:border-teal-600 hover:bg-teal-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-teal-400 dark:hover:bg-slate-700'
            }`}
          >
            <input
              type="radio"
              name="practice-results-class"
              value={option.value}
              checked={selected}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            <span className="font-semibold">{option.label}</span>
            <span className={`text-xs ${selected ? 'text-white dark:text-teal-950' : 'text-slate-600 dark:text-slate-400'}`}>
              {option.count} em
            </span>
          </label>
        )
      })}
    </div>
  )
}
