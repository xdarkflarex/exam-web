/**
 * Danh mục trang quản trị: nguồn chung cho thanh bên (`AdminSidebar`) và bảng
 * lệnh Ctrl K (`CommandPalette`). Thêm trang mới thì thêm ở đây, hai nơi cùng có.
 *
 * Gom nhóm theo việc thay vì một danh sách phẳng 22 dòng. Bối cảnh: một giáo
 * viên duy nhất. Nhóm "Dạy học" là việc hằng ngày nên luôn mở; hai nhóm cuối thu
 * gọn mặc định vì chỉ chạm tới thỉnh thoảng.
 * Xem docs/STUDENT_SKILL_TREE_REDESIGN.md mục 3.6.
 */

import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  CopyCheck,
  FileCode,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderInput,
  Globe,
  GraduationCap,
  HelpCircle,
  Image,
  LayoutDashboard,
  Link2,
  Megaphone,
  MessageSquare,
  Network,
  PenLine,
  ScanSearch,
  School,
  Settings,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react'

export interface AdminMenuItem {
  label: string
  href: string
  icon: typeof LayoutDashboard
  /** Route con của một mục khác: chỉ sáng khi khớp chính xác tiền tố của chính nó. */
  child?: boolean
  /** Số việc chờ hiện cạnh nhãn, lấy từ `useAdminInbox`. */
  badge?: 'essays' | 'homeworkEssays' | 'feedbacks' | 'enrollments'
  /** Từ khác thầy có thể gõ để tìm trang này trong bảng lệnh. */
  keywords?: string
}

export interface AdminMenuGroup {
  id: string
  label: string
  items: AdminMenuItem[]
  /** Nhóm dùng hằng ngày thì mở sẵn. */
  defaultOpen: boolean
}

/** Mục đứng ngoài mọi nhóm, luôn ở trên cùng. */
export const overviewItem: AdminMenuItem = {
  label: 'Tổng quan',
  href: '/admin',
  icon: LayoutDashboard,
  keywords: 'dashboard việc cần xử lý',
}

export const menuGroups: AdminMenuGroup[] = [
  {
    id: 'teaching',
    label: 'Dạy học',
    defaultOpen: true,
    items: [
      { label: 'Đề thi', href: '/admin/exams', icon: FileText, keywords: 'thi thử ôn tập công khai riêng xuất bản' },
      { label: 'Câu hỏi', href: '/admin/questions', icon: HelpCircle, keywords: 'ngân hàng câu hỏi' },
      { label: 'Gom nguồn câu hỏi', href: '/admin/questions/sources', icon: FolderInput, child: true },
      { label: 'Câu trùng', href: '/admin/questions/duplicates', icon: CopyCheck, child: true, keywords: 'trùng lặp quét gộp câu hỏi' },
      { label: 'Rà soát bằng AI', href: '/admin/questions/audit', icon: ScanSearch, child: true },
      { label: 'Bài tập về nhà', href: '/admin/homework', icon: ClipboardList, badge: 'homeworkEssays', keywords: 'btvn giao bài' },
      { label: 'Lý thuyết', href: '/admin/theories', icon: BookOpen, keywords: 'kiến thức bài học' },
      { label: 'Cây SGK và câu hỏi', href: '/admin/knowledge-links', icon: Link2 },
    ],
  },
  {
    id: 'students',
    label: 'Học sinh',
    defaultOpen: true,
    items: [
      { label: 'Học sinh', href: '/admin/students', icon: Users },
      { label: 'Kết quả ôn tập', href: '/admin/practice-results', icon: ClipboardCheck, keywords: 'điểm' },
      { label: 'Lớp học', href: '/admin/classes', icon: School },
      { label: 'Thống kê', href: '/admin/analytics', icon: BarChart3, badge: 'essays', keywords: 'phân tích biểu đồ kết quả lớp' },
      { label: 'Góp ý', href: '/admin/feedback', icon: MessageSquare, badge: 'feedbacks', keywords: 'phản hồi báo lỗi' },
    ],
  },
  {
    id: 'public',
    label: 'Nội dung công khai',
    defaultOpen: false,
    items: [
      { label: 'Landing Page', href: '/admin/landing', icon: Globe, keywords: 'trang chủ đếm ngược' },
      { label: 'Bài viết', href: '/admin/posts', icon: PenLine, keywords: 'tin tức' },
      { label: 'Thư viện media', href: '/admin/media', icon: Image, keywords: 'ảnh hình' },
      { label: 'Thông báo', href: '/admin/announcements', icon: Megaphone },
      { label: 'Đơn đăng ký học', href: '/admin/enrollments', icon: UserPlus, badge: 'enrollments', keywords: 'tuyển sinh' },
    ],
  },
  {
    id: 'system',
    label: 'Hệ thống',
    defaultOpen: false,
    items: [
      { label: 'Tài khoản', href: '/admin/users', icon: GraduationCap, keywords: 'đặt lại mật khẩu' },
      { label: 'Phân quyền', href: '/admin/access', icon: ShieldCheck, keywords: 'gói cơ bản đầy đủ' },
      // Trang vận hành, không phải trang dạy học: nó theo dõi chi phí và tỷ lệ
      // giáo viên phải chấm đè điểm AI, tức là để quyết định có tin worker hay không.
      { label: 'Chấm AI (tự luận)', href: '/admin/essay-ai', icon: Sparkles, keywords: 'chi phí deepseek' },
      { label: 'Template LaTeX', href: '/admin/latex-templates', icon: FileCode },
      { label: 'Xuất báo cáo', href: '/admin/reports', icon: FileSpreadsheet, keywords: 'excel' },
      { label: 'Cài đặt', href: '/admin/settings', icon: Settings, keywords: 'otp hết phiên' },
    ],
  },
]

/** Việc làm ngay, không có chỗ trên thanh bên. Chỉ hiện trong bảng lệnh. */
export const quickTasks: AdminMenuItem[] = [
  { label: 'Tạo đề thi', href: '/admin/exams/create', icon: FilePlus2, keywords: 'thêm đề mới' },
  { label: 'Duyệt bài tự luận', href: '/admin/analytics?tab=exams', icon: PenLine, keywords: 'chấm bài chờ duyệt' },
  { label: 'Học sinh cần hỗ trợ', href: '/admin/analytics?tab=students', icon: Users, keywords: 'yếu bỏ trắng chưa làm' },
  { label: 'Tạo bài tập về nhà', href: '/admin/homework/create', icon: ClipboardList, keywords: 'btvn giao bài mới' },
  { label: 'Soạn câu tự luận', href: '/admin/questions/essay/new', icon: PenLine, keywords: 'thêm câu hỏi essay rubric' },
  { label: 'Nhập lý thuyết từ LaTeX', href: '/admin/theories/import', icon: FileUp, keywords: 'tex import' },
  { label: 'Viết bài mới', href: '/admin/posts/new', icon: PenLine, keywords: 'bài viết tin tức' },
  { label: 'Xem như học sinh', href: '/learn', icon: Network },
]
