/**
 * Câu hỏi TỰ SOẠN cho kiểm thử bộ dò trùng.
 *
 * Kho mã này công khai trên GitHub: không chép câu hỏi và đáp án của ngân hàng
 * thật vào đây. Muốn kiểm trên kho thật thì chạy `questions:duplicates:check`,
 * dữ liệu ở lại trên máy.
 */

import type { DuplicateQuestion } from '../../src/lib/questions/duplicates/features.ts'

/** Phương án đúng viết sau dấu `*`. */
const options = (...list: string[]) =>
  list.map((text) => ({ content: text.replace(/^\*/, ''), is_correct: text.startsWith('*') }))

const choice = (id: string, content: string, answers: string[], tikz_code?: string): DuplicateQuestion => ({
  id, question_type: 'multiple_choice', content, tikz_code, answers: options(...answers),
})
const trueFalse = (id: string, content: string, statements: string[], tikz_code?: string): DuplicateQuestion => ({
  id, question_type: 'true_false', content, tikz_code, answers: options(...statements),
})
const short = (id: string, content: string, answer: string, tikz_code?: string): DuplicateQuestion => ({
  id, question_type: 'short_answer', content, tikz_code, answers: [{ content: answer, is_correct: true }],
})
const essay = (id: string, content: string): DuplicateQuestion => ({
  id, question_type: 'essay', content, answers: [],
})

export const VARIATION_TABLE = String.raw`
\begin{tikzpicture}
\tkzTabInit[nocadre=false,lgt=1.2,espcl=2]
{$x$ /0.7,$y'$ /0.7,$y$ /2}
{$-\infty$,$-1$,$2$,$+\infty$}
\tkzTabLine{,+,$0$,-,$0$,+,}
\tkzTabVar{-/ $-\infty$ ,+/ $3$ ,-/ $-1$ ,+/ $+\infty$}
\end{tikzpicture}`

export const PARABOLA = String.raw`
\begin{tikzpicture}[scale=0.8,>=stealth]
\draw[->] (-1.5,0)--(3.5,0) node[below]{$x$};
\draw[->] (0,-1.5)--(0,4) node[left]{$y$};
\draw[smooth,samples=100,domain=-1:3] plot(\x,{(\x)^2-2*(\x)});
\node at (1,-1.3) {$-1$};
\end{tikzpicture}`

export const QUESTIONS: readonly DuplicateQuestion[] = [
  choice(
    'tn-tiem-can',
    String.raw`(Sở Hà Nội - Lần 1 - 2026) Cho hàm số $y=\dfrac{2x-1}{x+3}$. Đường tiệm cận đứng của đồ thị hàm số đã cho có phương trình là`,
    [String.raw`*$x=-3$`, '$x=3$', '$y=2$', '$y=-3$']
  ),
  choice(
    'tn-nguyen-ham',
    'Họ tất cả các nguyên hàm của hàm số $f(x)=3x^2-4x+5$ là',
    ['*$x^3-2x^2+5x+C$', '$x^3-4x^2+5x+C$', '$6x-4+C$', '$x^3+2x^2+5x+C$']
  ),
  choice(
    'tn-phap-tuyen',
    'Trong không gian $Oxyz$, cho mặt phẳng $(P): 3x-2y+z-7=0$. Vectơ nào dưới đây là một vectơ pháp tuyến của $(P)$?',
    [String.raw`*$\vec{n}=(3;-2;1)$`, String.raw`$\vec{n}=(3;2;1)$`, String.raw`$\vec{n}=(-2;1;-7)$`, String.raw`$\vec{n}=(3;-2;-7)$`]
  ),
  choice(
    'tn-cap-so-cong',
    'Cho cấp số cộng $(u_n)$ có $u_1=4$ và công sai $d=3$. Giá trị của $u_{10}$ bằng',
    ['*$31$', '$34$', '$28$', '$30$']
  ),
  choice(
    'tn-bat-phuong-trinh',
    String.raw`Tập nghiệm của bất phương trình $\log_3(x-2)\le 2$ là`,
    ['*$(2;11]$', String.raw`$(-\infty;11]$`, '$[2;11]$', '$(2;8]$']
  ),
  choice(
    'tn-the-tich',
    'Cho khối chóp $S.ABC$ có đáy là tam giác vuông tại $B$, $AB=3a$, $BC=4a$, $SA$ vuông góc với mặt phẳng đáy và $SA=5a$. Thể tích của khối chóp đã cho bằng',
    ['*$10a^3$', '$30a^3$', '$20a^3$', '$60a^3$']
  ),
  choice(
    'tn-tu-phan-vi',
    String.raw`Thống kê thời gian tự học mỗi ngày (đơn vị: phút) của $40$ học sinh được cho trong bảng sau:

| Thời gian | $[0;20)$ | $[20;40)$ | $[40;60)$ | $[60;80)$ | $[80;100)$ |
|---|---|---|---|---|---|
| Số học sinh | $5$ | $9$ | $12$ | $10$ | $4$ |

Tứ phân vị thứ nhất của mẫu số liệu ghép nhóm trên thuộc nhóm nào?`,
    ['*$[20;40)$', '$[0;20)$', '$[40;60)$', '$[60;80)$']
  ),
  choice(
    'tn-bang-bien-thien',
    'Cho hàm số $y=f(x)$ có bảng biến thiên như hình vẽ bên dưới. Giá trị cực đại của hàm số đã cho bằng',
    ['*$3$', '$-1$', '$2$', '$0$'],
    VARIATION_TABLE
  ),
  choice(
    'tn-xac-suat',
    String.raw`Cho hai biến cố độc lập $A$ và $B$ với $P(A)=0{,}4$ và $P(B)=0{,}5$. Xác suất $P(A\cup B)$ bằng`,
    ['*$0{,}7$', '$0{,}9$', '$0{,}2$', '$0{,}1$']
  ),
  choice(
    'tn-tich-phan',
    String.raw`Cho $\int_{1}^{4} f(x)\,dx=6$ và $\int_{1}^{4} g(x)\,dx=-2$. Tích phân $\int_{1}^{4}\left[2f(x)-g(x)\right]dx$ bằng`,
    ['*$14$', '$10$', '$8$', '$16$']
  ),
  choice(
    'tn-menh-de',
    'Cho hàm số $y=x^3-12x+5$. Mệnh đề nào dưới đây đúng?',
    [
      '*Hàm số nghịch biến trên khoảng $(-2;2)$',
      'Hàm số đồng biến trên khoảng $(-2;2)$',
      String.raw`Hàm số nghịch biến trên khoảng $(-\infty;-2)$`,
      String.raw`Hàm số nghịch biến trên khoảng $(2;+\infty)$`,
    ]
  ),
  trueFalse(
    'ds-chuyen-dong',
    'Một chất điểm chuyển động theo phương trình $s(t)=-t^3+9t^2+21t$, trong đó $t$ tính bằng giây và $s$ tính bằng mét. Xét tính đúng sai của các mệnh đề sau:',
    [
      '*Vận tốc của chất điểm tại thời điểm $t$ là $v(t)=-3t^2+18t+21$.',
      '*Vận tốc ban đầu của chất điểm bằng $21$ m/s.',
      'Vận tốc lớn nhất của chất điểm bằng $45$ m/s.',
      '*Chất điểm dừng lại tại thời điểm $t=7$ giây.',
    ]
  ),
  trueFalse(
    'ds-hinh-chop',
    String.raw`Cho hình chóp $S.ABCD$ có đáy $ABCD$ là hình vuông cạnh $a$, $SA\perp(ABCD)$ và $SA=a\sqrt{2}$. Các khẳng định sau đúng hay sai?`,
    [
      '*Đường thẳng $BC$ vuông góc với mặt phẳng $(SAB)$.',
      String.raw`*Góc giữa đường thẳng $SC$ và mặt phẳng $(ABCD)$ bằng $45^\circ$.`,
      String.raw`Thể tích của khối chóp $S.ABCD$ bằng $a^3\sqrt{2}$.`,
      String.raw`*Khoảng cách từ điểm $A$ đến mặt phẳng $(SCD)$ bằng $\dfrac{a\sqrt{6}}{3}$.`,
    ]
  ),
  trueFalse(
    'ds-lay-bi',
    'Một hộp có $5$ viên bi đỏ và $7$ viên bi xanh. Lấy ngẫu nhiên đồng thời $3$ viên bi từ hộp đó.',
    [
      '*Số phần tử của không gian mẫu là $220$.',
      String.raw`*Xác suất để lấy được ba viên bi đỏ là $\dfrac{1}{22}$.`,
      String.raw`*Xác suất để lấy được ít nhất một viên bi xanh là $\dfrac{21}{22}$.`,
      String.raw`Xác suất để lấy được đúng hai viên bi xanh là $\dfrac{7}{11}$.`,
    ]
  ),
  trueFalse(
    'ds-ham-so',
    String.raw`Cho hàm số $f(x)=2x+\cos x$.`,
    [
      String.raw`*Hàm số $F(x)=x^2+\sin x$ là một nguyên hàm của $f(x)$.`,
      String.raw`*$\int_{0}^{\pi} f(x)\,dx=\pi^2$.`,
      String.raw`Đạo hàm của hàm số đã cho là $f'(x)=2+\sin x$.`,
      "*Phương trình $f'(x)=0$ vô nghiệm.",
    ]
  ),
  short(
    'tl-loi-nhuan',
    'Một tiệm bánh bán mỗi ngày được $50$ chiếc bánh với giá $40$ nghìn đồng một chiếc. Mỗi lần giảm giá $1$ nghìn đồng thì tiệm bán thêm được $5$ chiếc. Biết chi phí làm mỗi chiếc bánh là $20$ nghìn đồng. Lợi nhuận lớn nhất mỗi ngày của tiệm bánh bằng bao nhiêu nghìn đồng?',
    '1125'
  ),
  short(
    'tl-khoang-cach',
    'Trong không gian $Oxyz$, khoảng cách từ điểm $M(2;-1;4)$ đến mặt phẳng $(Q): 2x-y+2z+5=0$ bằng bao nhiêu?',
    '6'
  ),
  short(
    'tl-vi-khuan',
    String.raw`Một quần thể vi khuẩn ban đầu có $500$ con và sau mỗi giờ tăng thêm $20\%$. Hỏi sau bao nhiêu giờ thì quần thể đó có $3000$ con? (Kết quả làm tròn đến hàng phần trăm.)`,
    '9,83'
  ),
  short(
    'tl-dien-tich',
    'Một mảnh vườn có dạng hình phẳng giới hạn bởi một parabol và trục hoành như hình vẽ, đơn vị trên mỗi trục là mét. Diện tích của mảnh vườn bằng bao nhiêu mét vuông? (Kết quả làm tròn đến hàng phần chục.)',
    '1,3',
    PARABOLA
  ),
  essay('tu-khao-sat', 'Khảo sát sự biến thiên và vẽ đồ thị của hàm số $y=x^3-6x^2+9x+1$.'),
  essay(
    'tu-tam-giac',
    String.raw`Cho tam giác $ABC$ có $AB=5$, $AC=8$ và $\widehat{BAC}=60^\circ$. Tính độ dài cạnh $BC$ và bán kính đường tròn ngoại tiếp tam giác $ABC$.`
  ),
]

/** Lấy một câu theo mã, có thể đổi vài trường. */
export function question(id: string, changes: Partial<DuplicateQuestion> = {}): DuplicateQuestion {
  const found = QUESTIONS.find((item) => item.id === id)
  if (!found) throw new Error(`Không có câu mẫu ${id}`)
  return { ...found, ...changes }
}
