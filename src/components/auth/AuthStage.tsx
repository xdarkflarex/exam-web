/**
 * Khung của trang đăng nhập và bước nhập mã: bảng xanh mang tiêu đề, giấy mang
 * biểu mẫu. Màn rộng thì hai mặt cạnh nhau; điện thoại thì bảng thu lại thành dải
 * tiêu đề ở trên, không vẽ hình, để ô nhập nằm ngay trong tầm mắt.
 *
 * Hình là hàm bậc hai và tiếp tuyến tại một điểm, vẽ bằng nét phấn có sẵn
 * (`.chalk-stroke`): vẽ ra một lần rồi đứng yên.
 */

import type { ReactNode } from 'react'
import MinhMathLogo from '@/components/MinhMathLogo'

interface AuthStageProps {
  title: string
  lead: ReactNode
  children: ReactNode
}

function TangentFigure() {
  return (
    <svg viewBox="0 0 420 300" fill="none" className="h-auto w-full" aria-hidden="true">
      <g stroke="var(--mm-chalk-dim)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M24 236H396M386 230L396 236L386 242" />
        <path d="M108 284V20M102 30L108 20L114 30" />
        <path d="M266 230V242M102 109H114" />
        <path d="M266 230V109H114" strokeDasharray="4 6" />
      </g>
      <path className="chalk-stroke" pathLength="100" style={{ stroke: 'var(--mm-chalk-teal)' }} d="M52 223Q188 -117 324 223" />
      <path className="chalk-stroke" pathLength="100" style={{ animationDelay: '0.9s' }} d="M205 21.5L346 223.7" />
      <circle cx="266" cy="109" r="6" fill="var(--mm-board)" stroke="var(--mm-chalk-yellow)" strokeWidth="2.5" />
      <g fill="var(--mm-chalk)" fontSize="17" fontStyle="italic" fontFamily="ui-serif, Georgia, serif">
        <text x="392" y="262">x</text>
        <text x="86" y="30">y</text>
        <text x="88" y="256">O</text>
        <text x="280" y="104">M</text>
      </g>
    </svg>
  )
}

export default function AuthStage({ title, lead, children }: AuthStageProps) {
  return (
    <main className="paper-grid flex min-h-dvh items-center justify-center p-3 sm:p-6">
      <div className="grid w-full max-w-md overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--background-card)] shadow-xl lg:max-w-5xl lg:grid-cols-2">
        <header className="board ruler-edge flex flex-col gap-4 px-6 pb-6 pt-8 shadow-none! sm:px-8 lg:justify-between lg:gap-8 lg:p-10 lg:pt-12">
          <div className="flex items-center gap-4 lg:block">
            <MinhMathLogo size={48} />
            <div className="min-w-0 lg:mt-8">
              <h1 className="font-baloo text-2xl font-bold leading-tight sm:text-3xl lg:text-4xl">{title}</h1>
              <p className="chalk-dim mt-1 text-sm leading-relaxed lg:mt-3 lg:text-base">{lead}</p>
            </div>
          </div>
          <div className="hidden lg:block">
            <TangentFigure />
          </div>
        </header>
        <div className="flex min-w-0 flex-col justify-center p-6 sm:p-8 lg:p-10">{children}</div>
      </div>
    </main>
  )
}
