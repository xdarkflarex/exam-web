'use client'

import { useMemo, useState, type KeyboardEvent } from 'react'
import { MathJax } from 'better-react-mathjax'
import { AlertCircle, ChevronLeft, ChevronRight, Minus, Plus, RotateCcw, SkipForward } from 'lucide-react'
import IntegralPlot from './IntegralPlot'
import ModeToggle, { type ToolMode } from './ModeToggle'
import PredictChoice from './PredictChoice'
import RichText from './RichText'
import { decimalTex, Frac } from '@/lib/tools/fraction'
import { parsePolynomial } from '@/lib/tools/function-analysis/parse'
import { Poly } from '@/lib/tools/function-analysis/poly'
import { analyzeArea, type AreaResult } from '@/lib/tools/integral/area'
import { riemann, RULE_LABEL, type RiemannRule } from '@/lib/tools/integral/riemann'
import { buildAreaSteps, piCoreTex, type AreaStep, type IntPrediction } from '@/lib/tools/integral/steps'

/**
 * Công cụ tích phân (Toán 12, chương 4), hai phần:
 *
 *  - DIỆN TÍCH · THỂ TÍCH: lời giải từng bước như bài tay — tìm nghiệm giữa hai cận,
 *    xét dấu từng khúc, bỏ dấu giá trị tuyệt đối, cộng; thể tích khối tròn xoay khi
 *    hình phẳng tựa trên trục Ox. Cận để trống thì lấy giao điểm. Chế độ Tự làm hỏi
 *    số nghiệm, dấu từng khúc, và cái bẫy "bỏ trị tuyệt đối có đúng không".
 *  - TỔNG RIEMANN: kéo n, xem các hình chữ nhật lấp dần hình phẳng và tổng tiến tới
 *    tích phân (nguyên tắc N3). Tự làm hỏi tổng lớn hơn hay nhỏ hơn tích phân.
 */

type Part = 'area' | 'riemann'

const ZERO = new Poly([])

const fieldClass =
  'w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-[15px] text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100'

const chipClass = (active: boolean) =>
  `rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
    active
      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-400 dark:bg-teal-950/40 dark:text-teal-200'
      : 'border-slate-300 text-slate-600 hover:border-teal-500 hover:text-teal-700 dark:border-slate-600 dark:text-slate-300 dark:hover:text-teal-300'
  }`

/** Phân số dài (tổng Riemann với n lớn) thì chỉ ghi số thập phân. */
function fracTex(f: Frac): string {
  const d = f.toDecimal(6)
  if (d.exact) return decimalTex(d.text)
  if (f.d <= BigInt(10000)) return `${f.toTex()} \\approx ${decimalTex(f.toDecimal(4).text)}`
  return `\\approx ${decimalTex(f.toDecimal(5).text)}`
}

export default function IntegralTool() {
  const [part, setPart] = useState<Part>('area')
  const [mode, setMode] = useState<ToolMode>('guided')

  return (
    <>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label="Phần" className="inline-flex self-start rounded-xl border border-slate-300 bg-[var(--background-card)] p-1 dark:border-slate-600">
          {(
            [
              ['area', 'Diện tích · Thể tích'],
              ['riemann', 'Tổng Riemann'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={part === id}
              onClick={() => setPart(id)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                part === id ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-600 hover:text-teal-700 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <ModeToggle mode={mode} onChange={setMode} />
      </div>
      {part === 'area' ? <AreaPart selfMode={mode === 'self'} key={`area-${mode}`} /> : <RiemannPart selfMode={mode === 'self'} key={`riemann-${mode}`} />}
    </>
  )
}

// ─── Diện tích · Thể tích ───────────────────────────────────────────────────

const AREA_EXAMPLES: { label: string; f: string; g: string; a: string; b: string }[] = [
  { label: 'Parabol và trục Ox', f: 'x^2 - 2x', g: '', a: '', b: '' },
  { label: 'Giữa hai đồ thị', f: 'x^2', g: 'x + 2', a: '', b: '' },
  { label: 'Đổi dấu trên đoạn', f: 'x^3 - x', g: '', a: '-1', b: '2' },
  { label: 'Cận là căn', f: 'x^2 - 2', g: '', a: '', b: '' },
  { label: 'Quãng đường v(t)', f: 't^2 - 4t + 3', g: '', a: '0', b: '3' },
]

type AreaOutcome =
  | { ok: false; error: string }
  | { ok: true; result: Extract<AreaResult, { ok: true }>; f: Poly; g: Poly; steps: AreaStep[]; key: string }

function runArea(fText: string, gText: string, aText: string, bText: string): AreaOutcome {
  const f = parsePolynomial(fText)
  if (!f.ok) return { ok: false, error: `f(x): ${f.error}` }
  const g = gText.trim() ? parsePolynomial(gText) : ({ ok: true, poly: ZERO } as const)
  if (!g.ok) return { ok: false, error: `g(x): ${g.error}` }
  const a = aText.trim() ? Frac.parse(aText) : null
  const b = bText.trim() ? Frac.parse(bText) : null
  if ((aText.trim() && !a) || (bText.trim() && !b)) return { ok: false, error: 'Cận phải là số, ví dụ −1, 0,5 hoặc 3/2.' }
  const result = analyzeArea({ f: f.poly, g: g.poly, a, b })
  if (!result.ok) return result
  return {
    ok: true,
    result,
    f: f.poly,
    g: g.poly,
    steps: buildAreaSteps(result, f.poly, g.poly),
    key: `${f.poly.toTex()}|${g.poly.toTex()}|${a?.toPlain() ?? ''}|${b?.toPlain() ?? ''}`,
  }
}

function AreaPart({ selfMode }: { selfMode: boolean }) {
  const [fText, setF] = useState(AREA_EXAMPLES[0].f)
  const [gText, setG] = useState(AREA_EXAMPLES[0].g)
  const [aText, setA] = useState(AREA_EXAMPLES[0].a)
  const [bText, setB] = useState(AREA_EXAMPLES[0].b)
  const [stepIndex, setStepIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>({})

  const outcome = useMemo(() => runArea(fText, gText, aText, bText), [fText, gText, aText, bText])
  const [lastGood, setLastGood] = useState<Extract<AreaOutcome, { ok: true }> | null>(null)
  if (outcome.ok && outcome.key !== lastGood?.key) setLastGood(outcome)
  const shown = outcome.ok ? outcome : lastGood

  const steps = shown?.steps ?? []
  const answerKey = (s: AreaStep, p: IntPrediction) => `${shown?.key}#${s.key}:${p.id}`
  const unanswered = (s: AreaStep) => s.predicts.filter((p) => !(answerKey(s, p) in answers))
  const firstPending = selfMode ? steps.findIndex((s) => unanswered(s).length > 0) : -1
  const reachable = (i: number) => firstPending === -1 || i <= firstPending
  const lastIndex = Math.max(0, steps.length - 1)
  const index = Math.min(stepIndex, lastIndex, firstPending === -1 ? lastIndex : firstPending)
  const step = steps[index]
  const pending = Boolean(selfMode && step && unanswered(step).length > 0)
  const stage = step ? (pending ? (step.preStage ?? step.stage) : step.stage) : null
  const predictAll = steps.flatMap((s) => s.predicts.map((p) => ({ s, p })))
  const predictRight = predictAll.filter(({ s, p }) => answers[answerKey(s, p)] === p.correct).length

  function load(ex: (typeof AREA_EXAMPLES)[number]) {
    setF(ex.f)
    setG(ex.g)
    setA(ex.a)
    setB(ex.b)
    setStepIndex(0)
  }

  function go(i: number) {
    const target = Math.max(0, Math.min(lastIndex, i))
    if (reachable(target)) setStepIndex(target)
  }

  function onKey(e: KeyboardEvent<HTMLElement>) {
    if ((e.target as HTMLElement).tagName === 'INPUT') return
    if (e.key === 'ArrowRight' && !pending) go(index + 1)
    if (e.key === 'ArrowLeft') go(index - 1)
  }

  const r = shown?.result
  const current = AREA_EXAMPLES.find((ex) => ex.f === fText && ex.g === gText && ex.a === aText && ex.b === bText)

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Ví dụ:</span>
        {AREA_EXAMPLES.map((ex) => (
          <button key={ex.label} type="button" onClick={() => load(ex)} aria-pressed={current === ex} className={chipClass(current === ex)}>
            {ex.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-start [&>*]:min-w-0">
        <section aria-labelledby="ia-input" className="bento-tile p-4 sm:p-5 lg:col-start-2 lg:row-start-1">
          <h2 id="ia-input" className="text-base font-semibold text-slate-800 dark:text-white">
            Hình phẳng giới hạn bởi
          </h2>
          <div className="mt-3 space-y-2">
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <span className="w-16 shrink-0 font-mono">y =</span>
              <input value={fText} onChange={(e) => setF(e.target.value)} placeholder="x^2 - 2x" aria-label="Hàm số f(x)" autoCapitalize="off" spellCheck={false} className={fieldClass} />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <span className="w-16 shrink-0 font-mono">y =</span>
              <input value={gText} onChange={(e) => setG(e.target.value)} placeholder="0 (trục Ox)" aria-label="Hàm số g(x), để trống là trục Ox" autoCapitalize="off" spellCheck={false} className={fieldClass} />
            </label>
            <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <span className="w-16 shrink-0 font-mono">x từ</span>
              <input value={aText} onChange={(e) => setA(e.target.value)} placeholder="chờ" aria-label="Cận dưới a" inputMode="decimal" className={`${fieldClass} w-24`} />
              <span className="font-mono">đến</span>
              <input value={bText} onChange={(e) => setB(e.target.value)} placeholder="chờ" aria-label="Cận trên b" inputMode="decimal" className={`${fieldClass} w-24`} />
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Để trống ô thứ hai nếu là trục Ox. Để trống hai cận nếu đề chỉ cho hai đồ thị — cận là giao điểm. Gõ được <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">t</code> thay cho x.
          </p>
          {!outcome.ok && (
            <p className="mt-2 flex items-start gap-1.5 text-sm text-rose-600 dark:text-rose-400" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {outcome.error}
            </p>
          )}
          {outcome.ok && r && (
            <MathJax dynamic key={`sum-${outcome.key}-${selfMode}`}>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-800/60">
                  <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Diện tích S</dt>
                  <dd className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {selfMode && index < lastIndex ? '?' : `$${r.area.toTex()}$`}
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-800/60">
                  <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Thể tích quay quanh Ox</dt>
                  <dd className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {!r.volume ? '—' : selfMode && index < lastIndex ? '?' : `$${piCoreTex(r.volume.value)}$`}
                  </dd>
                </div>
              </dl>
            </MathJax>
          )}
        </section>

        <section aria-label="Hình phẳng" className="bento-tile p-3 sm:p-4 lg:sticky lg:top-20 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          {shown && r && stage ? (
            <div className={outcome.ok ? '' : 'opacity-50'}>
              <IntegralPlot
                f={shown.f}
                g={shown.g.isZero() ? null : shown.g}
                region={{
                  lo: r.a.toNumber(),
                  hi: r.b.toNumber(),
                  segments: r.segments.map((s) => ({ from: s.from.toNumber(), to: s.to.toNumber(), sign: s.sign })),
                  showSigns: stage.signs,
                }}
                roots={stage.roots ? r.allRoots.map((x) => x.value.toNumber()) : []}
                riemann={null}
                labels={{ f: `y = ${shown.f.toInput()}`, g: shown.g.isZero() ? undefined : `y = ${shown.g.toInput()}` }}
                title={`Hình phẳng từ x = ${r.a.toPlain()} đến x = ${r.b.toPlain()}`}
              />
            </div>
          ) : (
            <div className="flex aspect-[4/3] items-center justify-center rounded-xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-slate-700">
              Nhập hàm số để vẽ hình phẳng.
            </div>
          )}
          {stage?.signs && (
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-slate-600 dark:text-slate-400">
              <li className="inline-flex items-center gap-1.5">
                <span className="h-3 w-4 rounded-sm bg-teal-500/40" aria-hidden="true" /> {shown?.g.isZero() ? 'đồ thị trên trục Ox' : 'f ≥ g'}
              </li>
              <li className="inline-flex items-center gap-1.5">
                <span className="h-3 w-4 rounded-sm bg-amber-500/45" aria-hidden="true" /> {shown?.g.isZero() ? 'đồ thị dưới trục Ox' : 'f < g'}
              </li>
            </ul>
          )}
        </section>

        {shown && step && (
          <section aria-labelledby="ia-steps" onKeyDown={onKey} className="bento-tile p-4 sm:p-5 lg:col-start-2 lg:row-start-2">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 id="ia-steps" className="text-base font-semibold text-slate-800 dark:text-white">
                Từng bước
              </h2>
              <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                Bước {index + 1}/{steps.length}
              </span>
            </div>
            <div className="mb-4 flex gap-1" role="group" aria-label="Chọn bước">
              {steps.map((s, i) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => go(i)}
                  disabled={!reachable(i)}
                  aria-label={s.title}
                  aria-current={i === index ? 'step' : undefined}
                  className={`h-2 flex-1 rounded-full bg-teal-600 transition-opacity dark:bg-teal-400 ${i <= index ? 'opacity-100' : 'opacity-25'} ${
                    i === index ? 'ring-2 ring-slate-400 ring-offset-1 dark:ring-offset-slate-800' : ''
                  }`}
                />
              ))}
            </div>

            <div aria-live="polite">
              <MathJax dynamic key={`st-${shown.key}-${selfMode}-${step.key}-${step.predicts.map((p) => answers[answerKey(step, p)] ?? '').join('|')}`}>
                <div className="border-l-4 border-teal-600 pl-3 dark:border-teal-400">
                  <h3 className="text-sm font-semibold text-slate-800 dark:text-white">{step.title}</h3>
                  {selfMode && step.predicts.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {step.predicts.map((p) => (
                        <PredictChoice
                          key={p.id}
                          kicker="Em tự làm"
                          question={p.question}
                          options={p.options}
                          correct={p.correct}
                          chosen={answers[answerKey(step, p)] ?? null}
                          explain={p.explain}
                          onChoose={(id) => setAnswers((a) => (answerKey(step, p) in a ? a : { ...a, [answerKey(step, p)]: id }))}
                        />
                      ))}
                    </div>
                  )}
                  {!pending && (
                    <div className="mt-2 space-y-1.5 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
                      {step.lines.map((line, i) => (
                        <p key={`${step.key}-${i}`}>
                          <RichText text={line} />
                        </p>
                      ))}
                    </div>
                  )}
                  {selfMode && index === lastIndex && predictAll.length > 0 && (
                    <p className="mt-3 rounded-xl bg-teal-50 px-3 py-2 text-sm font-medium text-teal-800 dark:bg-teal-950/40 dark:text-teal-200">
                      Em trả lời đúng <strong className="tabular-nums">{predictRight}/{predictAll.length}</strong> câu ngay lần đầu.
                    </p>
                  )}
                </div>
              </MathJax>
            </div>

            <StepButtons index={index} lastIndex={lastIndex} pending={pending} selfMode={selfMode} many={step.predicts.length > 1} go={go} />
          </section>
        )}
      </div>
    </>
  )
}

function StepButtons({
  index,
  lastIndex,
  pending,
  selfMode,
  many,
  go,
}: {
  index: number
  lastIndex: number
  pending: boolean
  selfMode: boolean
  many: boolean
  go: (i: number) => void
}) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => go(index - 1)}
        disabled={index === 0}
        className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Trước
      </button>
      {index < lastIndex ? (
        <>
          <button
            type="button"
            onClick={() => go(index + 1)}
            disabled={pending}
            className="btn-action inline-flex items-center gap-1 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-teal-500 dark:hover:bg-teal-400"
          >
            Bước tiếp
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          {pending ? (
            <span className="text-xs text-slate-500 dark:text-slate-400">{many ? 'Trả lời hết các câu để đi tiếp.' : 'Chọn một đáp án để đi tiếp.'}</span>
          ) : (
            !selfMode && (
              <button
                type="button"
                onClick={() => go(lastIndex)}
                className="ml-auto inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <SkipForward className="h-4 w-4" aria-hidden="true" />
                Xem kết quả
              </button>
            )
          )}
        </>
      ) : (
        <button
          type="button"
          onClick={() => go(0)}
          className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Xem lại từ đầu
        </button>
      )}
    </div>
  )
}

// ─── Tổng Riemann ───────────────────────────────────────────────────────────

const RIEMANN_EXAMPLES: { label: string; f: string; a: string; b: string }[] = [
  { label: 'y = x² trên [0; 2]', f: 'x^2', a: '0', b: '2' },
  { label: 'Có phần dưới trục', f: 'x^3 - 3x', a: '-1', b: '2' },
  { label: 'Parabol úp', f: '4 - x^2', a: '-2', b: '2' },
]

const TABLE_N = [4, 8, 16, 32, 64]

function RiemannPart({ selfMode }: { selfMode: boolean }) {
  const [fText, setF] = useState(RIEMANN_EXAMPLES[0].f)
  const [aText, setA] = useState(RIEMANN_EXAMPLES[0].a)
  const [bText, setB] = useState(RIEMANN_EXAMPLES[0].b)
  const [n, setN] = useState(4)
  const [rule, setRule] = useState<RiemannRule>('left')
  const [answers, setAnswers] = useState<Record<string, string>>({})

  const f = parsePolynomial(fText)
  const a = Frac.parse(aText)
  const b = Frac.parse(bText)
  const error = !f.ok ? f.error : !a || !b ? 'Nhập hai cận là số, ví dụ 0 và 2.' : a.cmp(b) >= 0 ? 'Cận dưới phải nhỏ hơn cận trên.' : null
  const res = !error && f.ok && a && b ? riemann(f.poly, a, b, n, rule) : null
  const key = `${fText}|${aText}|${bText}|${n}|${rule}`
  const answered = key in answers
  const reveal = !selfMode || answered
  const correct = res ? (res.error.sign() > 0 ? 'more' : res.error.sign() < 0 ? 'less' : 'equal') : 'equal'
  const current = RIEMANN_EXAMPLES.find((ex) => ex.f === fText && ex.a === aText && ex.b === bText)

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Ví dụ:</span>
        {RIEMANN_EXAMPLES.map((ex) => (
          <button
            key={ex.label}
            type="button"
            aria-pressed={current === ex}
            onClick={() => {
              setF(ex.f)
              setA(ex.a)
              setB(ex.b)
            }}
            className={chipClass(current === ex)}
          >
            {ex.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-start [&>*]:min-w-0">
        <section aria-labelledby="ir-in" className="bento-tile p-4 sm:p-5 lg:col-start-2 lg:row-start-1">
          <h2 id="ir-in" className="text-base font-semibold text-slate-800 dark:text-white">
            Hàm số và đoạn lấy tích phân
          </h2>
          <div className="mt-3 space-y-2">
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <span className="w-12 shrink-0 font-mono">y =</span>
              <input value={fText} onChange={(e) => setF(e.target.value)} aria-label="Hàm số f(x)" autoCapitalize="off" spellCheck={false} className={fieldClass} />
            </label>
            <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <span className="w-12 shrink-0 font-mono">từ</span>
              <input value={aText} onChange={(e) => setA(e.target.value)} aria-label="Cận dưới a" inputMode="decimal" className={`${fieldClass} w-24`} />
              <span className="font-mono">đến</span>
              <input value={bText} onChange={(e) => setB(e.target.value)} aria-label="Cận trên b" inputMode="decimal" className={`${fieldClass} w-24`} />
            </div>
          </div>

          <div className="mt-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Chiều cao mỗi hình chữ nhật lấy tại</p>
            <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Cách lấy chiều cao">
              {(Object.keys(RULE_LABEL) as RiemannRule[]).map((id) => (
                <button key={id} type="button" aria-pressed={rule === id} onClick={() => setRule(id)} className={chipClass(rule === id)}>
                  {RULE_LABEL[id]}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor="ir-n" className="text-sm text-slate-600 dark:text-slate-300">
              Số hình chữ nhật <strong className="tabular-nums text-slate-800 dark:text-slate-100">n = {n}</strong>
            </label>
            <div className="mt-1 flex items-center gap-2">
              <button type="button" onClick={() => setN((v) => Math.max(1, v - 1))} aria-label="Bớt một hình chữ nhật" className="rounded-lg border border-slate-300 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800">
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <input id="ir-n" type="range" min={1} max={100} value={n} onChange={(e) => setN(Number(e.target.value))} className="w-full accent-teal-600" />
              <button type="button" onClick={() => setN((v) => Math.min(100, v + 1))} aria-label="Thêm một hình chữ nhật" className="rounded-lg border border-slate-300 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800">
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          {error && (
            <p className="mt-3 flex items-start gap-1.5 text-sm text-rose-600 dark:text-rose-400" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
        </section>

        <section aria-label="Các hình chữ nhật" className="bento-tile p-3 sm:p-4 lg:sticky lg:top-20 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          {res && f.ok && a && b ? (
            <IntegralPlot
              f={f.poly}
              g={null}
              region={{ lo: a.toNumber(), hi: b.toNumber(), segments: [], showSigns: false }}
              roots={[]}
              riemann={{ samples: res.samples, dx: res.dx }}
              labels={{ f: `y = ${f.poly.toInput()}` }}
              title={`${n} hình chữ nhật trên đoạn từ ${a.toString()} đến ${b.toString()}`}
            />
          ) : (
            <div className="flex aspect-[4/3] items-center justify-center rounded-xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-slate-700">
              Nhập hàm số và hai cận.
            </div>
          )}
          <p className="mt-2 px-1 text-xs text-slate-500 dark:text-slate-400">Hình chữ nhật nằm dưới trục Ox (màu đỏ) được tính là số âm.</p>
        </section>

        {res && a && b && f.ok && (
          <section aria-labelledby="ir-res" className="bento-tile p-4 sm:p-5 lg:col-start-2 lg:row-start-2">
            <h2 id="ir-res" className="mb-3 text-base font-semibold text-slate-800 dark:text-white">
              Tổng các hình chữ nhật
            </h2>
            <MathJax dynamic key={`rm-${key}-${reveal}`}>
              {selfMode && (
                <PredictChoice
                  kicker="Em đoán trước"
                  question={`Với $n = ${n}$, tổng diện tích (có dấu) các hình chữ nhật so với $\\int_{${a.toTex()}}^{${b.toTex()}} f(x)\\,dx$ thế nào?`}
                  options={[
                    { id: 'more', label: 'Lớn hơn' },
                    { id: 'less', label: 'Nhỏ hơn' },
                    { id: 'equal', label: 'Bằng' },
                  ]}
                  correct={correct}
                  chosen={answers[key] ?? null}
                  explain={
                    correct === 'equal'
                      ? 'Trùng khít — hiếm, xảy ra khi phần thừa và phần thiếu bù nhau đúng.'
                      : `Nhìn hình: phần hình chữ nhật ${correct === 'more' ? 'thừa ra ngoài' : 'hụt so với'} hình phẳng nhiều hơn phần ngược lại.`
                  }
                  onChoose={(id) => setAnswers((s) => (key in s ? s : { ...s, [key]: id }))}
                />
              )}
              {reveal && (
                <div className="mt-2 space-y-1.5 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
                  <p>
                    <RichText text={`$\\Delta x = \\dfrac{b - a}{n} = \\dfrac{${b.toTex()} - ${a.sign() < 0 ? `(${a.toTex()})` : a.toTex()}}{${n}} = ${fracTex(res.dx)}$`} />
                  </p>
                  <p>
                    <RichText text={`$$S_{${n}} = \\Delta x \\cdot \\left[f(x_1^*) + f(x_2^*) + \\dots + f(x_{${n}}^*)\\right] = ${fracTex(res.sum)}$$`} />
                  </p>
                  <p>
                    <RichText
                      text={`$$\\int_{${a.toTex()}}^{${b.toTex()}} (${f.poly.toTex()}) \\, dx = \\left.\\left(${f.poly.antiderivative().toTex()}\\right)\\right|_{${a.toTex()}}^{${b.toTex()}} = ${fracTex(res.integral)}$$`}
                    />
                  </p>
                  <p>
                    <RichText text={`Chênh lệch $S_{${n}} - \\int = ${fracTex(res.error)}$. Kéo $n$ lớn lên để thấy chênh lệch dần về $0$.`} />
                  </p>
                </div>
              )}
            </MathJax>

            {reveal && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-center text-sm tabular-nums">
                  <caption className="mb-1 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                    Chênh lệch theo n ({RULE_LABEL[rule].toLowerCase()})
                  </caption>
                  <thead>
                    <tr className="text-xs text-slate-500 dark:text-slate-400">
                      <th className="pb-1 text-left font-medium">n</th>
                      {TABLE_N.map((m) => (
                        <th key={m} className="pb-1 font-medium">
                          {m}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-t border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200">
                      <th className="py-1.5 text-left text-xs font-medium">|Sₙ − ∫|</th>
                      {TABLE_N.map((m) => (
                        <td key={m} className="py-1.5">
                          {riemann(f.poly, a, b, m, rule).error.abs().toDecimal(4).text}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </>
  )
}
