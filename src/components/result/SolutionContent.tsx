'use client'

import { useMemo } from 'react'
import { BookOpen, CheckCircle2, Lightbulb } from 'lucide-react'
import MathContent from '@/components/MathContent'
import QuestionImage from '@/components/QuestionImage'
import { hasHtmlMarkup } from '@/lib/markdown/content-kind'
import { parseSolutionLayout, type SolutionBlock, type SolutionSection } from '@/lib/attempts/solutionLayout'

/*
  Lời giải trình bày theo phần. Quy ước nhìn:
    - Phân tích đề, lời giải: nhãn nhỏ viết hoa, chữ thường — phần đọc chính.
    - Kiến thức cần nhớ: khung viền trái, vì đó là thứ học sinh chép lại.
    - Kết luận: khung xanh lá, đứng riêng — học sinh xem lại thường chỉ tìm
      đúng dòng này.
    - Nhận xét / lưu ý: khung vàng nhạt, đứng cuối, đọc sau cùng.
    - Bước/ý: cột nhãn bên trái ("Bước 1", "a)"), nội dung bên phải, các bước
      thẳng hàng để mắt dò được thứ tự.
  Màu luôn đi kèm chữ (nhãn phần), không dùng màu một mình (DESIGN_SYSTEM.md).
*/

const TEXT = 'text-sm leading-relaxed text-slate-700 dark:text-slate-300'

function SectionLabel({ children }: { children: string }) {
  return (
    <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
      {children}
    </h4>
  )
}

function Blocks({ blocks }: { blocks: SolutionBlock[] }) {
  return (
    <div className="space-y-2.5">
      {blocks.map((block, i) =>
        block.kind === 'step' ? (
          <div key={i} className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex min-w-[2rem] shrink-0 justify-center whitespace-nowrap rounded-md bg-indigo-100 px-1.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
              {block.label}
            </span>
            <MathContent content={block.markdown} format="markdown" className={`min-w-0 flex-1 ${TEXT}`} />
          </div>
        ) : (
          <MathContent key={i} content={block.markdown} format="markdown" className={TEXT} />
        ),
      )}
    </div>
  )
}

function Section({ section }: { section: SolutionSection }) {
  switch (section.kind) {
    case 'intro':
      return <Blocks blocks={section.blocks} />
    case 'analysis':
    case 'solution':
      return (
        <section>
          <SectionLabel>{section.title}</SectionLabel>
          <Blocks blocks={section.blocks} />
        </section>
      )
    case 'knowledge':
      return (
        <section className="rounded-r-lg border-l-4 border-sky-400 bg-sky-50/70 px-3 py-2.5 dark:border-sky-500 dark:bg-sky-950/30">
          <SectionLabel>{section.title}</SectionLabel>
          <Blocks blocks={section.blocks} />
        </section>
      )
    case 'conclusion':
      return (
        <section className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 dark:border-emerald-800 dark:bg-emerald-950/30">
          <h4 className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            {section.title}
          </h4>
          <Blocks blocks={section.blocks} />
        </section>
      )
    case 'remark':
      return (
        <section className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5 dark:border-amber-800 dark:bg-amber-950/20">
          <h4 className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            {section.title}
          </h4>
          <Blocks blocks={section.blocks} />
        </section>
      )
  }
}

export default function SolutionContent({ solution }: { solution: string }) {
  const sections = useMemo(
    // HTML dán từ Word (hiện ngân hàng không có câu nào) thì không tách được
    // theo dòng: để `MathContent` tự đoán như trước.
    () => (hasHtmlMarkup(solution) ? null : parseSolutionLayout(solution)),
    [solution],
  )

  if (!sections) return <MathContent content={solution} className={TEXT} />

  return (
    <div className="space-y-4">
      {sections.map((section, i) => (
        <Section key={`${section.kind}-${i}`} section={section} />
      ))}
    </div>
  )
}

/**
 * Ô "Lời giải" hoàn chỉnh: thanh tiêu đề, hình minh hoạ (nếu có), rồi chữ theo
 * phần. Dùng chung cho trang kết quả và màn làm bài tập về nhà, để học sinh
 * gặp cùng một cách trình bày ở cả hai nơi.
 *
 * Hình đứng ĐẦU ô, trước chữ: lời giải dài năm phần, học sinh nhìn hình rồi
 * mới đọc, đọc tới đâu liếc lên hình tới đó. Nền trắng có viền thay cho nền
 * tím đặc: lời giải dài đọc trên nền đặc mỏi mắt, và các khung màu bên trong
 * (kết luận xanh, nhận xét vàng) cần nền trung tính mới phân biệt được.
 */
export function SolutionPanel({ solution, imageUrls = [] }: { solution: string | null; imageUrls?: string[] }) {
  if (!solution && imageUrls.length === 0) return null
  return (
    <section className="overflow-hidden rounded-xl border border-indigo-200 bg-white dark:border-indigo-900/60 dark:bg-slate-900/60">
      <h3 className="flex items-center gap-2 border-b border-indigo-100 bg-indigo-50/70 px-4 py-2 text-sm font-semibold text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-300">
        <BookOpen className="h-4 w-4" aria-hidden="true" />
        Lời giải
      </h3>
      <div className="space-y-4 px-4 py-3.5">
        {imageUrls.map((src, i) => (
          <QuestionImage
            key={src}
            src={src}
            alt={imageUrls.length > 1 ? `Hình minh hoạ lời giải ${i + 1}` : 'Hình minh hoạ lời giải'}
          />
        ))}
        {solution && <SolutionContent solution={solution} />}
      </div>
    </section>
  )
}
