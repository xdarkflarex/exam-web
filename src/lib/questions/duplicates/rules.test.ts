import assert from 'node:assert/strict'
import { test } from 'node:test'

import { PARABOLA, VARIATION_TABLE, question } from '../../../../fixtures/question-duplicates/questions.ts'
import { featuresOf, type DuplicateQuestion } from './features.ts'
import { classifyPair, differencesBetween, type PairDifference } from './rules.ts'

/** Loại của cặp, tính cả hai chiều. */
function kindOf(a: DuplicateQuestion, b: DuplicateQuestion): string | null {
  const x = featuresOf(a)
  const y = featuresOf(b)
  const kind = classifyPair(x, y)?.kind ?? null
  assert.equal(classifyPair(y, x)?.kind ?? null, kind, 'đổi chỗ hai câu không được đổi kết quả')
  return kind
}

function differencesOf(a: DuplicateQuestion, b: DuplicateQuestion): PairDifference[] {
  const x = featuresOf(a)
  const y = featuresOf(b)
  const verdict = classifyPair(x, y)
  assert.ok(verdict, 'cặp này phải được báo')
  return differencesBetween(x, y, verdict.figure)
}

const edit = (id: string, from: string, to: string): DuplicateQuestion => {
  const original = question(id)
  const content = (original.content ?? '').replace(from, to)
  assert.notEqual(content, original.content, `"${from}" phải có trong câu mẫu`)
  return { ...original, id: `${id}-sua`, content }
}

const editAnswer = (id: string, from: string, to: string): DuplicateQuestion => {
  const original = question(id)
  const answers = (original.answers ?? []).map((answer) => ({
    ...answer,
    content: answer.content === from ? to : answer.content,
  }))
  assert.notDeepEqual(answers, original.answers, `"${from}" phải là một phương án`)
  return { ...original, id: `${id}-sua`, answers }
}

/** Chuyển dấu "đúng" sang phương án ở vị trí khác. */
const markCorrect = (id: string, index: number): DuplicateQuestion => ({
  ...question(id),
  id: `${id}-sua`,
  answers: (question(id).answers ?? []).map((answer, i) => ({ ...answer, is_correct: i === index })),
})

// ---------------------------------------------------------------------------
// Các loại
// ---------------------------------------------------------------------------

test('trung: khác nguồn đề, khác thứ tự phương án, khác kiểu gõ LaTeX', () => {
  const copy: DuplicateQuestion = {
    id: 'ban-sao',
    question_type: 'multiple_choice',
    content: String.raw`Câu 7. Cho hàm số \(y = \frac{2x - 1}{x + 3}\). Tiệm cận đứng của đồ thị hàm số đã cho có phương trình là:`,
    answers: [
      { content: 'C. $y = 2$.', is_correct: 0 },
      { content: 'A. $x = - 3$.', is_correct: 1 },
      { content: 'D. $y = - 3$.', is_correct: 0 },
      { content: 'B. $x = 3$.', is_correct: 0 },
    ],
  }
  assert.equal(kindOf(question('tn-tiem-can'), copy), 'trung')
  assert.deepEqual(differencesOf(question('tn-tiem-can'), copy), [])
})

test('viet_khac: lời văn viết lại hẳn, dữ kiện và đáp số y nguyên', () => {
  const rewritten = question('tl-loi-nhuan', {
    id: 'viet-lai',
    content:
      'Tiệm bánh nhà bạn Lan mỗi ngày bán được $50$ chiếc bánh nếu bán với giá $40$ nghìn đồng một chiếc. ' +
      'Cứ mỗi lần giảm giá bán $1$ nghìn đồng thì số bánh bán được tăng thêm $5$ chiếc. ' +
      'Chi phí làm ra mỗi chiếc bánh là $20$ nghìn đồng. Hỏi lợi nhuận lớn nhất mỗi ngày của tiệm bánh là bao nhiêu nghìn đồng?',
  })
  assert.equal(kindOf(question('tl-loi-nhuan'), rewritten), 'viet_khac')
})

test('viet_khac: cùng đề cùng đáp án, chỉ đổi phương án nhiễu', () => {
  const other = editAnswer('tn-phap-tuyen', String.raw`$\vec{n}=(3;2;1)$`, String.raw`$\vec{n}=(-3;2;1)$`)
  assert.equal(kindOf(question('tn-phap-tuyen'), other), 'viet_khac')
  assert.deepEqual(differencesOf(question('tn-phap-tuyen'), other), [
    { kind: 'phuong_an', a: [String.raw`$\vec{n}=(3;2;1)$`], b: [String.raw`$\vec{n}=(-3;2;1)$`] },
  ])
})

test('lech_dap_an: cùng đề mà đáp án ghi khác nhau, ở cả ba dạng câu', () => {
  assert.equal(kindOf(question('tn-tich-phan'), markCorrect('tn-tich-phan', 2)), 'lech_dap_an')
  assert.deepEqual(differencesOf(question('tn-tich-phan'), markCorrect('tn-tich-phan', 2)), [
    { kind: 'dap_an', a: ['$14$'], b: ['$8$'] },
  ])

  const shortAnswer = editAnswer('tl-vi-khuan', '9,83', '10,83')
  assert.equal(kindOf(question('tl-vi-khuan'), shortAnswer), 'lech_dap_an')

  const original = question('ds-lay-bi')
  const trueFalse = {
    ...original,
    id: 'ds-sua',
    answers: (original.answers ?? []).map((answer, i) => (i === 3 ? { ...answer, is_correct: true } : answer)),
  }
  const statement = String.raw`Xác suất để lấy được đúng hai viên bi xanh là $\dfrac{7}{11}$.`
  assert.equal(kindOf(original, trueFalse), 'lech_dap_an')
  assert.deepEqual(differencesOf(original, trueFalse), [
    { kind: 'dap_an', a: [`Sai: ${statement}`], b: [`Đúng: ${statement}`] },
  ])
})

test('đáp số làm tròn thô hơn ở một bên không phải là lệch đáp án', () => {
  assert.equal(kindOf(question('tl-vi-khuan'), editAnswer('tl-vi-khuan', '9,83', '9,8')), 'viet_khac')
  assert.equal(kindOf(question('tl-vi-khuan'), editAnswer('tl-vi-khuan', '9,83', '9,9')), 'lech_dap_an')
})

test('nhin_hinh: chữ và đáp án như nhau, hai hình vẽ khác mã', () => {
  const content = 'Đường cong trong hình vẽ bên là đồ thị của hàm số nào dưới đây?'
  const a = question('tn-menh-de', {
    id: 'hinh-a',
    content,
    tikz_code: PARABOLA,
    answers: ['$y=x^2-2x$', '$y=x^3-3x$', '$y=-x^2+2x$', '$y=x^4-2x^2$'].map((text, i) => ({ content: text, is_correct: i === 0 })),
  })
  const b = { ...a, id: 'hinh-b', tikz_code: PARABOLA.replace('scale=0.8', 'scale=1.5') }
  assert.equal(kindOf(a, b), 'nhin_hinh')
  assert.deepEqual(differencesOf(a, b), [{ kind: 'hinh', a: ['có hình'], b: ['có hình'] }])
  assert.equal(kindOf(a, { ...a, id: 'hinh-c' }), 'trung')
})

test('mot_phan: hai câu Đúng/Sai chung một nửa số ý', () => {
  const original = question('ds-hinh-chop')
  const half = {
    ...original,
    id: 'ds-mot-nua',
    answers: [
      ...(original.answers ?? []).slice(0, 2),
      { content: String.raw`Tam giác $SBC$ vuông tại $C$.`, is_correct: false },
      { content: String.raw`Đường thẳng $BD$ vuông góc với mặt phẳng $(SAC)$.`, is_correct: true },
    ],
  }
  assert.equal(kindOf(original, half), 'mot_phan')
})

test('khac_dang: cùng một bài ở dạng trắc nghiệm và dạng trả lời ngắn', () => {
  const choice = question('tl-khoang-cach', {
    id: 'khac-dang',
    question_type: 'multiple_choice',
    answers: ['$6$', '$2$', '$18$', '$3$'].map((content, i) => ({ content, is_correct: i === 0 })),
  })
  assert.equal(kindOf(question('tl-khoang-cach'), choice), 'khac_dang')
})

// ---------------------------------------------------------------------------
// Giống nhau mà KHÔNG trùng
// ---------------------------------------------------------------------------

test('đổi một từ hay một con số và đáp án đổi theo thì là câu khác', () => {
  const quartile = { ...edit('tn-tu-phan-vi', 'thứ nhất', 'thứ ba'), answers: markCorrect('tn-tu-phan-vi', 3).answers }
  assert.equal(kindOf(question('tn-tu-phan-vi'), quartile), null)

  const progression = { ...edit('tn-cap-so-cong', '$u_1=4$', '$u_1=7$'), answers: markCorrect('tn-cap-so-cong', 1).answers }
  assert.equal(kindOf(question('tn-cap-so-cong'), progression), null)
})

test('hỏi ngược nhau trên cùng một hàm số là hai câu', () => {
  const increasing = 'Hàm số $y=-x^3+3x^2+2$ đồng biến trên khoảng nào dưới đây?'
  const intervals = ['$(0;2)$', String.raw`$(-\infty;0)$`, String.raw`$(2;+\infty)$`, '$(1;3)$']
  const make = (id: string, content: string, right: number): DuplicateQuestion => ({
    id,
    question_type: 'multiple_choice',
    content,
    answers: intervals.map((text, i) => ({ content: text, is_correct: i === right })),
  })
  const decreasing = increasing.replace('đồng biến', 'nghịch biến')
  assert.equal(kindOf(make('a', increasing, 0), make('b', decreasing, 1)), null)
  assert.equal(kindOf(make('a', increasing, 0), make('b', decreasing, 0)), null)
})

test('chữ giống hệt nhưng bảng biến thiên khác là hai câu', () => {
  const other = question('tn-bang-bien-thien', {
    id: 'bang-khac',
    tikz_code: VARIATION_TABLE.replace('$3$', '$5$'),
  })
  assert.equal(kindOf(question('tn-bang-bien-thien'), other), null)
})

test('"mệnh đề nào đúng" với bộ phương án khác hẳn là hai câu', () => {
  const other = question('tn-menh-de', {
    id: 'menh-de-khac',
    answers: [
      { content: 'Đồ thị hàm số cắt trục tung tại điểm có tung độ bằng $5$', is_correct: true },
      { content: 'Đồ thị hàm số có hai đường tiệm cận', is_correct: false },
      { content: 'Hàm số không có điểm cực trị', is_correct: false },
      { content: 'Hàm số có giá trị lớn nhất bằng $2$', is_correct: false },
    ],
  })
  assert.equal(kindOf(question('tn-menh-de'), other), null)
})

test('bộ phương án chung chung như 1, 2, 3, 4 không phải bằng chứng', () => {
  const answers = ['$1$', '$2$', '$3$', '$4$'].map((content, i) => ({ content, is_correct: i === 1 }))
  const a = question('tn-menh-de', { id: 'a', content: 'Số điểm cực trị của hàm số $y=x^3-3x$ là', answers })
  const b = question('tn-menh-de', { id: 'b', content: 'Phương trình $x^2-5x+6=0$ có bao nhiêu nghiệm thực?', answers })
  assert.equal(kindOf(a, b), null)
})

test('câu chưa có đề thì không trùng với câu nào', () => {
  const empty = question('tn-menh-de', { id: 'rong', content: '  ' })
  assert.equal(kindOf(empty, { ...empty, id: 'rong-2' }), null)
  assert.equal(kindOf(empty, question('tn-menh-de')), null)
})

// ---------------------------------------------------------------------------
// Chỗ lệch
// ---------------------------------------------------------------------------

test('số bị đọc sai mà đáp án giữ nguyên: vẫn báo, và chỉ đúng chỗ lệch', () => {
  const misread = edit('tl-loi-nhuan', '$50$', '$60$')
  assert.equal(kindOf(question('tl-loi-nhuan'), misread), 'viet_khac')
  assert.deepEqual(differencesOf(question('tl-loi-nhuan'), misread), [
    { kind: 'con_so', a: ['$50$'], b: ['$60$'] },
  ])
})

test('đổi chỗ hai con số: tập số y nguyên nhưng vẫn phải thấy', () => {
  const swapped = question('ds-lay-bi', {
    id: 'dao-so',
    content: 'Một hộp có $7$ viên bi đỏ và $5$ viên bi xanh. Lấy ngẫu nhiên đồng thời $3$ viên bi từ hộp đó.',
  })
  assert.deepEqual(differencesOf(question('ds-lay-bi'), swapped), [
    { kind: 'con_so', a: ['$5$', '$7$'], b: ['$7$', '$5$'] },
  ])
})

test('từ nào không phải từ đệm mà khác nhau thì phải báo', () => {
  const original = question('tl-vi-khuan')
  const reworded = edit('tl-vi-khuan', 'tăng thêm', 'giảm đi')
  assert.deepEqual(differencesOf(original, reworded), [{ kind: 'tu_ngu', a: ['tăng', 'thêm'], b: ['giảm', 'đi'] }])

  // "của", "đó" là từ đệm; "Hỏi" ở đầu câu không nói thêm điều gì.
  const harmless = edit('tl-vi-khuan', 'Hỏi sau bao nhiêu giờ thì quần thể đó có', 'Sau bao nhiêu giờ thì quần thể có')
  assert.deepEqual(differencesOf(original, harmless), [])
})

test('đảo chỗ hai từ cũng là một chỗ lệch', () => {
  const swapped = question('ds-lay-bi', {
    id: 'dao-tu',
    content: 'Một hộp có $5$ viên bi xanh và $7$ viên bi đỏ. Lấy ngẫu nhiên đồng thời $3$ viên bi từ hộp đó.',
  })
  assert.deepEqual(differencesOf(question('ds-lay-bi'), swapped), [
    { kind: 'tu_ngu', a: ['đỏ', 'xanh'], b: ['xanh', 'đỏ'] },
  ])
})

test('một bên mất hình thì báo để người nhìn', () => {
  const noFigure = question('tl-dien-tich', { id: 'mat-hinh', tikz_code: null })
  assert.equal(kindOf(question('tl-dien-tich'), noFigure), 'viet_khac')
  assert.deepEqual(differencesOf(question('tl-dien-tich'), noFigure), [
    { kind: 'hinh', a: ['có hình'], b: ['không có hình'] },
  ])
  // Cả hai cùng mất hình thì càng không kết luận được.
  assert.equal(kindOf(noFigure, { ...noFigure, id: 'mat-hinh-2' }), 'viet_khac')
})
