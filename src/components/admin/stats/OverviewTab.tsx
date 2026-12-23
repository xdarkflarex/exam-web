'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, BookOpenCheck, ClipboardList, FileWarning, ListChecks, MoonStar, PenLine, type LucideIcon } from 'lucide-react'
import MathContent from '@/components/MathContent'
import PulseChart from '@/components/fragma/PulseChart'
import {
  MIN_QUESTION_STUDENTS,
  MIN_TOPIC_ANSWERS,
  formatScore,
  formatShare,
  type HardQuestionRow,
} from '@/lib/analytics/class-stats'
import { fetchQuestionContents } from '@/lib/analytics/class-stats-data'
import { EmptyNote, MeterList, Panel } from './StatsBits'
import type { StatsView } from './useClassStats'

export type StatsTab = 'overview' | 'students' | 'exams' | 'homework'

const PERIOD_TITLE = { '7d': '7 ngày qua', '30d': '30 ngày qua', '12w': '12 tuần qua', all: 'Từ trước tới nay' } as const
const WEAK_BELOW = 0.5
const TOPICS_SHOWN = 7

interface FocusItem {
  key: string
  icon: LucideIcon
  title: string
  detail: string
  action: { label: string; href: string } | { label: string; tab: StatsTab }
}

/** Những việc rút ra được từ số liệu, xếp theo mức cần làm trước. */
function focusItems(view: StatsView): FocusItem[] {
  const items: FocusItem[] = []
  if (view.pending.length > 0) {
    const essays = view.pending.reduce((sum, attempt) => sum + attempt.pendingEssays, 0)
    items.push({
      key: 'pending',
      icon: PenLine,
      title: `${view.pending.length} bài chờ duyệt tự luận`,
      detail: essays > 0 ? `${essays} câu, học sinh chưa thấy điểm tổng` : 'Học sinh chưa thấy điểm tổng',
      action: { label: 'Duyệt bài', tab: 'exams' },
    })
  }
  const homework = (view.homework ?? []).reduce((sum, row) => sum + row.awaitingGrading, 0)
  if (homework > 0) {
    items.push({
      key: 'homework',
      icon: ClipboardList,
      title: `${homework} bài tập tự luận chờ chấm`,
      detail: 'Học sinh đã nộp, chưa có điểm',
      action: { label: 'Chấm bài tập', tab: 'homework' },
    })
  }
  const support = view.studentRows.filter((row) => row.standing === 'needs_support')
  if (support.length > 0) {
    const names = support.slice(0, 3).map((row) => row.student.name).join(', ')
    items.push({
      key: 'support',
      icon: ListChecks,
      title: `${support.length} em cần hỗ trợ`,
      detail: support.length > 3 ? `${names} và ${support.length - 3} em khác` : names,
      action: { label: 'Xem từng em', tab: 'students' },
    })
  }
  if (view.summary.blank > 0) {
    const students = view.studentRows.filter((row) => row.blank > 0).length
    items.push({
      key: 'blank',
      icon: FileWarning,
      title: `${view.summary.blank} lượt nộp bỏ trắng`,
      detail: `${students} em nộp mà trả lời không quá 10% số câu`,
      action: { label: 'Xem theo đề', tab: 'exams' },
    })
  }
  const weakest = view.topics.find((topic) => topic.enough && topic.credit < WEAK_BELOW)
  if (weakest) {
    items.push({
      key: 'topic',
      icon: BookOpenCheck,
      title: `Yếu nhất: ${weakest.name}`,
      detail: `Đạt ${formatShare(weakest.credit)} trên ${weakest.answers} câu trả lời`,
      action: { label: 'Giao bài tập', href: '/admin/homework/create' },
    })
  }
  const inactive = view.studentRows.filter((row) => row.standing === 'inactive').length
  if (inactive > 0) {
    items.push({
      key: 'inactive',
      icon: MoonStar,
      title: `${inactive} em chưa nộp bài nào`,
      detail: 'Trong khoảng thời gian đang xem',
      action: { label: 'Xem danh sách', tab: 'students' },
    })
  }
  return items.slice(0, 5)
}

export default function OverviewTab({ view, onTab }: { view: StatsView; onTab: (tab: StatsTab) => void }) {
  const { summary, filters } = view
  const focus = focusItems(view)
  const [allTopics, setAllTopics] = useState(false)
  const topics = allTopics ? view.topics : view.topics.slice(0, TOPICS_SHOWN)

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <PulseChart
          tone="board"
          title="Nhịp làm bài"
          description={PERIOD_TITLE[filters.period]}
          unit="lượt nộp"
          total={{
            value: summary.submissions.toLocaleString('vi-VN'),
            caption: `Của ${summary.activeStudents} em. Chọn một cột để xem riêng khoảng đó.`,
          }}
          bars={view.buckets.map((bucket) => ({
            key: bucket.key,
            shortLabel: bucket.shortLabel,
            label: bucket.label,
            value: bucket.submissions,
            detail:
              bucket.submissions === 0
                ? undefined
                : [
                    `${bucket.students} em`,
                    filters.mode === 'all' ? `${bucket.simulation} thi thử, ${bucket.practice} ôn tập` : null,
                    bucket.blank > 0 ? `${bucket.blank} bỏ trắng` : null,
                    bucket.medianScore !== null ? `trung vị ${formatScore(bucket.medianScore)}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · '),
          }))}
          empty="Chưa có em nào nộp bài trong khoảng này. Thử chọn khoảng dài hơn."
        />

        <Panel title="Nên xem trước">
          {focus.length === 0 ? (
            <EmptyNote title="Chưa có việc nào nổi lên">Số liệu trong khoảng này không có gì cần xử lý ngay.</EmptyNote>
          ) : (
            <ul className="-my-1 divide-y divide-[var(--border)]">
              {focus.map((item) => {
                const Icon = item.icon
                const actionClass =
                  'mt-1.5 inline-flex min-h-8 items-center gap-1 rounded text-sm font-semibold text-[var(--accent)] hover:underline'
                return (
                  <li key={item.key} className="flex gap-3 py-3">
                    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="font-medium leading-snug text-[var(--foreground)]">{item.title}</p>
                      <p className="mt-0.5 text-sm text-[var(--foreground-secondary)]">{item.detail}</p>
                      {'href' in item.action ? (
                        <Link href={item.action.href} className={actionClass}>
                          {item.action.label}
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className={actionClass}
                          onClick={() => 'tab' in item.action && onTab(item.action.tab)}
                        >
                          {item.action.label}
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <PulseChart
          title="Phổ điểm"
          description="Mỗi cột là một khoảng điểm, thang 10"
          unit="lượt"
          maxLabels={10}
          total={{
            value: summary.scored.toLocaleString('vi-VN'),
            caption: summary.medianScore === null ? 'Có điểm cuối' : `Có điểm cuối, trung vị ${formatScore(summary.medianScore)}`,
          }}
          bars={view.bins.map((bin) => ({
            key: bin.key,
            shortLabel: bin.label,
            label: `Từ ${bin.label.replace('–', ' đến ')} điểm`,
            value: bin.count,
            detail: summary.scored > 0 ? `${Math.round((bin.count / summary.scored) * 100)}% số lượt` : undefined,
          }))}
          empty="Chưa có lượt nào có điểm cuối trong khoảng này."
        />
        <Panel title="Theo loại câu" note="Điểm đạt được trên điểm tối đa. Câu Đúng/Sai tính cả điểm từng ý.">
          {view.types.length === 0 ? (
            <EmptyNote title="Chưa có câu trả lời nào để tính" />
          ) : (
            <MeterList
              label="Mức đạt theo loại câu"
              items={view.types.map((row) => ({
                key: row.type,
                label: row.label,
                share: row.credit,
                meta: `${row.answers.toLocaleString('vi-VN')} câu trả lời, bỏ trống ${formatShare(row.skippedShare)}`,
              }))}
            />
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Theo chương" note="Chương yếu nhất ở trên cùng.">
          {topics.length === 0 ? (
            <EmptyNote title="Chưa có dữ liệu theo chương">
              Câu hỏi cần được phân loại vào chương ở trang Câu hỏi thì mới tính được.
            </EmptyNote>
          ) : (
            <>
              <MeterList
                label="Mức đạt theo chương"
                items={topics.map((topic) => ({
                  key: topic.topicId,
                  label: topic.name,
                  share: topic.credit,
                  weak: topic.enough && topic.credit < WEAK_BELOW,
                  meta: topic.enough
                    ? `${topic.answers} câu trả lời của ${topic.students} em`
                    : `Mới có ${topic.answers} câu trả lời, cần ${MIN_TOPIC_ANSWERS} để kết luận`,
                }))}
              />
              {view.topics.length > TOPICS_SHOWN && (
                <button
                  type="button"
                  onClick={() => setAllTopics((value) => !value)}
                  aria-expanded={allTopics}
                  className="mt-4 w-fit rounded text-sm font-semibold text-[var(--accent)] hover:underline"
                >
                  {allTopics ? 'Thu gọn' : `Xem cả ${view.topics.length} chương`}
                </button>
              )}
            </>
          )}
        </Panel>
        <HardQuestions rows={view.hardQuestions} />
      </div>
    </div>
  )
}

function HardQuestions({ rows }: { rows: readonly HardQuestionRow[] }) {
  const [contents, setContents] = useState<Map<string, string>>(new Map())
  const ids = rows.map((row) => row.questionId).join(',')

  useEffect(() => {
    if (!ids) return
    let cancelled = false
    fetchQuestionContents(ids.split(','))
      .then((result) => {
        if (!cancelled) setContents(result)
      })
      .catch(() => {
        // Thiếu đề bài thì vẫn còn đường dẫn mở câu hỏi, không cần chặn cả ô.
      })
    return () => {
      cancelled = true
    }
  }, [ids])

  return (
    <Panel title="Câu nên chữa chung" note="Câu nhiều em chưa đạt trọn điểm nhất, tính theo lần làm gần nhất của mỗi em.">
      {rows.length === 0 ? (
        <EmptyNote title="Chưa đủ dữ liệu để xếp hạng">
          Một câu cần ít nhất {MIN_QUESTION_STUDENTS} em làm thì mới xuất hiện ở đây.
        </EmptyNote>
      ) : (
        <ol className="-my-1 divide-y divide-[var(--border)]">
          {rows.map((row) => {
            const content = contents.get(row.questionId)
            return (
              <li key={row.questionId} className="py-3">
                <Link
                  href={`/admin/questions?question=${encodeURIComponent(row.questionId)}`}
                  className="group block rounded-lg"
                >
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-semibold text-[var(--foreground)] group-hover:text-[var(--accent)]">
                      {row.missed}/{row.students} em chưa đạt
                    </span>
                    <span className="shrink-0 text-[var(--foreground-secondary)]">
                      {row.typeLabel}, đạt {formatShare(row.credit)}
                    </span>
                  </span>
                  {/* Cao cố định hai dòng: đề bài về sau không đẩy danh sách. */}
                  <span className="mt-1 block h-12 overflow-hidden text-sm leading-6 text-[var(--foreground-secondary)]">
                    {content ? <MathContent content={content} /> : 'Mở câu hỏi để xem đề bài'}
                  </span>
                </Link>
              </li>
            )
          })}
        </ol>
      )}
    </Panel>
  )
}
