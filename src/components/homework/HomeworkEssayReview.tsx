import { CheckCircle2, Clock3, MessageSquareText } from 'lucide-react'
import EssayAnswerImages from '@/components/EssayAnswerImages'
import { formatPoints, type HomeworkEssayGradingStatus } from '@/lib/homework/essay'

/**
 * Câu tự luận sau khi nộp, phía học sinh: bài đã nộp, điểm và lời phê.
 *
 * Lời giải mẫu không nằm ở đây. Người gọi hiện nó bằng `SolutionPanel` khi RPC đã
 * mở (`allow_review`); điểm và lời phê thì luôn hiện.
 */
export default function HomeworkEssayReview({
  attemptId,
  questionId,
  text,
  gradingStatus,
  score,
  maxScore,
  feedback,
}: {
  attemptId: string
  questionId: string
  text: string | null
  gradingStatus: HomeworkEssayGradingStatus | null
  score: number | null
  maxScore: number | null
  feedback: string | null
}) {
  const graded = gradingStatus === 'graded' && score !== null
  return (
    <div className="space-y-4">
      {graded ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
          <p className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            Điểm câu này: {formatPoints(score)}
            {maxScore !== null && `/${formatPoints(maxScore)}`}
          </p>
          {feedback && (
            <div className="mt-3 border-t border-emerald-200 pt-3 dark:border-emerald-900">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
                <MessageSquareText className="h-4 w-4" aria-hidden="true" /> Nhận xét của giáo viên
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700 dark:text-slate-200">{feedback}</p>
            </div>
          )}
        </div>
      ) : (
        <p className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <Clock3 className="h-5 w-5 shrink-0" aria-hidden="true" /> Đã nộp, đang chờ giáo viên chấm
        </p>
      )}

      <EssayAnswerImages attemptId={attemptId} questionId={questionId} source="homework" label="Ảnh bài làm" />
      {text?.trim() && (
        <div>
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Phần gõ chữ</p>
          <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-sm text-slate-800 dark:bg-slate-900/40 dark:text-slate-200">
            {text}
          </p>
        </div>
      )}
    </div>
  )
}
