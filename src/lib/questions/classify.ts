/**
 * Gợi ý phân loại cho câu hỏi Toán THPT, dựa trên dấu hiệu trong nội dung.
 *
 * HỢP ĐỒNG: `docs/CLASSIFICATION_RULES.md`. Đọc trước khi sửa bảng `RULES` hoặc
 * bất kỳ biểu thức chính quy nào ở đây — tài liệu đó ghi vì sao từng luật tồn
 * tại, đo được bao nhiêu, và những bẫy đã tốn thời gian (mẫu chết sau chuẩn
 * hoá, khớp chuỗi con, chú thích hình quyết định nhầm mạch).
 *
 * VÌ SAO LUẬT CHỨ KHÔNG PHẢI AI. Chỗ này đang đi SỬA những câu mà AI phân loại
 * sai. Chạy lại cùng một mô hình trên cùng một câu phần lớn sẽ ra lại cùng một
 * kết quả sai, chỉ tốn thêm tiền và thêm một lượt chờ. Luật thì đọc được, sửa
 * được, và chạy lại cho ra đúng kết quả cũ — nên khi nó sai, sai một lần là sửa
 * được vĩnh viễn.
 *
 * BẤT BIẾN: hàm này KHÔNG BAO GIỜ tự nghĩ ra nhánh. Nó chỉ chọn trong danh sách
 * `topics`/`categories` có thật của database. Không khớp được thì trả `null` —
 * thà không gợi ý còn hơn gợi ý một nhánh không tồn tại rồi ghi hỏng dữ liệu.
 *
 * ==========================================================================
 * BẢN SIẾT NGÀY 2026-09-04 — ba lỗi đo được trên ngân hàng thật (1621 câu)
 * ==========================================================================
 *
 * 1. TẦNG LUẬT GẦN NHƯ CHẾT. `topicHints` chỉ được dò trong tên `topics`, mà
 *    cây đang dùng có topics là "Đại số", "Thống kê", "MỘT SỐ YẾU TỐ GIẢI
 *    TÍCH"... — tên môn học thật ("Cấp số cộng", "Lượng giác (Lớp 11)", "Tổ hợp
 *    và nhị thức Newton") nằm ở tầng CATEGORY. Nên hint 'cấp số' không tìm thấy
 *    topic nào, luật `continue`, và câu rơi thẳng xuống AI. Chỉ đúng một luật
 *    (Xác suất – Thống kê) từng khớp được.
 *
 *    Hệ quả đo được: 112 câu ghi thẳng "cấp số cộng", "công sai", "dãy số" bị
 *    AI xếp vào "Tổ hợp và nhị thức Newton" (52 câu) và "Thống kê liên tục"
 *    (36 câu). KHÔNG câu nào vào đúng chương.
 *
 *    Sửa: dò hint ở CẢ HAI tầng, và khớp ở tầng category thì thắng — nó cụ thể
 *    hơn, và trả về được luôn `categoryId` để người duyệt không phải chọn tay.
 *
 * 2. KHÔNG CÓ DẤU HIỆU PHỦ ĐỊNH. "Tổ hợp và nhị thức Newton" hút mọi câu có
 *    `u_n`, `n!`, `C_n^k` — kể cả câu cấp số nhân. Giờ mỗi luật có `exclude`:
 *    thấy dấu hiệu của mạch khác thì tự loại mình ra.
 *
 * 3. DẤU HIỆU QUÁ RỘNG. Luật Lượng giác cũ khớp `\sin` trần, mà `\sin` xuất
 *    hiện trong cả câu dãy số, câu đạo hàm, câu tích phân. Ký hiệu hàm KHÔNG
 *    còn tự nó đủ để kết luận; phải có từ chỉ chủ đề đi kèm.
 */

import { normalizeQuestion } from './normalize.ts'

export interface TopicLike {
  id: string
  name: string
}

/** Một chương trong cây. `topic_id` để suy ngược ra chủ đề cha. */
export interface CategoryLike {
  id: string
  name: string
  topic_id: string
}

export interface Suggestion {
  topicId: string
  topicName: string
  /** Chương, khi luật khớp được tới tầng đó. `null` khi chỉ ra tới chủ đề. */
  categoryId: string | null
  categoryName: string | null
  /** Các dấu hiệu đã bắt được, để người duyệt biết vì sao máy đề xuất thế. */
  signals: string[]
  /** Số dấu hiệu khớp. Càng nhiều càng chắc, nhưng KHÔNG phải xác suất. */
  score: number
}

/**
 * Bảng luật: mỗi mạch kiến thức gồm dấu hiệu nhận dạng của nó, dấu hiệu LOẠI
 * TRỪ, và các từ khoá dùng để tìm đúng nhánh trong `topics`/`categories`.
 *
 * `match` và `exclude` chạy trên nội dung ĐÃ CHUẨN HOÁ (thường, bỏ ký hiệu
 * phân định công thức, `\dfrac` đã về `\frac`) nên viết thường hết.
 */
interface Rule {
  /** Tên gọi của mạch, chỉ để hiển thị lý do. */
  label: string
  /** Dấu hiệu trong nội dung câu hỏi. */
  match: RegExp[]
  /**
   * Dấu hiệu KHIẾN LUẬT NÀY TỰ LOẠI. Thấy một cái là bỏ luôn, dù `match` khớp
   * bao nhiêu đi nữa.
   *
   * Đây là thứ chặn hiệu ứng "chương nam châm": trước khi có nó, "Tổ hợp và
   * nhị thức Newton" nhận 52 câu cấp số nhân chỉ vì chúng có `u_n` và luỹ thừa.
   */
  exclude?: RegExp[]
  /**
   * Chỉ XÉT luật này khi câu có ít nhất một dấu hiệu trong danh sách.
   *
   * Dành cho hai chương dùng chung từ ngữ. Ở đó, không thấy dấu hiệu riêng nghĩa
   * là CHƯA BIẾT câu thuộc chương nào, nên luật phải im chứ không được nhận.
   */
  requireAny?: RegExp[]
  /** Từ khoá dò tên CHƯƠNG. Ưu tiên hơn `topicHints` vì cụ thể hơn. */
  categoryHints?: string[]
  /** Từ khoá dò tên CHỦ ĐỀ. Dùng khi cây không có chương tương ứng. */
  topicHints?: string[]
}

/* Dấu hiệu của mạch dãy số / cấp số, dùng lại ở `exclude` của các luật khác.
   Gom vào một hằng để hai chỗ không lệch nhau khi sửa. */
const DAU_HIEU_DAY_SO: RegExp[] = [
  /dãy số/,
  /cấp số (cộng|nhân)/,
  /công sai/,
  /công bội/,
  /số hạng (đầu|tổng quát|thứ)/,
  /u_?\(?n\+1\)?\s*=/,
]

/* GÓC LỚP 10 HAY GÓC LỚP 11?

   "Giá trị lượng giác" có ở hai chương: "Hệ thức lượng trong tam giác" của lớp 10
   (góc từ 0° đến 180°) và "Lượng giác" của lớp 11 (góc bất kỳ). Hai bên cùng viết
   `\sin\alpha`, cùng dùng `\sin^2\alpha + \cos^2\alpha = 1`. Trước đây cứ thấy
   `\sin\alpha` là luật xếp vào lớp 11, nên 51/54 câu của bài lớp 10 bị gợi ý sai.

   Dấu hiệu lớp 11 QUYẾT ĐỊNH: lớp 10 không có radian, góc âm, góc quá 180° hay góc
   nhân đôi. Dấu hiệu lớp 10 thì không, vì lớp 11 vẫn dùng góc bù, góc phụ. Nên câu
   có cả hai loại là câu lớp 11, còn câu không có loại nào ("cho $\tan\alpha = 2$,
   tính giá trị biểu thức…") có ở cả hai chương và luật im. */
const GOC_LOP_11: RegExp[] = [
  /\\pi/,
  /\brad(ian)?\b/,
  /(góc|cung|đường tròn|hàm số|phương trình) lượng giác/,
  /công thức (cộng|nhân đôi|hạ bậc|biến đổi)/,
  // "phương trình $2\sin x = 1$"
  /phương trình (\d* ?|\\sqrt ?\d+ ?|- ?)\(?\\(sin|cos|tan|cot)/,
  // "$k360^\circ$"
  /k ?\*? ?(180|360)\^\\circ/,
  /tập (giá trị|xác định)/, /hàm số (chẵn|lẻ)/, /tuần hoàn/,
  // Góc đối, góc âm: "$\cos(-x)$"
  /\\(sin|cos|tan|cot) ?\(? ?-/,
  // Góc nhân đôi, nhân ba: "$\sin 2x$"
  /\\(sin|cos|tan|cot) ?\(?[2-9] ?(\\[a-z]+|[a-z])/,
  /* Hiệu hai góc: "$\cos(a - b)$". KHÔNG nhận tổng hai góc, vì
     "$\sin(B + C) = \sin A$" là câu lớp 10 về ba góc của tam giác. */
  /\\(sin|cos|tan|cot) ?\((\\[a-z]+|[a-z]) ?- ?(\\[a-z]+|[a-z])\)/,
  /* Góc trên 180°. Bộ chuẩn hoá đổi dấu phẩy thành khoảng trắng, nên 7,645° còn
     `7 645^\circ`; phần đầu mẫu chặn số đứng sau "chữ số + khoảng trắng". */
  /(^|[^\d ]|\D )(18[1-9]|19\d|[2-9]\d\d|\d{4})\^\\circ/,
]

const GOC_LOP_10: RegExp[] = [
  /nửa đường tròn đơn vị/,
  // "$0^\circ < \alpha < 180^\circ$"
  /(0|90)\^\\circ ?(<|\\leq?) ?(\\[a-z]+|[a-z]) ?(<|\\leq?) ?(90|180)\^\\circ/,
  // "$\alpha \in (90^\circ; 180^\circ)$"
  /[([](0|90)\^\\circ (90|180)\^\\circ[)\]]/,
  // Góc bù, góc phụ viết bằng công thức: "$\sin(180^\circ - x)$"
  /(90|180)\^\\circ ?- ?(\\[a-z]+|[a-z])\b/,
  /(bù|phụ) nhau/,
  /góc tù/,
]

const RULES: readonly Rule[] = [
  {
    label: 'Nguyên hàm – Tích phân',
    match: [/\\int/, /nguyên hàm/, /tích phân/, /diện tích hình phẳng/, /thể tích vật thể tròn xoay/],
    categoryHints: ['nguyên hàm', 'tích phân'],
    topicHints: ['nguyên hàm', 'tích phân'],
  },
  {
    label: 'Khảo sát hàm số',
    /* Thêm `đồ thị` và `đường cong`: 187/252 câu chưa phân loại là dạng "cho hàm
       số có đồ thị như hình vẽ…", không hề nói "đồng biến" hay "cực trị" — chúng
       hỏi ĐỌC ĐỒ THỊ. Thiếu hai dấu hiệu này thì cả nhóm đó vô hình với luật. */
    match: [
      /đồng biến/, /nghịch biến/, /cực (đại|tiểu|trị)/, /tiệm cận/,
      /bảng biến thiên/, /giá trị (lớn|nhỏ) nhất/, /đồ thị/, /đường cong/,
    ],
    /* Dãy số cũng "tăng/giảm", cũng có "giá trị lớn nhất". Và `đồ thị` là từ
       dùng chung của ba mạch — hàm số bậc hai lớp 10, hàm số lượng giác lớp 11,
       khảo sát lớp 12 — nên phải loại hai mạch kia ra bằng dấu hiệu riêng của
       chúng, nếu không luật này hút hết. */
    exclude: [
      /cấp số (cộng|nhân)/, /công sai/, /công bội/, /dãy số/,
      /* LỚP 10 — hàm số bậc hai. Đề thường KHÔNG nói chữ "parabol" hay "bậc
         hai"; nó viết thẳng `y = ax^2 + bx + c`, `(P):`, hoặc nói "đỉnh I".
         Thiếu ba mẫu này thì 19 câu lớp 10 bị kéo sang giải tích lớp 12. */
      /parabol/, /bậc hai/, /tam thức/, /đỉnh ?i\(/, /x\^2 ?\+ ?bx/, /ax\^2/,
      /* `(P):` — bộ chuẩn hoá XOÁ dấu hai chấm, nên mẫu `/\(p\) ?:/` của bản
         trước khớp 0 câu trong khi có 7 câu viết `(P):` ở văn bản thô. Đây đúng
         là cái bẫy mục B4 của hợp đồng nói tới: mẫu chết mà không ai biết.
         Viết lại cho văn bản ĐÃ chuẩn hoá. */
      /\(p\) ?y ?=/, /\(p\) có phương trình/,
      /* Hệ số bằng SỐ, không phải chữ: `y = -4x^2 + 16x + 2025`. Mẫu `ax^2` chỉ
         bắt được dạng tổng quát.
         Phần `(?!.*x\^[3-9])` là BẮT BUỘC và là bài học phải trả giá: bản đầu
         viết `/\d+x\^2 ?[-+]/` trần, và nó bắt luôn `y = -x^3 + 3x^2 + 2` —
         một hàm bậc BA, tức mạch giải tích lớp 12. Phép thử "khớp được chủ đề
         có chữ Đ hoa" đỏ ngay, đúng việc của nó.
         Cố ý KHÔNG bắt `\frac...x^2` hay `\sqrt x^2`: hàm hữu tỉ và hàm căn
         chứa `x^2` là mạch giải tích thật. */
      /^(?!.*x\^[3-9])(?=.*\d+x\^2 ?[-+])/,
      /* NGUYÊN HÀM – TÍCH PHÂN. Loại trừ phải ĐỐI XỨNG (hợp đồng mục C3): luật
         Hình học không gian đã loại `tích phân`, nhưng luật này thì chưa, nên
         "diện tích hình phẳng giới hạn bởi ĐỒ THỊ hàm số" bị kéo về đây. */
      /* `hình phẳng` chứ không phải `diện tích hình phẳng`: đề thật viết "diện
         tích $S$ của hình phẳng giới hạn bởi…", có ký hiệu chen vào giữa. */
      /nguyên hàm/, /tích phân/, /\\int/, /hình phẳng/,
      /* QUY HOẠCH TUYẾN TÍNH LỚP 10. "Tìm giá trị lớn nhất của $F = x-y+2024$
         trên miền nghiệm của hệ bất phương trình" khớp `giá trị lớn nhất` rồi
         bị đòi chuyển sang giải tích lớp 12 — đo được 7 câu. Xét giá trị tại
         các đỉnh của miền đa giác, không có đạo hàm nào. */
      /miền nghiệm/, /hệ bất phương trình/,
      /* Không phải đề nào cũng gõ chữ "hệ bất phương trình" — có đề chỉ viết
         "Tìm giá trị lớn nhất của biểu thức $F(x; y)$ với điều kiện $\begin{cases}…$".
         Hàm HAI BIẾN là dấu hiệu riêng của quy hoạch tuyến tính; giải tích THPT
         không có hàm hai biến. Chuẩn hoá xoá dấu chấm phẩy nên `F(x; y)` thành
         `f(x y)`. */
      /[a-z]\(x y\)/,
      /* LƯỢNG GIÁC — đề mô tả hình bằng CHỮ TIẾNG VIỆT ("đồ thị hàm tang",
         "đường hình sin"), không bằng lệnh LaTeX, nên chặn theo `\sin` là hụt. */
      /lượng giác/, /\\sin/, /\\cos/, /\\tan/, /\\cot/,
      /hàm (sin|cosin|cos|tang|cotang)/, /hình sin/, /đồ thị hàm (sin|cos|tang|cotang)/,
    ],
    /* `giải tích` thôi là ĐỦ và PHẢI ĐỦ. Thêm `đạo hàm` vào đây là hint khớp hai
       chương ("Đạo hàm (Lớp 11)" và "Chương 1. Ứng dụng đạo hàm" của cây SGK),
       luật thành nhập nhằng và im lặng — đó chính là lý do 187 câu khảo sát hàm
       số không câu nào được phân loại. Mạch đạo hàm lớp 11 có luật riêng bên dưới. */
    categoryHints: ['yếu tố giải tích'],
    /* `topicHints` vẫn rộng, và điều đó AN TOÀN: không CHỦ ĐỀ nào trong cây thật
       mang tên "đạo hàm"/"khảo sát"/"hàm số" (chúng là tên CHƯƠNG). Cây khác có
       chủ đề tên vậy thì luật vẫn khớp được — đó là ý nghĩa của tầng dự phòng. */
    topicHints: ['giải tích', 'đạo hàm', 'khảo sát', 'hàm số'],
  },
  {
    /* Mạch ĐẠO HÀM LỚP 11 — khác hẳn "Khảo sát hàm số" ở trên.
       Chương "Đạo hàm (Lớp 11)" gồm: ý nghĩa đạo hàm, quy tắc tính, đạo hàm cấp
       hai. Còn đơn điệu / cực trị / GTLN / khảo sát đồ thị là chương "Một số yếu
       tố giải tích". Gộp hai mạch làm một chính là thứ khiến hint `đạo hàm` khớp
       nhiều chương và cả luật chết. */
    label: 'Đạo hàm (quy tắc)',
    match: [/quy tắc tính đạo hàm/, /đạo hàm cấp hai/, /ý nghĩa.*đạo hàm/, /đạo hàm của hàm số hợp/],
    categoryHints: ['đạo hàm (lớp 11)'],
  },
  {
    label: 'Toạ độ trong không gian',
    match: [/oxyz/, /vectơ pháp tuyến/, /mặt phẳng \(p\)/, /phương trình mặt cầu/],
    categoryHints: ['toạ độ không gian', 'tọa độ không gian'],
    topicHints: ['toạ độ', 'tọa độ', 'không gian', 'oxyz'],
  },
  {
    label: 'Hình học không gian',
    match: [/hình chóp/, /lăng trụ/, /khối (chóp|lăng trụ|nón|trụ|cầu)/, /góc giữa hai mặt phẳng/, /khoảng cách từ điểm/],
    /* Bài tính thể tích BẰNG TÍCH PHÂN thuộc mạch tích phân, dù đề nói "khối
       nón", "khối trụ" — "thể tích phần giao của khối nón và khối trụ" là bài
       ứng dụng tích phân. Không loại trừ thì hàng rào đòi kéo chúng ra khỏi
       chương Nguyên hàm – Tích phân, nơi chúng đang nằm đúng. */
    exclude: [/nguyên hàm/, /tích phân/, /\\int/],
    categoryHints: ['hình học không gian'],
    topicHints: ['không gian', 'hình học', 'khối'],
  },
  {
    label: 'Mũ – Logarit',
    match: [/logarit/, /\\log/, /\\ln/, /phương trình mũ/, /bất phương trình mũ/],
    /* Cấp số nhân đầy luỹ thừa, và lời giải hay dùng `\log` để tìm `n`. Không
       loại trừ thì luật này nuốt luôn mạch cấp số.

       Nhóm thứ hai là CÙNG NGUYÊN TẮC với luật Lượng giác: VIỆC PHẢI LÀM quyết
       định mạch, không phải ký hiệu xuất hiện trong đề. "Số điểm cực trị của
       $f'(x)=(x-4)^2\log x$" là bài cực trị, chỉ tình cờ có `\log`. Đo được:
       thiếu nhóm này thì hàng rào đòi chuyển 5 câu giải tích sang mũ–logarit. */
    exclude: [
      /cấp số (cộng|nhân)/,
      /công bội/,
      /công sai/,
      /cực (đại|tiểu|trị)/,
      /đạo hàm/,
      /đồng biến/,
      /nghịch biến/,
      /bảng biến thiên/,
      /tiệm cận/,
    ],
    categoryHints: ['mũ và lôgarit', 'mũ và logarit'],
    topicHints: ['mũ', 'logarit'],
  },
  {
    /* TÁCH RIÊNG KHỎI "Cấp số". Dãy số là một bài riêng trong SGK, và cây cũ giờ
       có chương "Dãy số" riêng (`20260910`). Gộp chung thì câu về số hạng tổng
       quát / tính bị chặn của dãy bị đẩy sang cấp số cộng. */
    label: 'Dãy số',
    match: [/dãy số/, /số hạng (đầu|tổng quát|thứ)/, /dãy.*(tăng|giảm|bị chặn)/],
    // Có "cấp số cộng/nhân" thì đó là bài cấp số, không phải bài dãy số.
    exclude: [/cấp số (cộng|nhân)/, /công sai/, /công bội/],
    categoryHints: ['dãy số'],
    topicHints: ['dãy số'],
  },
  {
    label: 'Cấp số cộng',
    match: [/cấp số cộng/, /công sai/],
    exclude: [/cấp số nhân/, /công bội/],
    categoryHints: ['cấp số cộng'],
    topicHints: ['cấp số', 'dãy số'],
  },
  {
    label: 'Cấp số nhân',
    match: [/cấp số nhân/, /công bội/],
    exclude: [/cấp số cộng/, /công sai/],
    categoryHints: ['cấp số nhân'],
    topicHints: ['cấp số', 'dãy số'],
  },
  {
    label: 'Tổ hợp – Nhị thức Newton',
    match: [/tổ hợp/, /chỉnh hợp/, /hoán vị/, /nhị thức newton/, /quy tắc đếm/],
    /* CHƯƠNG NAM CHÂM. Trước khi có `exclude`, chương này nhận 52 câu cấp số
       nhân — chúng có `u_n`, có luỹ thừa, và đôi khi cả `C_n^k`. */
    exclude: DAU_HIEU_DAY_SO,
    categoryHints: ['tổ hợp'],
    topicHints: ['tổ hợp'],
  },
  {
    label: 'Xác suất – Thống kê',
    match: [/xác suất/, /biến cố/, /phương sai/, /độ lệch chuẩn/, /trung vị/, /tứ phân vị/, /số liệu ghép nhóm/],
    /* "Thống kê liên tục" cũng là nam châm: nó nhận 36 câu dãy số, có lẽ vì cả
       hai đều nói tới "bảng", "số liệu", "giá trị thứ n". */
    exclude: DAU_HIEU_DAY_SO,
    categoryHints: ['thống kê', 'xác suất'],
    topicHints: ['xác suất', 'thống kê'],
  },
  {
    label: 'Số phức',
    match: [/số phức/, /phần thực/, /phần ảo/, /mô ?đun của số phức/],
    categoryHints: ['số phức'],
    topicHints: ['số phức'],
  },
  {
    label: 'Giới hạn',
    /* `(?!its)`: `\limits` chỉ là cách đặt cận, có ở `\int\limits`, `\sum\limits`.
       Bản trước viết `/\\lim/` trần, và luật này ngang điểm với luật Nguyên hàm –
       Tích phân ở mọi câu gõ `\int\limits`, nên cả hai cùng im. */
    match: [/\\lim(?!its)/, /giới hạn của dãy/, /liên tục tại/],
    /* `\lim` là KÝ HIỆU, và mục C1 nói việc phải làm mới quyết định mạch. Tiệm
       cận được định nghĩa bằng giới hạn, đạo hàm và tích phân cũng vậy; lời giải
       của bài khảo sát hàm số thì tính `\lim` rồi mới kết luận.

       Đo 2026-12-30 trên 6.662 câu: chương Giới hạn có 57 câu mang dấu hiệu ở
       `match`, không câu nào dính một từ dưới đây.

       CỐ Ý LỆCH mục C3: các luật kia KHÔNG loại lại `\lim`, vì với chúng nó chỉ
       là công cụ. */
    exclude: [
      /tiệm cận/,
      /nguyên hàm/,
      /tích phân/,
      /\\int/,
      /đạo hàm/,
      /cực (đại|tiểu|trị)/,
      /đồng biến/,
      /nghịch biến/,
      /giá trị (lớn|nhỏ) nhất/,
      /bảng biến thiên/,
    ],
    /*
      ĐỪNG thêm lại hint `'liên tục'`. Tên chương "Thống kê liên tục (Bảng số liệu
      ghép nhóm - Lớp 11 + 12)" cũng chứa chữ đó: hồi cây chưa có chương Giới hạn,
      hint ấy đẩy 6 câu giới hạn vào chương thống kê, và `findRuleConflict` còn từ
      chối gợi ý đúng (hợp đồng mục C4b).

      Cây có chương "Giới hạn. Hàm số liên tục (Lớp 11)" từ migration `20261231`.
      Cây nào không có thì luật vẫn trả `null`.
    */
    categoryHints: ['giới hạn'],
    topicHints: ['giới hạn'],
  },
  {
    label: 'Lượng giác',
    /* SIẾT: `\sin` trần KHÔNG còn đủ để kết luận.

       Ký hiệu hàm lượng giác xuất hiện trong câu đạo hàm, tích phân, giới hạn,
       thậm chí dãy số — lấy nó làm dấu hiệu là mời mọi mạch khác vào đây. Giờ
       phải có TỪ CHỈ CHỦ ĐỀ ("lượng giác"), hoặc một cấu trúc chỉ mạch này mới
       có (phương trình lượng giác, giá trị lượng giác của một góc cụ thể). */
    match: [
      /lượng giác/,
      /phương trình.*(\\sin|\\cos|\\tan|\\cot)/,
      /(\\sin|\\cos|\\tan|\\cot)\s*\(?\s*(\\alpha|\\beta|x\b)/,
      /cung.*(lượng giác|góc)/,
    ],
    requireAny: GOC_LOP_11,
    /* HÀM lượng giác không làm câu hỏi thành BÀI lượng giác. "Tìm giá trị lớn
       nhất của $y=\sqrt{1+\sin x}$" là bài GTLN–GTNN, chỉ mượn hàm sin; việc
       phải làm là đạo hàm, không phải công thức lượng giác.

       Đo được: bỏ nhóm loại trừ này thì hàng rào đòi chuyển 9 câu giải tích
       sang lượng giác, trong đó quá nửa là bắt oan đúng kiểu trên. */
    exclude: [
      ...DAU_HIEU_DAY_SO,
      /giá trị (lớn|nhỏ) nhất/,
      /đạo hàm/,
      /nguyên hàm/,
      /tích phân/,
      /đồng biến/,
      /nghịch biến/,
      /cực (đại|tiểu|trị)/,
      /tiệm cận/,
    ],
    categoryHints: ['lượng giác'],
    topicHints: ['lượng giác'],
  },
  {
    label: 'Hệ thức lượng trong tam giác',
    match: [
      ...GOC_LOP_10,
      /định l[íý] (hàm số )?(sin|cosin|côsin)/,
      /hê-?rông|heron/,
      /đường tròn (ngoại|nội) tiếp (của )?(tam giác|\\delta|\\triangle)/,
    ],
    /* Định lí sin, côsin và góc tù còn là CÔNG CỤ của mạch khác: tính góc trong
       hình chóp, góc giữa hai vectơ, lập hàm số để tìm khoảng cách nhỏ nhất. */
    exclude: [
      ...GOC_LOP_11,
      /hình (chóp|hộp|lập phương)/, /lăng trụ/, /tứ diện/, /oxyz/,
      /\\vec|\\overrightarrow|vectơ/,
      /xác suất/,
      // "định lí hàm số sin" là tên cũ của định lí sin, không phải bài hàm số.
      /hàm số (?!sin|cosin|côsin)/,
      /nhỏ nhất/,
    ],
    categoryHints: ['hệ thức lượng'],
    topicHints: ['hệ thức lượng'],
  },
  {
    label: 'Mệnh đề – Tập hợp',
    match: [/phủ định của mệnh đề/, /tập con/, /phần bù/, /giao của hai tập/, /hợp của hai tập/, /tập hợp/],
    /* "Mệnh đề nào sau đây đúng?" là CÁCH HỎI, không phải chủ đề — nó có ở mọi
       mạch, nên KHÔNG được dùng làm dấu hiệu. Chỉ tính là mạch này khi câu nói
       VỀ mệnh đề/tập hợp, và loại ngay khi thấy dấu hiệu của mạch khác. */
    exclude: [
      ...DAU_HIEU_DAY_SO,
      /lượng giác/,
      /đạo hàm/,
      /tích phân/,
      /nguyên hàm/,
      /xác suất/,
      /hình chóp/,
      /oxyz/,
      /số phức/,
    ],
    categoryHints: ['mệnh đề'],
    topicHints: ['mệnh đề'],
  },
]

/**
 * Đoạn hướng dẫn ĐỌC ĐỀ, nhét vào mọi prompt gửi cho model.
 *
 * ==========================================================================
 * VÌ SAO NÓ NẰM Ở ĐÂY, TRONG FILE LUẬT, CHỨ KHÔNG NẰM CẠNH TỪNG PROMPT
 *
 * Có BA prompt phân loại chạy trên cùng một ngân hàng: `classify-ai-prompt.ts`
 * bên exam-web, và hai file bên question-bank (đường một câu, đường theo lô).
 * Đo 2026-09-08: chỉ một trong ba có đoạn "chữ trong đề quyết định"; hai cái
 * kia không có gì, dù đó chính là mô tả của lỗi đã đo được.
 *
 * File này được `scripts/classify-rules-sync.mjs` chép sang question-bank và có
 * phép thử chặn lệch. Đặt đoạn hướng dẫn ở đây là cho nó đi nhờ đúng cái khoá
 * đó — sửa một lần, ba prompt cùng đổi, và không có đường nào để chúng lệch
 * nhau trong im lặng.
 * ==========================================================================
 *
 * HAI ĐIỀU, KHÔNG PHẢI MƯỜI. Prompt dài thì model đọc loãng, và mỗi dòng thêm
 * vào là tiền trả cho MỌI lô. Chỉ giữ hai điều đã ĐO ĐƯỢC là nguồn sai lớn:
 * nhầm ký hiệu với chủ đề (112 câu), và không nhận ra nhánh "thực tiễn".
 *
 * Những luật còn lại KHÔNG đưa vào đây: chúng được ép bằng code
 * (`findRuleConflict` từ chối ở đầu ra) — chắc chắn hơn nhiều so với dặn model
 * rồi hy vọng nó nghe. Thang lớp càng không: model chọn NHÁNH, không chọn lớp.
 */
export const HUONG_DAN_DOC_DE = `CÁCH ĐỌC ĐỀ — hai nguồn sai đã đo được trên ngân hàng thật

A. CHỮ TRONG ĐỀ quyết định, KHÔNG phải ký hiệu xuất hiện trong công thức.
   - Hàm \\sin trong một câu tìm giá trị lớn nhất KHÔNG biến nó thành câu lượng
     giác; việc phải làm là đạo hàm, nên nó thuộc mạch giải tích.
   - u_n trong một câu cấp số nhân KHÔNG biến nó thành câu tổ hợp.
   - \\log trong f'(x) = (x-4)^2 \\log x KHÔNG biến nó thành câu mũ - lôgarit;
     đó là câu cực trị.
   Ký hiệu cho biết đề NHẮC TỚI cái gì. Việc cho biết đề BẮT LÀM cái gì. Phân
   loại theo cái thứ hai.

B. ĐỀ CÓ BỐI CẢNH ĐỜI SỐNG thì ưu tiên nhánh "ứng dụng ... thực tiễn" / "bài
   toán kinh tế" nếu cây có nhánh đó, thay vì nhánh lý thuyết cùng chủ đề.
   - Dấu hiệu chủ thể: một doanh nghiệp, một nhà máy, một trang trại, ông A dự
     định, vận động viên, người ta muốn, theo thống kê.
   - Dấu hiệu đại lượng: chi phí, doanh thu, lợi nhuận, giá bán, sản phẩm,
     vận tốc, quãng đường, dân số, lãi suất.
   - ĐƠN VỊ ĐO ĐƠN THUẦN KHÔNG TÍNH: "hình chóp S.ABC có SA = 3 cm" đầy đơn vị
     mà vẫn là bài hình học thuần tuý.`

/**
 * Chuỗi đem đi phân loại: đề bài, cộng thêm các Ý với hai dạng câu mà đề bài
 * gần như trống.
 *
 * VÌ SAO. Câu Đúng/Sai có đề chỉ là "Cho hàm số $y=f(x)$ có đồ thị như hình vẽ."
 * — mọi từ khoá quyết định (nghịch biến, tiệm cận, $f'(x)$) nằm ở BỐN Ý, mà lớp
 * luật và cả model chỉ được đưa `questions.content`. Đo trên 252 câu chưa phân
 * loại: 86 câu có đề dưới 120 ký tự, và ghép các ý vào làm số câu luật quyết
 * được tăng từ 114 lên 142.
 *
 * CHỈ GHÉP CHO `true_false` VÀ `short_answer`. Với `multiple_choice`, ba trong
 * bốn phương án là ĐÁP ÁN SAI — chúng thường là công thức của mạch khác, cố tình
 * đặt vào để gây nhiễu. Ghép chúng vào là mời chính cái nhiễu đó đi quyết định
 * mạch, tức là biến bẫy của đề thành bẫy của máy.
 */
export function classificationText(
  content: string,
  questionType: string | null | undefined,
  answers: readonly string[] = [],
  solution?: string | null,
): string {
  const parts: string[] = [content ?? '']

  if (questionType === 'true_false' || questionType === 'short_answer') {
    parts.push(...answers.filter(Boolean))
  }

  /*
    LỜI GIẢI ĐỌC CHO MỌI DẠNG CÂU — thêm 2026-09-10.

    Ca dẫn tới thay đổi này: một câu trồng cây theo hàng giảm dần bị xếp vào
    chương THỐNG KÊ. Đề chỉ viết "hàng thứ nhất trồng 10 cây, hàng sau ít hơn
    1 cây"; chữ "cấp số cộng" nằm nguyên trong `solution`. Luật mù, và model
    cũng mù vì prompt chỉ gửi `content`. Đo trên ngân hàng thật: **159 câu**
    luật đang chịu sẽ quyết được khi đọc thêm lời giải.

    KHÁC các Ý ở chỗ nào. Ý của trắc nghiệm là BẪY do người ra đề cố tình đặt —
    ba trên bốn phương án là công thức của mạch khác. Lời giải thì ngược lại:
    nó là lập luận ĐÚNG của chính người soạn, nên đọc nó là đọc câu trả lời cho
    câu hỏi "việc phải làm ở đây là gì" (mục C1).

    RỦI RO ĐÃ BIẾT, và nó có thật: lời giải nói KỸ THUẬT, không phải chủ đề.
    Câu `u_{n+1} = 4u_n - 1` có lời giải "đặt $v_n$ ta có cấp số nhân" — kỹ
    thuật đặt ẩn phụ, còn câu thì thuộc mạch dãy số truy hồi. Đo được: chỉ 6
    câu đổi kết luận, và bảng luật vẫn có `exclude` để chặn phần lớn kiểu này.
    Đổi 159 lấy 6 là đáng; nhưng khi một luật bắt oan, hãy nhớ nhìn cả lời giải
    chứ không chỉ đề.
  */
  if (solution) parts.push(solution)

  return parts.filter(Boolean).join(' ')
}

/** Bỏ dấu tiếng Việt để so tên nhánh chịu được cách gõ khác nhau. */
function foldVietnamese(text: string): string {
  return (
    text
      // Hạ chữ thường TRƯỚC. Nếu đổi `đ` -> `d` trước rồi mới hạ chữ thường thì
      // `Đ` HOA sót lại: "Đạo hàm" fold ra "đao ham" chứ không phải "dao ham",
      // và luật "đạo hàm" không bao giờ khớp được tên chủ đề trong database.
      .toLowerCase()
      .normalize('NFD')
      // U+0300–U+036F: dải dấu tổ hợp mà NFD vừa tách ra khỏi nguyên âm.
      .replace(/[[\u0300-\u036f]-[\u0300-\u036f]]/g, '')
      .replace(/\u0111/g, 'd')
  )
}

/** Luật có bị dấu hiệu phủ định loại ra không. */
function isExcluded(rule: Rule, text: string): boolean {
  return (rule.exclude ?? []).some((pattern) => pattern.test(text))
}

/**
 * Gợi ý phân loại cho một câu.
 *
 * Trả về danh sách đã sắp theo độ chắc giảm dần; rỗng nghĩa là không có luật
 * nào khớp, HOẶC luật khớp nhưng database không có nhánh tương ứng.
 *
 * `categories` là tuỳ chọn để không phá call-site cũ, nhưng THIẾU NÓ thì phần
 * lớn luật không khớp được với cây hiện tại — tên môn học thật nằm ở tầng
 * chương. Xem khối chú thích đầu file.
 */
export function suggestTopics(
  content: string,
  topics: TopicLike[],
  categories: CategoryLike[] = [],
): Suggestion[] {
  const text = normalizeQuestion(content)
  if (!text) return []

  const foldedTopics = topics.map((topic) => ({ topic, folded: foldVietnamese(topic.name) }))
  const foldedCategories = categories.map((category) => ({
    category,
    folded: foldVietnamese(category.name),
  }))
  const topicById = new Map(topics.map((topic) => [topic.id, topic]))
  const suggestions: Suggestion[] = []

  for (const rule of RULES) {
    if (isExcluded(rule, text)) continue
    if (rule.requireAny && !rule.requireAny.some((pattern) => pattern.test(text))) continue
    const hits = rule.match.filter((pattern) => pattern.test(text)).length
    if (hits === 0) continue

    /* Tìm nhánh THẬT khớp gợi ý — chương trước, chủ đề sau. Chương cụ thể hơn
       nên nó thắng: gợi ý tới tận chương thì người duyệt chỉ việc tick, còn gợi
       ý tới chủ đề thì vẫn phải tự tìm chương. */
    let topicId: string | null = null
    let topicName = ''
    let categoryId: string | null = null
    let categoryName: string | null = null

    /*
      NHIỀU CHƯƠNG CÙNG KHỚP THÌ KHÔNG CHỌN CHƯƠNG NÀO.

      Bản đầu dùng `.find()` — lấy chương ĐẦU TIÊN khớp bất kỳ hint nào. Thứ tự
      mảng `categories` là thứ tự database trả về, tức tuỳ ý, nên đó là chọn bừa.

      Đo được hậu quả trên 1324 câu đã phân loại: hàng rào báo mâu thuẫn 43%, mà
      dòng đầu bảng là 309 câu "Một số yếu tố giải tích" bị đòi đổi sang "Đạo hàm
      (Lớp 11)" — hai chương đều khớp (`giải tích` và `đạo hàm`), và cái nào đứng
      trước trong mảng thì thắng. Tương tự 71 câu Thống kê bị đòi đổi sang Xác
      suất vì rule có cả hai hint.

      Khớp nhiều nghĩa là luật KHÔNG phân biệt được — đúng lúc phải im lặng, chứ
      không phải lúc đoán. Rơi xuống tầng chủ đề; chủ đề cũng nhập nhằng thì bỏ
      hẳn luật này.
    */
    const catHints = (rule.categoryHints ?? []).map(foldVietnamese)
    const catMatches = catHints.length
      ? foldedCategories.filter((entry) => catHints.some((hint) => entry.folded.includes(hint)))
      : []
    const catHit = catMatches.length === 1 ? catMatches[0] : undefined

    if (catHit) {
      const parent = topicById.get(catHit.category.topic_id)
      // Chương mồ côi (chủ đề cha không có trong danh sách) thì bỏ qua: ghi một
      // `category_id` mà không có `topic_id` là để lại dữ liệu nửa vời.
      if (parent) {
        topicId = parent.id
        topicName = parent.name
        categoryId = catHit.category.id
        categoryName = catHit.category.name
      }
    }

    if (!topicId) {
      /* Cùng lý do như ở tầng chương: khớp nhiều chủ đề là không phân biệt được.
         Ngoại lệ DUY NHẤT — nhiều chương cùng khớp nhưng chúng CÙNG một chủ đề
         thì chủ đề vẫn chắc chắn, chỉ là chưa biết chương nào. */
      const parentsOfMatches = new Set(catMatches.map((entry) => entry.category.topic_id))
      if (catMatches.length > 1 && parentsOfMatches.size === 1) {
        const parent = topicById.get([...parentsOfMatches][0])
        if (parent) {
          topicId = parent.id
          topicName = parent.name
        }
      }
    }

    if (!topicId) {
      const topHints = (rule.topicHints ?? []).map(foldVietnamese)
      const topMatches = topHints.length
        ? foldedTopics.filter((entry) => topHints.some((hint) => entry.folded.includes(hint)))
        : []
      if (topMatches.length !== 1) continue
      topicId = topMatches[0].topic.id
      topicName = topMatches[0].topic.name
    }

    const existing = suggestions.find((item) => item.topicId === topicId && item.categoryId === categoryId)
    if (existing) {
      existing.score += hits
      existing.signals.push(rule.label)
      continue
    }

    suggestions.push({ topicId, topicName, categoryId, categoryName, signals: [rule.label], score: hits })
  }

  /* Gợi ý có chương xếp trên gợi ý chỉ có chủ đề khi điểm bằng nhau: cùng độ
     chắc thì cái cụ thể hơn có ích hơn. */
  return suggestions.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score
    return Number(Boolean(right.categoryId)) - Number(Boolean(left.categoryId))
  })
}

/**
 * Gợi ý DUY NHẤT, hoặc `null` khi máy không đủ chắc.
 *
 * Trả `null` khi hai nhánh khác nhau cùng điểm cao nhất: một câu hình chóp đặt
 * trong `Oxyz` khớp cả hai mạch, và đoán bừa một trong hai chính là kiểu sai mà
 * đợt phân loại này đang đi dọn. Không chắc thì để người soạn quyết.
 */
export function suggestTopic(
  content: string,
  topics: TopicLike[],
  categories: CategoryLike[] = [],
): Suggestion | null {
  const all = suggestTopics(content, topics, categories)
  if (all.length === 0) return null
  if (all.length > 1 && all[0].score === all[1].score && !all[0].categoryId) return null
  if (all.length > 1 && all[0].score === all[1].score && all[1].categoryId) return null
  return all[0]
}

/**
 * HÀNG RÀO CHẶN AI: gợi ý của model có mâu thuẫn với bằng chứng hiển nhiên không.
 *
 * Trả về câu giải thích khi mâu thuẫn, `null` khi không có gì để nói.
 *
 * VÌ SAO CẦN, TRONG KHI ĐÃ CÓ "LUẬT CHẠY TRƯỚC". Luật chỉ chặn được câu mà nó
 * kết luận CHẮC CHẮN; câu nào luật trả `null` vẫn đi xuống AI, và ở đó model
 * tự do chọn bất cứ nhánh nào trong cây. Đo trên ngân hàng thật: câu ghi thẳng
 * "cấp số cộng, công sai d = 2" bị xếp vào "Thống kê liên tục". Không có tầng
 * nào nói "không" với chuyện đó.
 *
 * Hàng rào này KHÔNG cố sửa gợi ý — nó chỉ TỪ CHỐI. Sửa hộ model là đoán thay
 * nó, mà đoán chính là thứ đang hỏng; từ chối thì câu rơi về nhóm "máy chịu" và
 * người soạn quyết, đúng như thiết kế.
 */
export function findRuleConflict(
  content: string,
  chosen: { topicId: string | null; categoryId: string | null },
  topics: TopicLike[],
  categories: CategoryLike[] = [],
): string | null {
  if (!chosen.topicId) return null

  /* Dùng `suggestTopic`, KHÔNG dùng `suggestTopics()[0]`.

     Hai hàm khác nhau ở đúng chỗ quan trọng: `suggestTopic` TỪ CHỐI khi hai mạch
     ngang điểm, còn `[0]` thì cứ lấy cái đầu. Bản trước lấy `[0]`, nên hàng rào
     phản đối dựa trên một gợi ý mà chính lớp luật không dám đưa ra — đo được:
     nó đòi kéo câu hình chóp ra khỏi Hình học không gian trong khi `suggestTopic`
     trả `null` cho đúng câu đó.

     Hàng rào không được phép chắc chắn hơn thứ nó dựa vào. */
  const best = suggestTopic(content, topics, categories)
  if (!best) return null

  /* Chỉ chặn khi luật CHẮC CHẮN. Một dấu hiệu đơn lẻ có thể là trùng hợp; từ
     hai dấu hiệu trở lên, hoặc một dấu hiệu ở tầng chương, thì nội dung đã nói
     rõ nó thuộc mạch nào. */
  const confident = best.score >= 2 || Boolean(best.categoryId)
  if (!confident) return null

  if (best.categoryId && chosen.categoryId && chosen.categoryId !== best.categoryId) {
    return `Luật đọc ra mạch "${best.signals.join(', ')}" (chương "${best.categoryName}"), khác với chương AI chọn.`
  }
  if (chosen.topicId !== best.topicId) {
    return `Luật đọc ra mạch "${best.signals.join(', ')}" thuộc chủ đề "${best.topicName}", khác với chủ đề AI chọn.`
  }
  return null
}
