'use client'

/** Trang công cụ "Bấm máy tính": máy ảo to ở giữa, kèm vài dòng cách dùng. */

import Fx580 from './Fx580'

export default function CalculatorPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center gap-6 px-4 py-6 lg:flex-row lg:items-start lg:justify-center">
      <Fx580 autoFocus />
      <div className="max-w-sm space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        <h1 className="text-lg font-semibold text-slate-800 dark:text-slate-100">Máy tính cầm tay ảo</h1>
        <p>Bấm như máy fx-580VN X: cùng vị trí phím, cùng SHIFT (chữ vàng) và ALPHA (chữ đỏ), đủ 12 chế độ trong MENU.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Đang làm đề: bấm nút <b>Máy tính</b> ở góc màn hình để rút máy ra, kéo đi đâu cũng được.</li>
          <li>Gõ được bằng bàn phím: số, + − * /, ( ), Enter là =, Backspace là DEL, Esc là AC, mũi tên để di chuyển.</li>
          <li>Biến nhớ, cài đặt và chế độ được giữ lại trên trình duyệt này.</li>
        </ul>
        <p className="text-xs text-slate-500">Đây là máy mô phỏng để luyện bấm, không phải sản phẩm của hãng. Kết quả tính bằng số thực rồi nhận dạng lại phân số, căn, π nên đôi khi khác cách hiện của máy thật.</p>
      </div>
    </div>
  )
}
