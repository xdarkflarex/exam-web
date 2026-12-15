/**
 * Chữ tiếng Việt trên màn hình máy (SETUP → Language → Tiếng Việt).
 *
 * Mục đánh dấu ✓ chép từ fx-580VN X Emulator ngày 2026-12-15, kể cả cách viết
 * tắt của máy ("Ký hiệu kthuật", "Số tphân thoàn"). Mục không đánh dấu là tự dịch,
 * chưa đối chiếu.
 */

const VI: Record<string, string> = {
  // MENU ✓
  Calculate: 'Ptính thường',
  Complex: 'Số phức',
  'Base-N': 'Hệ đếm cơ số N',
  Matrix: 'Ma trận',
  Vector: 'Vectơ',
  Statistics: 'Thống kê',
  Distribution: 'Phân phối',
  Table: 'Bảng giá trị',
  'Equation/Func': 'Ptrình/HệPtrình',
  Inequality: 'Bất Ptrình',
  Verify: 'Đúng/Sai',
  Ratio: 'Tỉ lệ thức',
  // SETUP ✓
  'Input/Output': 'Nhập/Xuất',
  'Angle Unit': 'Đơn vị góc',
  'Number Format': 'Định dạng số',
  'Engineer Symbol': 'Ký hiệu kthuật',
  'Fraction Result': 'Kết quả phân số',
  'Recurring Dec': 'Số tphân thoàn',
  'Decimal Mark': 'Dấu thập phân',
  'Digit Separator': 'Dấu cách 3 chsố',
  Language: 'Ngôn ngữ',
  Fix: 'Chọn số tp(Fix)',
  Sci: 'Dạng a×10ⁿ(Sci)',
  Norm: 'Viết sbt (Norm)',
  On: 'Mở',
  Off: 'Tắt',
  // OPTN ✓
  'Hyperbolic Func': 'Hàm Hyperbolic',
  // Lỗi ✓ (Math ERROR); các lỗi khác tự dịch
  'Math ERROR': 'Lỗi phép tính',
  '[AC] :Cancel': '[AC] :Hủy',
  '[◀][▶]:Goto': '[◀][▶]:Đi đến',
  'Syntax ERROR': 'Lỗi cú pháp',
  'Dimension ERROR': 'Lỗi kích thước',
  'Argument ERROR': 'Lỗi đối số',
  'Range ERROR': 'Lỗi phạm vi',
  'Can’t Solve': 'Không giải được',
  'Time Out': 'Quá thời gian',
  'Variable ERROR': 'Lỗi biến',
  // Phân phối ✓
  'Normal PD': 'Mđộ xsuất chuẩn',
  'Normal CD': 'Pp tlũy chuẩn',
  'Inverse Normal': 'Ngược pptlchuẩn',
  'Binomial PD': 'Xsuất nhị thức',
  'Binomial CD': 'Pp tlũy nhithức',
  'Poisson PD': 'Xsuất Poisson',
  'Poisson CD': 'Pp tlũy Poisson',
  List: 'Danh sách',
  Variable: 'Biến',
  // Phương trình ✓
  'Simul Equation': 'Hệ phương trình',
  Polynomial: 'Phương trình',
  'Number of Unknowns?': 'Số lượng ẩn số?',
  'Degree?': 'đa thức bậc?',
  'Select 2~4': 'Chọn 2~4',
  // Tự dịch, chưa đối chiếu
  'Select 1~4': 'Chọn 1~4',
  'Select 2~3': 'Chọn 2~3',
  'Number of Rows?': 'Số hàng?',
  'Number of Columns?': 'Số cột?',
  'Dimension?': 'Số chiều?',
  'Polynomial Degree?': 'Đa thức bậc?',
  'Frequency?': 'Tần số?',
  'Complex Roots': 'Nghiệm phức',
  Degree: 'Độ',
  Radian: 'Radian',
  Gradian: 'Grad',
  Dot: 'Dấu chấm',
  Comma: 'Dấu phẩy',
  'Select Type': 'Chọn loại',
  Data: 'Dữ liệu',
  Editor: 'Bảng dữ liệu',
  '1-Variable Calc': 'Tính 1 biến',
  '2-Variable Calc': 'Tính 2 biến',
  'Regression Calc': 'Tính hồi quy',
  'Statistics Calc': 'Tính thống kê',
  Summation: 'Tổng',
  'Min/Max': 'Nhỏ/Lớn nhất',
  Regression: 'Hồi quy',
  'Define Matrix': 'Định nghĩa MT',
  'Edit Matrix': 'Sửa ma trận',
  Determinant: 'Định thức',
  Transposition: 'Chuyển vị',
  Identity: 'Ma trận đvị',
  'Define Vector': 'Định nghĩa vectơ',
  'Edit Vector': 'Sửa vectơ',
  'Dot Product': 'Tích vô hướng',
  Angle: 'Góc',
  'Unit Vector': 'Vectơ đơn vị',
  Argument: 'Acgumen',
  Conjugate: 'Số phức liên hợp',
  'Real Part': 'Phần thực',
  'Imaginary Part': 'Phần ảo',
  'Polar Coord (▸r∠θ)': 'Toạ độ cực (▸r∠θ)',
  'Rectangular Coord (▸a+bi)': 'Dạng đại số (▸a+bi)',
  'No Solution': 'Vô nghiệm',
  'Infinite Solution': 'Vô số nghiệm',
  'No Real Roots': 'Không có nghiệm thực',
  'All Real Numbers': 'Mọi số thực',
  TRUE: 'ĐÚNG',
  FALSE: 'SAI',
  ERROR: 'LỖI',
  Reset: 'Đặt lại',
  'Setup Data': 'Dữ liệu cài đặt',
  'Variable Memory': 'Bộ nhớ biến',
  'Initialize All': 'Khởi tạo tất cả',
  'Reset Setup?': 'Đặt lại cài đặt?',
  'Clear Variables?': 'Xoá biến nhớ?',
  'Initialize All?': 'Khởi tạo tất cả?',
  'Reset Setup': 'Đã đặt lại cài đặt',
  'Clear Memory': 'Đã xoá bộ nhớ',
  '[=] :Yes': '[=] :Có',
  '[AC]:Cancel': '[AC]:Hủy',
  'Press [AC] Key': 'Nhấn phím [AC]',
  'Table Range': 'Phạm vi bảng',
  Start: 'Bắt đầu',
  End: 'Kết thúc',
  Step: 'Bước',
  'Min of y=ax²+bx+c': 'GTNN của y=ax²+bx+c',
  'Max of y=ax²+bx+c': 'GTLN của y=ax²+bx+c',
}

export type Lang = 'en' | 'vi'

export function tr(text: string, lang: Lang): string {
  if (lang === 'en') return text
  if (VI[text]) return VI[text]
  const m = /^(Matrix|Vector) ([A-D])$/.exec(text)
  if (m) return `${m[1] === 'Matrix' ? 'Ma trận' : 'Vectơ'} ${m[2]}`
  const s = /^Solve for (.+)$/.exec(text)
  if (s) return `Giải tìm ${s[1]}`
  const u = /^(\d) unknowns$/.exec(text)
  if (u) return `Hệ ${u[1]} ẩn`
  return text
}
