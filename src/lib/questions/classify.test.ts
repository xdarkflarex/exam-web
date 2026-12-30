import assert from 'node:assert/strict'
import { test } from 'node:test'

import { findRuleConflict, suggestTopic, suggestTopics } from './classify.ts'

/** Tên chủ đề viết đúng kiểu đang dùng trong database: có dấu, có chữ Đ hoa. */
const TOPICS = [
  { id: 't1', name: 'Nguyên hàm và tích phân' },
  { id: 't2', name: 'Đạo hàm và ứng dụng' },
  { id: 't3', name: 'Toạ độ trong không gian' },
  { id: 't4', name: 'Số phức' },
  { id: 't5', name: 'Xác suất và thống kê' },
]

test('bắt được nguyên hàm qua cả chữ lẫn lệnh LaTeX', () => {
  assert.equal(
    suggestTopic('Tìm nguyên hàm của hàm số $f(x) = x^2$', TOPICS)?.topicId,
    't1'
  )
  assert.equal(
    suggestTopic('Tính $\\int_0^1 (2x+1)\\,dx$', TOPICS)?.topicId,
    't1'
  )
})

/*
  Chủ đề bắt đầu bằng chữ "Đ" HOA. Đây là phép thử của việc bỏ dấu: nếu hạ chữ
  thường sau khi đổi `đ` thành `d` thì "Đạo hàm" fold ra "đao ham", không khớp
  từ khoá "dao ham", và cả mạch đạo hàm không bao giờ được gợi ý.
*/
test('khớp được chủ đề có chữ Đ hoa', () => {
  const suggestion = suggestTopic(
    'Cho hàm số $y = -x^3 + 3x^2 + 2$ đồng biến trên khoảng nào?',
    TOPICS
  )
  assert.equal(suggestion?.topicId, 't2')
  assert.equal(suggestion?.topicName, 'Đạo hàm và ứng dụng')
})

test('bắt được toạ độ không gian', () => {
  assert.equal(
    suggestTopic(
      'Trong không gian $Oxyz$, vectơ nào là vectơ pháp tuyến của mặt phẳng $(P): 2x - y + z + 3 = 0$?',
      TOPICS
    )?.topicId,
    't3'
  )
})

/*
  BẤT BIẾN QUAN TRỌNG NHẤT: không bao giờ bịa ra nhánh không có thật. Luật
  "Cấp số" khớp nội dung, nhưng danh sách chủ đề không có mạch đó — phải im
  lặng chứ không được gán bừa sang chủ đề gần nhất.
*/
test('luật khớp nhưng database không có chủ đề tương ứng thì không gợi ý', () => {
  const content = 'Cho cấp số nhân $(u_n)$ có công bội $q = -3$. Tính $u_3$.'
  assert.deepEqual(suggestTopics(content, TOPICS), [])
  assert.equal(suggestTopic(content, TOPICS), null)
})

test('không dấu hiệu nào thì không gợi ý', () => {
  assert.equal(suggestTopic('Mệnh đề nào sau đây sai?', TOPICS), null)
  assert.equal(suggestTopic('', TOPICS), null)
})

/*
  Hai mạch cùng điểm cao nhất -> trả `null`. Đoán bừa một trong hai chính là
  kiểu sai mà đợt phân loại lại này đang đi dọn.
*/
test('hai chủ đề ngang điểm thì không kết luận', () => {
  const content = 'Cho số phức $z$. Tính xác suất của biến cố đã cho.'
  const all = suggestTopics(content, TOPICS)
  assert.ok(all.length >= 2, 'phải nhận ra cả hai mạch')

  // Nếu hai mạch bằng điểm thì suggestTopic phải im lặng.
  if (all[0].score === all[1].score) {
    assert.equal(suggestTopic(content, TOPICS), null)
  }
})

test('nhiều dấu hiệu cùng mạch thì điểm cao hơn', () => {
  const yeu = suggestTopic('Tìm nguyên hàm của $f(x)$', TOPICS)
  const manh = suggestTopic(
    'Tính tích phân $\\int f(x)dx$ để tìm nguyên hàm và diện tích hình phẳng',
    TOPICS
  )
  assert.ok(manh && yeu && manh.score > yeu.score)
})

test('gợi ý kèm lý do để người duyệt biết vì sao', () => {
  const suggestion = suggestTopic('Tính $\\int_0^1 x\\,dx$', TOPICS)
  assert.ok(suggestion)
  assert.ok(suggestion.signals.length > 0)
  assert.ok(suggestion.signals[0].length > 0)
})

/* ==========================================================================
   BẢN SIẾT 2026-09-04 — mỗi test dưới đây khoá lại một lỗi ĐO ĐƯỢC trên ngân
   hàng thật (1621 câu), không phải một tình huống nghĩ ra.
   ========================================================================== */

/** Cây thật đang dùng: tên môn học nằm ở tầng CHƯƠNG, không phải tầng chủ đề. */
const CAY_THAT = {
  topics: [
    { id: 'dai-so', name: 'Đại số' },
    { id: 'thong-ke', name: 'Thống kê' },
    { id: 'giai-tich', name: 'MỘT SỐ YẾU TỐ GIẢI TÍCH' },
  ],
  categories: [
    { id: 'c-day-so', name: 'Dãy số', topic_id: 'dai-so' },
    { id: 'c-csc', name: 'Cấp số cộng', topic_id: 'dai-so' },
    { id: 'c-csn', name: 'Cấp số nhân', topic_id: 'dai-so' },
    { id: 'c-to-hop', name: 'Tổ hợp và nhị thức Newton (Lớp 10 + 11)', topic_id: 'dai-so' },
    { id: 'c-luong-giac', name: 'Lượng giác (Lớp 11)', topic_id: 'dai-so' },
    { id: 'c-tk-lien-tuc', name: 'Thống kê liên tục (Bảng số liệu ghép nhóm - Lớp 11 + 12)', topic_id: 'thong-ke' },
    { id: 'c-giai-tich', name: 'Một số yếu tố giải tích', topic_id: 'giai-tich' },
  ],
}

test('luật khớp được tới tầng CHƯƠNG, không dừng ở chủ đề', () => {
  // Trước bản siết: hint 'cấp số' chỉ dò trong `topics`, mà không topic nào tên
  // như vậy — luật chết, câu rơi xuống AI. 112 câu đã đi nhầm đường vì chuyện này.
  const s = suggestTopic(
    'Cho cấp số cộng $(u_n)$ có $u_1 = -3$, công sai $d = 2$. Tìm $u_5$.',
    CAY_THAT.topics,
    CAY_THAT.categories,
  )
  assert.equal(s?.categoryId, 'c-csc')
  assert.equal(s?.topicId, 'dai-so')
})

test('dãy số và cấp số là hai mạch khác nhau', () => {
  const daySo = suggestTopic(
    'Cho dãy số $(u_n)$ với $u_n = 2^{n-1}$. Tìm số hạng thứ $10$ của dãy số đã cho.',
    CAY_THAT.topics,
    CAY_THAT.categories,
  )
  assert.equal(daySo?.categoryId, 'c-day-so')

  const capSo = suggestTopic(
    'Trong các dãy số sau, dãy số nào là cấp số nhân?',
    CAY_THAT.topics,
    CAY_THAT.categories,
  )
  assert.equal(capSo?.categoryId, 'c-csn', 'có "cấp số nhân" thì phải về cấp số nhân, không phải dãy số')
})

test('chương nam châm không nuốt được câu của mạch khác', () => {
  // Đo được: 52 câu cấp số nhân bị xếp vào "Tổ hợp và nhị thức Newton".
  const s = suggestTopic(
    'Cho cấp số nhân $(u_n)$ có công bội $q = 2$. Tính tổng $n$ số hạng đầu.',
    CAY_THAT.topics,
    CAY_THAT.categories,
  )
  assert.equal(s?.categoryId, 'c-csn')
  assert.notEqual(s?.categoryId, 'c-to-hop')
})

test('hàm lượng giác KHÔNG làm câu giải tích thành câu lượng giác', () => {
  // "Tìm GTLN của $y=\sqrt{1+\sin x}$" là bài GTLN–GTNN, việc phải làm là đạo hàm.
  const s = suggestTopic(
    'Giá trị lớn nhất và giá trị nhỏ nhất của hàm số $y = \\sqrt{1 + \\sin x} - 3$ lần lượt là $M$, $m$.',
    CAY_THAT.topics,
    CAY_THAT.categories,
  )
  assert.notEqual(s?.categoryId, 'c-luong-giac')
})

test('nhiều chương cùng khớp thì KHÔNG chọn bừa chương nào', () => {
  /*
    Hai chương cùng khớp hint của luật Xác suất – Thống kê. Bản đầu lấy chương
    đầu tiên trong mảng — tức chọn theo thứ tự database trả về. Hậu quả đo được:
    hàng rào báo mâu thuẫn 43% số câu đã phân loại, phần lớn là oan.
  */
  const cats = [
    ...CAY_THAT.categories,
    { id: 'c-xac-suat', name: 'Biến cố và xác suất cổ điển (Lớp 10 + 11)', topic_id: 'thong-ke' },
  ]
  const s = suggestTopic('Tính phương sai của mẫu số liệu ghép nhóm sau.', CAY_THAT.topics, cats)
  // Không kết luận được chương, nhưng hai chương cùng một chủ đề nên chủ đề vẫn chắc.
  assert.equal(s?.categoryId, null)
  assert.equal(s?.topicId, 'thong-ke')
})

test('HÀNG RÀO bắt được gợi ý mâu thuẫn với bằng chứng hiển nhiên', () => {
  // Đúng ca thật: câu cấp số cộng bị AI xếp vào "Thống kê liên tục".
  const why = findRuleConflict(
    'Cho cấp số cộng $(u_n)$ có số hạng đầu $u_1 = -3$, công sai $d = 2$.',
    { topicId: 'thong-ke', categoryId: 'c-tk-lien-tuc' },
    CAY_THAT.topics,
    CAY_THAT.categories,
  )
  assert.ok(why, 'phải từ chối')
  assert.ok(why.includes('Cấp số cộng'), why)
})

test('HÀNG RÀO im lặng khi gợi ý khớp với luật', () => {
  assert.equal(
    findRuleConflict(
      'Cho cấp số cộng $(u_n)$ có công sai $d = 2$.',
      { topicId: 'dai-so', categoryId: 'c-csc' },
      CAY_THAT.topics,
      CAY_THAT.categories,
    ),
    null,
  )
})

test('HÀNG RÀO im lặng khi luật không đủ chắc', () => {
  /*
    Chỉ TỪ CHỐI, không bao giờ đoán hộ. Câu không có dấu hiệu nào thì luật không
    có tư cách phản đối — để AI và người duyệt quyết.
  */
  assert.equal(
    findRuleConflict(
      'Tính giá trị của biểu thức $A = 2 + 3 \\times 4$.',
      { topicId: 'dai-so', categoryId: 'c-to-hop' },
      CAY_THAT.topics,
      CAY_THAT.categories,
    ),
    null,
  )
})

test('HÀNG RÀO không đụng tới gợi ý rỗng', () => {
  // `topic_id === null` là câu trả lời hợp lệ của AI: "cây không có nhánh nào hợp".
  assert.equal(
    findRuleConflict(
      'Cho cấp số cộng $(u_n)$ có công sai $d = 2$.',
      { topicId: null, categoryId: null },
      CAY_THAT.topics,
      CAY_THAT.categories,
    ),
    null,
  )
})

test('không có `categories` thì vẫn chạy như bản cũ, không nổ', () => {
  // Call-site cũ chỉ truyền `topics`. Phải còn dùng được, chỉ là kém chính xác hơn.
  const s = suggestTopic('Tính $\\int_0^1 x\\,dx$', [{ id: 't1', name: 'Nguyên hàm và tích phân' }])
  assert.equal(s?.topicId, 't1')
  assert.equal(s?.categoryId, null)
})

/* ==========================================================================
   LUẬT GIỚI HẠN — siết ngày 2026-12-30, khi cây có chương "Giới hạn" thật.
   ========================================================================== */

/** Cây thật từ migration `20261231`: đã có chương Giới hạn. */
const CAY_CO_GIOI_HAN = {
  topics: CAY_THAT.topics,
  categories: [
    ...CAY_THAT.categories,
    { id: 'c-gioi-han', name: 'Giới hạn. Hàm số liên tục (Lớp 11)', topic_id: 'dai-so' },
    { id: 'c-tich-phan', name: 'Nguyên hàm. Tích phân', topic_id: 'giai-tich' },
  ],
}

const chuongGoiY = (content: string) =>
  suggestTopic(content, CAY_CO_GIOI_HAN.topics, CAY_CO_GIOI_HAN.categories)?.categoryId ?? null

test('câu tính giới hạn và câu hàm số liên tục về chương Giới hạn', () => {
  for (const content of [
    'Tính $\\lim_{x \\to 2} \\dfrac{x^2 - 4}{x - 2}$.',
    // `\lim\limits` vẫn là giới hạn: chỉ `\limits` đứng một mình mới không phải.
    'Tính $\\lim\\limits_{x \\to +\\infty} \\dfrac{2x + 1}{x - 3}$.',
    'Tính $\\mathop{\\lim}\\limits_{n \\to +\\infty} \\dfrac{3n - 1}{n + 2}$.',
    'Phát biểu nào sau đây đúng về giới hạn của dãy $(u_n)$?',
    'Tìm $a$ để hàm số $f(x)$ liên tục tại $x = 1$.',
  ]) {
    assert.equal(chuongGoiY(content), 'c-gioi-han', content)
  }
})

test('`\\limits` của tích phân và của tổng KHÔNG phải giới hạn', () => {
  /*
    Mẫu cũ `/\\lim/` khớp cả `\limits`. Luật Giới hạn ngang điểm với luật Nguyên
    hàm – Tích phân, nên cả hai cùng im: 152 câu tích phân đang được gợi ý đúng
    thì mất gợi ý.
  */
  assert.equal(chuongGoiY('Tính $\\int\\limits_{0}^{1} x\\,dx$.'), 'c-tich-phan')
  assert.equal(chuongGoiY('Tính $\\sum\\limits_{k=1}^{5} k$.'), null)
})

test('từng từ loại trừ của luật Giới hạn đều còn sống', () => {
  /*
    Câu nền chỉ có `\lim`, nên luật Giới hạn nhận. Thêm đúng MỘT từ của mạch khác
    là luật phải tự loại. Mẫu nào chết sau chuẩn hoá thì đỏ ngay ở dòng của nó
    (hợp đồng mục B4).
  */
  const nen = 'Cho hàm số $f(x)$ có $\\lim_{x \\to +\\infty} f(x) = 3$.'
  assert.equal(chuongGoiY(nen), 'c-gioi-han')

  for (const them of [
    'Tìm tiệm cận ngang.',
    'Tìm một nguyên hàm.',
    'Tính tích phân.',
    'Tính $\\int f(x)\\,dx$.',
    'Tính đạo hàm.',
    'Tìm điểm cực đại.',
    'Tìm điểm cực tiểu.',
    'Hàm số có mấy cực trị?',
    'Hàm số đồng biến trên khoảng nào?',
    'Hàm số nghịch biến trên khoảng nào?',
    'Tìm giá trị lớn nhất.',
    'Tìm giá trị nhỏ nhất.',
    'Lập bảng biến thiên.',
  ]) {
    const chuong = suggestTopics(
      `${nen} ${them}`,
      CAY_CO_GIOI_HAN.topics,
      CAY_CO_GIOI_HAN.categories,
    ).map((item) => item.categoryId)
    assert.ok(!chuong.includes('c-gioi-han'), them)
  }
})

test('câu tiệm cận có `\\lim` về khảo sát hàm số, không im vì ngang điểm', () => {
  assert.equal(
    chuongGoiY('Cho hàm số $y = f(x)$ có $\\lim\\limits_{x \\to +\\infty} f(x) = 3$. Tìm tiệm cận ngang.'),
    'c-giai-tich',
  )
})

test('HÀNG RÀO không lấy `\\lim` để chặn gợi ý đúng cho câu tiệm cận', () => {
  /*
    `2x^2 + 1` làm luật Khảo sát hàm số tự loại (nó tưởng là hàm bậc hai lớp 10).
    Trước bản siết, luật Giới hạn còn lại một mình nên thắng, và hàng rào từ chối
    đúng cái gợi ý đúng.
  */
  assert.equal(
    findRuleConflict(
      'Tìm tiệm cận xiên của hàm số $y = \\dfrac{2x^2 + 1}{x - 1}$, biết $\\lim_{x \\to +\\infty} [y - (2x + 2)] = 0$.',
      { topicId: 'giai-tich', categoryId: 'c-giai-tich' },
      CAY_CO_GIOI_HAN.topics,
      CAY_CO_GIOI_HAN.categories,
    ),
    null,
  )
})

test('cây không có chương Giới hạn thì luật im, không rơi vào "Thống kê liên tục"', () => {
  // Hint `'liên tục'` từng đẩy 6 câu giới hạn vào chương thống kê — hợp đồng mục C4b.
  assert.equal(
    suggestTopic(
      'Tìm $a$ để hàm số $f(x)$ liên tục tại $x = 1$, biết $\\lim_{x \\to 1} f(x) = 2$.',
      CAY_THAT.topics,
      CAY_THAT.categories,
    ),
    null,
  )
})

/* ==========================================================================
   LƯỢNG GIÁC LỚP 10 HAY LỚP 11 — tách ngày 2026-12-30.
   ========================================================================== */

/** Cây thật từ migration `20261231`: đã có thêm chương Hệ thức lượng của lớp 10. */
const CAY_CO_HE_THUC_LUONG = {
  topics: [...CAY_CO_GIOI_HAN.topics, { id: 'hinh-hoc', name: 'Hình học và đo lường' }],
  categories: [
    ...CAY_CO_GIOI_HAN.categories,
    { id: 'c-he-thuc-luong', name: 'Hệ thức lượng trong tam giác (Lớp 10)', topic_id: 'hinh-hoc' },
  ],
}

const cacChuong = (content: string) =>
  suggestTopics(content, CAY_CO_HE_THUC_LUONG.topics, CAY_CO_HE_THUC_LUONG.categories).map(
    (item) => item.categoryId,
  )

test('góc từ 0° đến 180° và giải tam giác về chương Hệ thức lượng của lớp 10', () => {
  /*
    Bản cũ thấy `\sin\alpha` là xếp vào "Lượng giác (Lớp 11)": 51/54 câu của bài
    "Giá trị lượng giác của một góc từ 0° đến 180°" bị gợi ý sai chương. Mỗi dòng
    dưới đây giữ một mẫu của luật còn sống.
  */
  for (const content of [
    'Cho $\\sin\\alpha = \\dfrac{5}{13}$ và $90^\\circ < \\alpha < 180^\\circ$. Tính $\\cos\\alpha$.',
    'Cho $\\sin x = \\dfrac{1}{4}$ và $0^\\circ \\leqslant x \\le 90^\\circ$. Tính $\\cos x$.',
    'Cho $\\alpha \\in (90^\\circ; 180^\\circ)$. Xét dấu của $\\cos\\alpha$.',
    'Rút gọn $\\sin(180^\\circ - x) - \\sin x$.',
    'Điểm $M$ trên nửa đường tròn đơn vị có hoành độ $0{,}6$. Tính $\\sin\\alpha$.',
    'Hai góc $\\alpha$, $\\beta$ bù nhau. So sánh $\\sin\\alpha$ và $\\sin\\beta$.',
    'Cho góc tù $\\alpha$ có $\\sin\\alpha = 0{,}8$. Tính $\\cos\\alpha$.',
    'Tam giác $ABC$ có $AB = 5$, $AC = 8$, $\\widehat{A} = 60^\\circ$. Dùng định lí côsin tính $BC$.',
    'Theo định lý hàm số sin, tỉ số $\\dfrac{BC}{\\sin A}$ bằng bao nhiêu?',
    'Tính diện tích tam giác có ba cạnh $5$, $6$, $7$ bằng công thức Hê-rông.',
    'Tính bán kính đường tròn ngoại tiếp tam giác $ABC$ biết $BC = 6$, $\\widehat{A} = 30^\\circ$.',
    // Tổng hai góc của tam giác KHÔNG phải công thức cộng của lớp 11.
    'Tam giác $ABC$ có $\\widehat{A}$ là góc tù. Chứng minh $\\sin(B + C) = \\sin A$.',
  ]) {
    assert.deepEqual(cacChuong(content), ['c-he-thuc-luong'], content)
  }
})

test('từng dấu hiệu lớp 11 đều còn sống, và thắng dấu hiệu lớp 10', () => {
  /*
    Câu nền chỉ có `\sin\alpha` nên không rõ lớp nào, và luật im. Thêm đúng MỘT
    dấu hiệu lớp 11 là luật Lượng giác phải nhận; câu nền lớp 10 thêm chính dấu
    hiệu đó thì luật Hệ thức lượng phải tự loại.
  */
  const chuaRo = 'Cho $\\sin\\alpha = 0{,}6$.'
  const lop10 = 'Cho góc tù $\\alpha$ có $\\sin\\alpha = 0{,}6$.'
  assert.deepEqual(cacChuong(chuaRo), [])
  assert.deepEqual(cacChuong(lop10), ['c-he-thuc-luong'])

  for (const them of [
    'Biết $\\dfrac{\\pi}{2} < \\alpha < \\pi$.',
    'Góc đo bằng radian.',
    'Bánh xe quay $3$ rad mỗi giây.',
    'Vẽ góc lượng giác đó.',
    'Vẽ cung lượng giác đó.',
    'Biểu diễn trên đường tròn lượng giác.',
    'Vẽ đồ thị hàm số lượng giác đó.',
    'Giải phương trình lượng giác sau.',
    'Dùng công thức cộng.',
    'Dùng công thức nhân đôi.',
    'Dùng công thức hạ bậc.',
    'Dùng công thức biến đổi tổng thành tích.',
    'Giải phương trình $2\\sin x = 1$.',
    'Giải phương trình $\\sqrt{3}\\tan x = 1$.',
    'Các góc có dạng $\\alpha + k360^\\circ$.',
    'Các góc có dạng $\\alpha + k \\cdot 180^\\circ$.',
    'Tìm tập xác định của $y = \\tan x$.',
    'Tìm tập giá trị của $y = \\cos x$.',
    'Chứng minh $y = \\cos x$ là hàm số chẵn.',
    'Chứng minh $y = \\sin x$ tuần hoàn.',
    'Tính $\\sin(-\\alpha)$.',
    'Tính $\\cos 2\\alpha$.',
    'Tính $\\cos(\\alpha - \\beta)$.',
    'Biết $180^\\circ < \\alpha < 270^\\circ$.',
    'Tính $\\sin 1110^\\circ$.',
  ]) {
    assert.ok(cacChuong(`${chuaRo} ${them}`).includes('c-luong-giac'), them)
    assert.ok(!cacChuong(`${lop10} ${them}`).includes('c-he-thuc-luong'), them)
  }
})

test('số đo lẻ như 7,645° không bị đọc thành góc 645° của lớp 11', () => {
  // Bộ chuẩn hoá đổi dấu phẩy thành khoảng trắng: `7{,}645^\circ` còn `7 645^\circ`.
  assert.deepEqual(
    cacChuong('Cho góc tù $\\alpha$ có $\\sin\\alpha = 0{,}6$. Góc kề bù lệch $7{,}645^\\circ$.'),
    ['c-he-thuc-luong'],
  )
})

test('câu lượng giác không rõ lớp thì luật im, và HÀNG RÀO để AI tự chọn', () => {
  // Dạng này có ở cả hai chương: 9 câu ở lớp 10, hơn 20 câu ở lớp 11.
  const content =
    'Cho $\\tan\\alpha = 2$. Tính $P = \\dfrac{\\sin\\alpha + \\cos\\alpha}{\\sin\\alpha - \\cos\\alpha}$.'
  assert.deepEqual(cacChuong(content), [])
  for (const ai of [
    { topicId: 'hinh-hoc', categoryId: 'c-he-thuc-luong' },
    { topicId: 'dai-so', categoryId: 'c-luong-giac' },
  ]) {
    assert.equal(
      findRuleConflict(content, ai, CAY_CO_HE_THUC_LUONG.topics, CAY_CO_HE_THUC_LUONG.categories),
      null,
      ai.categoryId,
    )
  }
})

test('định lí sin, côsin làm CÔNG CỤ cho mạch khác thì luật lớp 10 tự loại', () => {
  const nen = 'Áp dụng định lí côsin cho tam giác $ABC$ có $AB = 5$, $AC = 8$.'
  assert.deepEqual(cacChuong(nen), ['c-he-thuc-luong'])

  for (const them of [
    'Cho hình chóp $S.ABC$.',
    'Cho hình hộp $ABCD.EFGH$.',
    'Cho hình lập phương cạnh $2$.',
    'Cho lăng trụ $ABC.DEF$.',
    'Cho tứ diện $ABCD$.',
    'Trong không gian $Oxyz$.',
    'Tính $\\overrightarrow{AB} \\cdot \\overrightarrow{AC}$.',
    'Tính độ dài của $\\vec{u}$.',
    'Tính tích vô hướng của hai vectơ.',
    'Tính xác suất.',
    'Xét hàm số $f(t)$ biểu diễn khoảng cách.',
    'Tìm khoảng cách nhỏ nhất.',
  ]) {
    assert.ok(!cacChuong(`${nen} ${them}`).includes('c-he-thuc-luong'), them)
  }
})

test('cây chưa có chương Hệ thức lượng thì câu lớp 10 im, không rơi vào lớp 11', () => {
  assert.equal(
    chuongGoiY('Cho $\\sin\\alpha = \\dfrac{5}{13}$ và $90^\\circ < \\alpha < 180^\\circ$. Tính $\\cos\\alpha$.'),
    null,
  )
})

/*
  KHOÁ CHỐNG LỆCH GIỮA HAI KHO.

  `question-bank` chạy cùng lớp luật này trên cùng một Supabase, nhưng nó là kho
  riêng, không có test runner, và không có gì ép hai bên giống nhau ngoài một
  dòng chú thích. Đo 2026-09-08: hai bản đã lệch ở 8 điểm.

  Phép thử này so bản đã sinh với bản đang nằm bên đó. Nó TỰ BỎ QUA khi không có
  kho anh em — máy chỉ clone một kho vẫn chạy test được — nhưng khi kho có mặt
  mà lệch thì đỏ, chứ không im lặng.
*/
test('lớp luật bên question-bank khớp bản gốc', async () => {
  const { checkSync } = await import('../../../scripts/classify-rules-sync.mjs')
  const result = checkSync()
  if (result.skipped) return
  assert.deepEqual(
    result.drifted,
    [],
    'Chạy `node scripts/classify-rules-sync.mjs --apply` để đồng bộ lại question-bank.',
  )
})
