'use client'

/**
 * Bàn phím theo đúng bố cục fx-580VN X: vị trí, màu phím, nhãn SHIFT (vàng),
 * ALPHA (đỏ), Base-N / số phức (xanh, tím). Không có chữ hãng.
 */

import type { KeyId } from '@/lib/fx580/keys'

interface Face {
  id: KeyId
  main: React.ReactNode
  shift?: React.ReactNode
  alpha?: React.ReactNode
  /** Nhãn xanh: Base-N (DEC HEX…, chữ số A–F). */
  blue?: React.ReactNode
  /** Nhãn tím: số phức (∠, i). */
  purple?: React.ReactNode
  kind?: 'fn' | 'num' | 'blue' | 'round'
  title: string
}

const box = <span className="fx-box" />
const sup = (s: React.ReactNode) => <sup>{s}</sup>
const frac = (top: React.ReactNode = box, bottom: React.ReactNode = box, sm = false) => (
  <span className={`fx-kfrac ${sm ? 'sm' : ''}`}>
    {top}
    <span className="fx-kbar" />
    {bottom}
  </span>
)

const ROW_FN: Face[][] = [
  [
    { id: 'FRAC', main: frac(), shift: <>{box}{frac()}</>, alpha: '÷R', title: 'Phân số' },
    { id: 'SQRT', main: <>√{box}</>, shift: <>∛{box}</>, alpha: <>({box})</>, title: 'Căn bậc hai' },
    { id: 'SQ', main: <>𝑥{sup('2')}</>, shift: <>𝑥{sup('3')}</>, blue: 'DEC', title: 'Bình phương' },
    { id: 'POW', main: <>𝑥{sup(box)}</>, shift: <>{sup(box)}√{box}</>, blue: 'HEX', title: 'Luỹ thừa' },
    { id: 'LOG', main: <>log{box}{box}</>, shift: <>10{sup(box)}</>, blue: 'BIN', title: 'Logarit cơ số a' },
    { id: 'LN', main: 'ln', shift: <>𝑒{sup(box)}</>, blue: 'OCT', title: 'ln' },
  ],
  [
    { id: 'NEG', main: '(−)', shift: 'log', alpha: 'A', blue: 'A', title: 'Dấu âm' },
    { id: 'DMS', main: "°'\"", shift: 'FACT', alpha: 'B', blue: 'B', title: 'Độ phút giây' },
    { id: 'INV', main: <>𝑥{sup('−1')}</>, shift: <>𝑥!</>, alpha: 'C', blue: 'C', title: 'Nghịch đảo' },
    { id: 'SIN', main: 'sin', shift: <>sin{sup('−1')}</>, alpha: 'D', blue: 'D', title: 'sin' },
    { id: 'COS', main: 'cos', shift: <>cos{sup('−1')}</>, alpha: 'E', blue: 'E', title: 'cos' },
    { id: 'TAN', main: 'tan', shift: <>tan{sup('−1')}</>, alpha: 'F', blue: 'F', title: 'tan' },
  ],
  [
    { id: 'STO', main: 'STO', shift: 'RECALL', title: 'Lưu vào biến' },
    { id: 'ENG', main: 'ENG', shift: '←', purple: <>∠ <i>i</i></>, title: 'ENG' },
    { id: 'LPAR', main: '(', shift: 'Abs', alpha: '𝑥', title: 'Mở ngoặc' },
    { id: 'RPAR', main: ')', shift: ',', alpha: '𝑦', title: 'Đóng ngoặc' },
    { id: 'SD', main: 'S⇔D', shift: <>a{frac('b', 'c', true)}⇔{frac('d', 'c', true)}</>, alpha: '𝑧', title: 'Đổi dạng kết quả' },
    { id: 'MPLUS', main: 'M+', shift: 'M−', alpha: 'M', title: 'M+' },
  ],
]

const ROW_NUM: Face[][] = [
  [
    { id: '7', main: '7', shift: 'CONST', kind: 'num', title: '7' },
    { id: '8', main: '8', shift: 'CONV', kind: 'num', title: '8' },
    { id: '9', main: '9', shift: 'RESET', kind: 'num', title: '9' },
    { id: 'DEL', main: 'DEL', shift: 'INS', alpha: 'UNDO', kind: 'blue', title: 'Xoá' },
    { id: 'AC', main: 'AC', shift: 'OFF', kind: 'blue', title: 'Xoá hết' },
  ],
  [
    { id: '4', main: '4', kind: 'num', title: '4' },
    { id: '5', main: '5', kind: 'num', title: '5' },
    { id: '6', main: '6', kind: 'num', title: '6' },
    { id: 'MUL', main: '×', shift: 'nPr', alpha: 'GCD', kind: 'num', title: 'Nhân' },
    { id: 'DIV', main: '÷', shift: 'nCr', alpha: 'LCM', kind: 'num', title: 'Chia' },
  ],
  [
    { id: '1', main: '1', kind: 'num', title: '1' },
    { id: '2', main: '2', kind: 'num', title: '2' },
    { id: '3', main: '3', kind: 'num', title: '3' },
    { id: 'ADD', main: '+', shift: 'Pol', alpha: 'Int', kind: 'num', title: 'Cộng' },
    { id: 'SUB', main: '−', shift: 'Rec', alpha: 'Intg', kind: 'num', title: 'Trừ' },
  ],
  [
    { id: '0', main: '0', shift: 'Rnd', kind: 'num', title: '0' },
    { id: 'DOT', main: '•', shift: 'Ran#', alpha: 'RanInt', kind: 'num', title: 'Dấu chấm thập phân' },
    { id: 'EXP', main: <>×10{sup('𝑥')}</>, shift: 'π', alpha: '𝑒', kind: 'num', title: '×10 mũ' },
    { id: 'ANS', main: 'Ans', shift: '%', alpha: 'PreAns', kind: 'num', title: 'Ans' },
    { id: 'EQ', main: '=', shift: '≈', kind: 'num', title: 'Bằng' },
  ],
]

function Key({ f, onKey }: { f: Face; onKey: (k: KeyId) => void }) {
  return (
    <div className={`fx-key-cell ${f.kind ?? 'fn'}`}>
      <div className="fx-labels">
        <span className="fx-l-shift">{f.shift}</span>
        {f.purple && <span className="fx-l-purple">{f.purple}</span>}
        {f.alpha !== undefined && f.alpha !== '' && <span className={`fx-l-alpha ${f.blue && f.blue === f.alpha ? 'hex' : ''}`}>{f.alpha}</span>}
        {f.blue && f.blue !== f.alpha && <span className="fx-l-blue">{f.blue}</span>}
      </div>
      <button
        type="button"
        className={`fx-key ${f.kind ?? 'fn'}`}
        title={f.title}
        aria-label={f.title}
        onPointerDown={(e) => {
          e.preventDefault()
          onKey(f.id)
        }}
      >
        {f.main}
      </button>
    </div>
  )
}

export default function Keypad({ onKey }: { onKey: (k: KeyId) => void }) {
  const round = (id: KeyId, label: React.ReactNode, cls: string, title: string) => (
    <div className="fx-round-cell">
      <div className={`fx-labels ${cls}`}>{label}</div>
      <button type="button" className="fx-key round" title={title} aria-label={title} onPointerDown={(e) => (e.preventDefault(), onKey(id))} />
    </div>
  )
  const arrow = (id: KeyId, cls: string, title: string) => (
    <button type="button" className={`fx-dpad-btn ${cls}`} title={title} aria-label={title} onPointerDown={(e) => (e.preventDefault(), onKey(id))} />
  )
  return (
    <div className="fx-keypad">
      <div className="fx-top">
        {round('SHIFT', <span className="fx-l-shift">SHIFT</span>, '', 'SHIFT')}
        {round('ALPHA', <span className="fx-l-alpha">ALPHA</span>, '', 'ALPHA')}
        <div className="fx-dpad">
          {arrow('UP', 'up', 'Lên')}
          {arrow('LEFT', 'left', 'Trái')}
          {arrow('RIGHT', 'right', 'Phải')}
          {arrow('DOWN', 'down', 'Xuống')}
          <span className="fx-dpad-hub" />
        </div>
        {round('MENU', <><span className="fx-l-white">MENU</span> <span className="fx-l-shift">SETUP</span></>, '', 'MENU')}
        {round('ON', <span className="fx-l-white">ON</span>, '', 'ON')}
        <div className="fx-top-fn optn">
          <Key f={{ id: 'OPTN', main: 'OPTN', title: 'OPTN' }} onKey={onKey} />
        </div>
        <div className="fx-top-fn calc">
          <Key f={{ id: 'CALC', main: 'CALC', shift: 'SOLVE', alpha: '=', title: 'CALC' }} onKey={onKey} />
        </div>
        <div className="fx-top-fn integ">
          <Key f={{ id: 'INTEG', main: <>∫{box}</>, shift: <>d/d𝑥</>, alpha: ':', title: 'Tích phân' }} onKey={onKey} />
        </div>
        <div className="fx-top-fn xvar">
          <Key f={{ id: 'X', main: '𝑥', shift: <>Σ{box}</>, alpha: <>Π{box}</>, title: 'Biến x' }} onKey={onKey} />
        </div>
      </div>
      {ROW_FN.map((row, i) => (
        <div key={i} className="fx-row6">
          {row.map((f) => (
            <Key key={f.id} f={f} onKey={onKey} />
          ))}
        </div>
      ))}
      {ROW_NUM.map((row, i) => (
        <div key={i} className="fx-row5">
          {row.map((f) => (
            <Key key={f.id} f={f} onKey={onKey} />
          ))}
        </div>
      ))}
    </div>
  )
}
