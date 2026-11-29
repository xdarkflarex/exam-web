#!/usr/bin/env node
/**
 * Supabase GIẢ chạy trên máy, đủ cho luồng học sinh: trang chủ → đăng ký →
 * đăng nhập → danh sách đề → chuẩn bị → làm bài → nộp → xem kết quả.
 *
 * VÌ SAO CẦN: container của phiên làm việc không có `.env` của Primary, nên
 * không có cách nào chạm vào database thật — mà quay video luồng thi thì phải
 * có backend trả lời. File này nói đúng phương ngữ PostgREST + GoTrue mà
 * `supabase-js` gửi đi, nên APP KHÔNG BỊ SỬA MỘT DÒNG NÀO để quay.
 *
 * NÓ CHỨNG MINH ĐƯỢC GÌ: giao diện, điều hướng, thông báo lỗi, và các cổng chặn
 * mà client phải xử lý. NÓ KHÔNG CHỨNG MINH: RLS thật, transaction thật, hiệu
 * năng thật. Những thứ đó chỉ Primary trả lời được.
 *
 * Hai công tắc mô phỏng đúng trạng thái production hôm nay:
 *   MOCK_ACCESS_TIER=basic|full     gói quyền của tài khoản mới (production: basic)
 *   MOCK_ANON_GRADE=0|1             anon có được SELECT cột `exams.grade` không
 *                                   (production hôm nay: 0 — chưa cấp)
 *   MOCK_ANON_PRACTICE=0|1          anon có thấy đề ôn tập không
 *                                   (production hôm nay: 0 — policy chỉ cho simulation)
 *
 * Công tắc dữ liệu, không mô phỏng production:
 *   MOCK_UI_DEMO=1                  nạp thêm `mock-supabase-ui-demo.mjs`: dữ liệu bịa
 *                                   đủ để chụp mọi trang khu học sinh, kể cả năm trạng
 *                                   thái của trang kết quả (`/result/demo-*`)
 *   MOCK_EMPTY=1                    (cùng MOCK_UI_DEMO) tài khoản không có bài tập,
 *                                   không có lịch sử — để chụp trạng thái rỗng
 */

import http from 'node:http'
import { randomUUID } from 'node:crypto'

const PORT = Number(process.env.MOCK_PORT || 54321)
/** Id dạng UUID như Supabase thật — `auth.admin.updateUserById` từ chối id khác. */
const STUDENT_ID = '5a1d7c3e-0000-4000-8000-000000000001'
const ADMIN_ID = '5a1d7c3e-0000-4000-8000-0000000000ad'
const TEACHER_ID = '5a1d7c3e-0000-4000-8000-0000000000ee'
const SERVICE_KEY = process.env.MOCK_SERVICE_KEY || 'service-key-mock'
/** Mô phỏng chính sách mật khẩu của project Supabase (mặc định thật: 6 ký tự). */
const MIN_PASSWORD_LENGTH = Number(process.env.MOCK_MIN_PASSWORD_LENGTH || 6)
const ANON_GRADE = process.env.MOCK_ANON_GRADE === '1'
const ANON_PRACTICE = process.env.MOCK_ANON_PRACTICE === '1'
const DEFAULT_TIER = process.env.MOCK_ACCESS_TIER === 'full' ? 'full' : 'basic'

/** Cột mà `20260722:3339` cấp cho anon trên `exams`. Thiếu `grade`, thiếu `description`. */
const ANON_EXAM_COLUMNS = new Set([
  'id', 'title', 'subject', 'duration', 'is_published', 'exam_mode', 'created_at',
  ...(ANON_GRADE ? ['grade', 'description'] : []),
])

const now = () => new Date().toISOString()
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString()

// ───────────────────────────────────────────────────────────────── dữ liệu giả

const db = {
  classes: [
    { id: 'class_12a1', name: '12A1', grade: 12, teacher_id: 'teacher-1', student_count: 18 },
    { id: 'class_11a2', name: '11A2', grade: 11, teacher_id: 'teacher-1', student_count: 14 },
    { id: 'class_10a3', name: '10A3', grade: 10, teacher_id: 'teacher-1', student_count: 11 },
  ],
  profiles: [
    {
      id: STUDENT_ID, email: 'hocsinh.cu@example.com', role: 'student',
      full_name: 'Nguyễn Văn An', school: 'THPT Bãi Cháy', class_id: 'class_12a1',
      grade: null, access_tier: DEFAULT_TIER, must_change_password: false,
      created_at: daysAgo(120), updated_at: daysAgo(3),
    },
    {
      id: TEACHER_ID, email: 'giaovien@example.com', role: 'teacher',
      full_name: 'Giáo viên Thử', school: null, class_id: null,
      grade: null, access_tier: 'full', must_change_password: false,
      created_at: daysAgo(300), updated_at: daysAgo(2),
    },
    {
      id: ADMIN_ID, email: 'admin@example.com', role: 'admin',
      full_name: 'Quản trị viên', school: null, class_id: null,
      grade: null, access_tier: 'full', must_change_password: false,
      created_at: daysAgo(400), updated_at: daysAgo(1),
    },
  ],
  exams: [
    {
      id: 'exam-tn-2026-l1', title: 'Đề thi thử TN THPT 2026 — Lần 1', subject: 'Toán',
      description: 'Cấu trúc 2025: 12 câu trắc nghiệm, 4 câu Đúng/Sai, 6 câu trả lời ngắn.',
      duration: 90, grade: 12, exam_mode: 'simulation', is_published: true,
      max_attempts: 1, class_id: null, start_time: null, end_time: null,
      total_score: 10, passing_score: 5, created_by: 'teacher-1', created_at: daysAgo(2),
      show_results_immediately: true, allow_review: true, scoring_profile: 'moet_standard',
    },
    {
      id: 'exam-nhanh-ham-so', title: 'Kiểm tra nhanh 20 phút — Hàm số và đồ thị', subject: 'Toán',
      description: 'Đề ngắn để làm thử: 1 câu trắc nghiệm, 1 câu Đúng/Sai, 1 câu trả lời ngắn.',
      duration: 20, grade: 12, exam_mode: 'simulation', is_published: true,
      max_attempts: 0, class_id: null, start_time: null, end_time: null,
      total_score: 10, passing_score: 5, created_by: 'teacher-1', created_at: daysAgo(5),
      show_results_immediately: true, allow_review: true, scoring_profile: 'moet_standard',
    },
    {
      id: 'exam-gk1-11', title: 'Đề giữa kì 1 — Lớp 11', subject: 'Toán',
      description: 'Dãy số, cấp số cộng, cấp số nhân, lượng giác.',
      duration: 90, grade: 11, exam_mode: 'simulation', is_published: true,
      max_attempts: 1, class_id: null, start_time: null, end_time: null,
      total_score: 10, passing_score: 5, created_by: 'teacher-1', created_at: daysAgo(12),
      show_results_immediately: true, allow_review: true, scoring_profile: 'moet_standard',
    },
    {
      id: 'exam-ck1-10', title: 'Đề cuối kì 1 — Lớp 10', subject: 'Toán',
      description: 'Mệnh đề, tập hợp, bất phương trình, thống kê.',
      duration: 90, grade: 10, exam_mode: 'simulation', is_published: true,
      max_attempts: 1, class_id: null, start_time: null, end_time: null,
      total_score: 10, passing_score: 5, created_by: 'teacher-1', created_at: daysAgo(20),
      show_results_immediately: true, allow_review: true, scoring_profile: 'moet_standard',
    },
    {
      id: 'exam-tn-2025-l3', title: 'Đề thi thử TN THPT 2025 — Lần 3', subject: 'Toán',
      description: null,
      duration: 90, grade: null, exam_mode: 'simulation', is_published: true,
      max_attempts: 1, class_id: null, start_time: null, end_time: null,
      total_score: 10, passing_score: 5, created_by: 'teacher-1', created_at: daysAgo(40),
      show_results_immediately: true, allow_review: true, scoring_profile: 'moet_standard',
    },
    {
      id: 'exam-on-tich-phan', title: 'Ôn tập Tích phân — làm lại tuỳ ý', subject: 'Toán',
      description: 'Không đồng hồ, không giới hạn lượt. Sai thì xem lời giải rồi làm lại.',
      duration: 0, grade: 12, exam_mode: 'practice', is_published: true,
      max_attempts: 0, class_id: null, start_time: null, end_time: null,
      total_score: 10, passing_score: 5, created_by: 'teacher-1', created_at: daysAgo(7),
      show_results_immediately: true, allow_review: true, scoring_profile: 'custom',
    },
    {
      id: 'exam-on-xac-suat', title: 'Ôn tập Xác suất có điều kiện', subject: 'Toán',
      description: 'Không đồng hồ, không giới hạn lượt.',
      duration: 0, grade: 11, exam_mode: 'practice', is_published: true,
      max_attempts: 0, class_id: null, start_time: null, end_time: null,
      total_score: 10, passing_score: 5, created_by: 'teacher-1', created_at: daysAgo(9),
      show_results_immediately: true, allow_review: true, scoring_profile: 'custom',
    },
    {
      id: 'exam-on-ham-so', title: 'Ôn tập Hàm số — 3 câu làm nhanh', subject: 'Toán',
      description: 'Ba câu đủ ba dạng: trắc nghiệm, Đúng/Sai, trả lời ngắn.',
      duration: 0, grade: 12, exam_mode: 'practice', is_published: true,
      max_attempts: 0, class_id: null, start_time: null, end_time: null,
      total_score: 10, passing_score: 5, created_by: 'teacher-1', created_at: daysAgo(4),
      show_results_immediately: true, allow_review: false, scoring_profile: 'custom',
    },
    {
      id: 'exam-nhap', title: 'Đề nháp chưa xuất bản — KHÔNG được lộ ra ngoài', subject: 'Toán',
      description: null,
      duration: 90, grade: 12, exam_mode: 'simulation', is_published: false,
      max_attempts: 1, class_id: null, start_time: null, end_time: null,
      total_score: 10, passing_score: 5, created_by: 'teacher-1', created_at: daysAgo(1),
      show_results_immediately: true, allow_review: true, scoring_profile: 'moet_standard',
    },
  ],
  topics: [
    { id: 't1', name: 'Hàm số và đồ thị', order_index: 1 },
    { id: 't2', name: 'Nguyên hàm — Tích phân', order_index: 2 },
    { id: 't3', name: 'Hình học không gian Oxyz', order_index: 3 },
    { id: 't4', name: 'Xác suất có điều kiện', order_index: 4 },
    { id: 't5', name: 'Dãy số — Cấp số', order_index: 5 },
    { id: 't6', name: 'Thống kê mẫu ghép nhóm', order_index: 6 },
  ],
  theories: Array.from({ length: 29 }, (_, i) => ({
    id: `theory-${i + 1}`, title: `Bài lý thuyết ${i + 1}`, is_published: true,
  })),
  posts: [
    {
      id: 'p1', title: 'Cấu trúc đề thi tốt nghiệp THPT 2026 môn Toán', slug: 'cau-truc-de-2026',
      excerpt: 'Ba phần: trắc nghiệm, Đúng/Sai, trả lời ngắn. Cách tính điểm từng phần.',
      cover_image: null, category: 'Hướng dẫn', status: 'published', published_at: daysAgo(4),
    },
    {
      id: 'p2', title: 'Sai lầm thường gặp khi tính tích phân từng phần', slug: 'sai-lam-tich-phan',
      excerpt: 'Năm lỗi chiếm phần lớn số câu mất điểm trong các đề thi thử vừa rồi.',
      cover_image: null, category: 'Kiến thức', status: 'published', published_at: daysAgo(10),
    },
  ],
  announcements: [],
  // `requireAdminOTP: false` là công tắc THẬT của app (middleware đọc nó ở
  // `admin.settings`); bật nó trong mock để vào được /admin mà không cần gửi
  // email OTP. Chỉ có trong mock, không đụng cấu hình production.
  site_settings: [
    { key: 'admin.settings', value: { requireAdminOTP: false, adminSessionTimeout: false } },
  ],
  exam_questions: [],
  questions: [],
  answers: [],
  exam_attempts: [],
  student_answers: [],
  question_feedbacks: [],
  anti_cheat_logs: [],
  essay_answer_uploads: [],
  question_bookmarks: [],
}

/**
 * Ngân hàng câu cho đề ngắn — đủ ba loại câu của cấu trúc 2025. `order_index`
 * đếm TỪ 0 như dữ liệu thật (`/api/admin/questions/save`): nhãn a) b) c) d)
 * và khoá chấm Đúng/Sai đều lấy từ nó.
 */
const QUESTION_BANK = {
  'exam-nhanh-ham-so': [
    {
      id: 'q-tn-1', part_number: 1, order_in_part: 1, question_type: 'multiple_choice',
      content: 'Cho hàm số $y = x^3 - 3x + 2$. Hàm số đồng biến trên khoảng nào sau đây?',
      explanation: '$y\' = 3x^2 - 3 = 3(x-1)(x+1) > 0 \\Leftrightarrow x < -1$ hoặc $x > 1$.',
      solution: 'Xét $y\' = 3x^2 - 3$. Giải $y\' > 0$ được $x \\in (-\\infty;-1) \\cup (1;+\\infty)$.',
      answers: [
        { id: 'a1', content: '$(-1; 1)$', is_correct: false, order_index: 0 },
        { id: 'a2', content: '$(1; +\\infty)$', is_correct: true, order_index: 1 },
        { id: 'a3', content: '$(-\\infty; 0)$', is_correct: false, order_index: 2 },
        { id: 'a4', content: '$(0; 2)$', is_correct: false, order_index: 3 },
      ],
    },
    {
      id: 'q-ds-1', part_number: 2, order_in_part: 1, question_type: 'true_false',
      content: 'Cho hàm số $y = \\dfrac{2x+1}{x-1}$. Xét tính đúng/sai của các phát biểu:',
      explanation: 'Tiệm cận đứng $x=1$, tiệm cận ngang $y=2$; hàm nghịch biến trên từng khoảng xác định.',
      solution: '$y\' = \\dfrac{-3}{(x-1)^2} < 0$ với mọi $x \\ne 1$.',
      answers: [
        { id: 'b1', content: 'Đồ thị có tiệm cận đứng $x = 1$.', is_correct: true, order_index: 0 },
        { id: 'b2', content: 'Đồ thị có tiệm cận ngang $y = 2$.', is_correct: true, order_index: 1 },
        { id: 'b3', content: 'Hàm số đồng biến trên $(1; +\\infty)$.', is_correct: false, order_index: 2 },
        { id: 'b4', content: 'Đồ thị đi qua điểm $(0; -1)$.', is_correct: true, order_index: 3 },
      ],
    },
    {
      id: 'q-tln-1', part_number: 3, order_in_part: 1, question_type: 'short_answer',
      content: 'Giá trị nhỏ nhất của hàm số $y = x + \\dfrac{4}{x}$ trên khoảng $(0; +\\infty)$ bằng bao nhiêu?',
      explanation: 'Theo bất đẳng thức Cô-si: $x + \\dfrac{4}{x} \\ge 2\\sqrt{4} = 4$, dấu bằng khi $x = 2$.',
      solution: 'Cô-si cho hai số dương: giá trị nhỏ nhất là $4$ tại $x = 2$.',
      answers: [{ id: 'c1', content: '4', is_correct: true, order_index: 0 }],
    },
  ],
}

// Đề ôn tập dùng lại ba câu của đề ngắn, với id riêng để không trùng đáp án.
QUESTION_BANK['exam-on-ham-so'] = QUESTION_BANK['exam-nhanh-ham-so'].map((question) => ({
  ...question,
  id: question.id.replace('q-', 'qp-'),
  answers: question.answers.map((answer) => ({ ...answer, id: `p${answer.id}` })),
}))

for (const [examId, questions] of Object.entries(QUESTION_BANK)) {
  questions.forEach((question, index) => {
    db.questions.push(question)
    db.exam_questions.push({
      id: `eq-${examId}-${index}`, exam_id: examId, question_id: question.id,
      part_number: question.part_number, order_in_part: question.order_in_part,
    })
    for (const answer of question.answers) db.answers.push({ ...answer, question_id: question.id })
  })
}
// Các đề còn lại: chỉ cần SỐ CÂU cho card ở trang chủ, không cần nội dung.
for (const [examId, count] of Object.entries({
  'exam-tn-2026-l1': 22, 'exam-gk1-11': 22, 'exam-ck1-10': 22,
  'exam-tn-2025-l3': 22, 'exam-on-tich-phan': 15, 'exam-on-xac-suat': 12,
})) {
  for (let i = 0; i < count; i++) {
    db.exam_questions.push({ id: `eq-${examId}-${i}`, exam_id: examId, question_id: `qx-${examId}-${i}` })
  }
}

// ──────────────────────────────────────────────── dữ liệu ôn tập mẫu
//
// Đủ các ca mà /admin/practice-results phải vẽ đúng: làm nhiều lần và tiến bộ,
// lần gần nhất TỆ hơn lần tốt nhất, đang làm dở, chưa làm, và học sinh lớp
// khác. Tên giả, email example.com — không dữ liệu học sinh thật.
const DEMO_STUDENTS = [
  ['Trần Thị Bình', 'class_12a1'], ['Lê Minh Chi', 'class_12a1'], ['Phạm Quốc Dũng', 'class_12a1'],
  ['Võ Thu Giang', 'class_12a1'], ['Đỗ Ngọc Hoa', 'class_11a2'], ['Bùi Gia Khánh', 'class_11a2'],
  ['Hồ Mai Lan', 'class_10a3'],
].map(([fullName, classId], index) => ({
  id: `5a1d7c3e-0000-4000-8000-1000000000${String(index + 1).padStart(2, '0')}`,
  email: `hocsinh${index + 1}@example.com`, role: 'student', full_name: fullName, school: 'THPT Mẫu',
  class_id: classId, grade: null, access_tier: 'full', must_change_password: false,
  created_at: daysAgo(90), updated_at: daysAgo(5),
}))
db.profiles.push(...DEMO_STUDENTS)
const [BINH, CHI, DUNG, , HOA, KHANH] = DEMO_STUDENTS.map((student) => student.id)

let demoSeq = 0
function demoAttempt(examId, studentId, correct, total, hoursAgo, status = 'submitted') {
  demoSeq += 1
  const started = new Date(Date.now() - hoursAgo * 3600_000)
  const row = {
    id: `5a1d7c3e-0000-4000-8000-2000000000${String(demoSeq).padStart(2, '0')}`,
    exam_id: examId, student_id: studentId, status,
    grading_status: status === 'submitted' ? 'completed' : 'not_required',
    attempt_number: demoSeq, start_time: started.toISOString(),
    submit_time: status === 'submitted' ? new Date(started.getTime() + 25 * 60_000).toISOString() : null,
    score: status === 'submitted' ? Math.round((correct / total) * 1000) / 100 : null,
    correct_answers: status === 'submitted' ? correct : null,
    total_questions: total, created_at: started.toISOString(),
  }
  db.exam_attempts.push(row)
  // Lượt dở: PracticeRunner tự lưu từng câu vào student_answers.
  if (status === 'in_progress') {
    for (let i = 0; i < correct; i++) {
      db.student_answers.push({ id: `${row.id}-sa${i}`, attempt_id: row.id, question_id: `qx-${examId}-${i}` })
    }
  }
}
demoAttempt('exam-on-tich-phan', STUDENT_ID, 6, 15, 120)
demoAttempt('exam-on-tich-phan', STUDENT_ID, 9, 15, 70)
demoAttempt('exam-on-tich-phan', STUDENT_ID, 12, 15, 30)
demoAttempt('exam-on-tich-phan', BINH, 10, 15, 50)
demoAttempt('exam-on-tich-phan', CHI, 7, 15, 3, 'in_progress')
demoAttempt('exam-on-tich-phan', DUNG, 11, 15, 60)
demoAttempt('exam-on-tich-phan', DUNG, 9, 15, 20)
demoAttempt('exam-on-tich-phan', HOA, 5, 15, 40)
demoAttempt('exam-on-xac-suat', HOA, 6, 12, 90)
demoAttempt('exam-on-xac-suat', HOA, 8, 12, 26)
demoAttempt('exam-on-xac-suat', KHANH, 3, 12, 2, 'in_progress')

// Thử phân trang: MOCK_BULK_ATTEMPTS=2500 thêm chừng ấy lượt nộp của Bình vào
// đề Xác suất — vượt hẳn giới hạn 1000 dòng một câu truy vấn.
for (let i = 0; i < Number(process.env.MOCK_BULK_ATTEMPTS || 0); i++) {
  db.exam_attempts.push({
    id: `5a1d7c3e-0000-4000-9000-${String(i).padStart(12, '0')}`,
    exam_id: 'exam-on-xac-suat', student_id: BINH, status: 'submitted', grading_status: 'completed',
    start_time: daysAgo(30 - (i % 30)), submit_time: daysAgo(30 - (i % 30)),
    score: 5, correct_answers: 6, total_questions: 12, created_at: daysAgo(30),
  })
}

// ───────────────────────────────────────────────────────────── phiên đăng nhập

const users = new Map() // id → {id, email, password, user_metadata}
users.set(STUDENT_ID, {
  id: STUDENT_ID, email: 'hocsinh.cu@example.com', password: 'MatKhau123!',
  user_metadata: { full_name: 'Nguyễn Văn An' },
})
users.set(TEACHER_ID, {
  id: TEACHER_ID, email: 'giaovien@example.com', password: 'MatKhau123!',
  user_metadata: { full_name: 'Giáo viên Thử' },
})
users.set(ADMIN_ID, {
  id: ADMIN_ID, email: 'admin@example.com', password: 'MatKhau123!',
  user_metadata: { full_name: 'Quản trị viên' },
})
const tokens = new Map() // access_token → user id

function isServiceRole(headers) {
  return String(headers.authorization || '').replace(/^Bearer\s+/i, '') === SERVICE_KEY
}

function authUser(headers) {
  const raw = headers.authorization || ''
  const token = raw.replace(/^Bearer\s+/i, '')
  if (!token || token === (process.env.MOCK_ANON_KEY || 'anon-key-mock') || token === SERVICE_KEY) return null
  const id = tokens.get(token)
  return id ? users.get(id) : null
}

function userPayload(user) {
  return {
    id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email,
    email_confirmed_at: now(), phone: '', confirmed_at: now(), last_sign_in_at: now(),
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: user.user_metadata || {},
    // Supabase thật trả danh sách identity KHÔNG rỗng cho tài khoản mới; rỗng
    // là tín hiệu "email đã đăng ký nhưng chưa xác minh", và
    // `api/auth/signup/route.ts:219` dựa đúng vào đó.
    identities: [{ id: user.id, user_id: user.id, provider: 'email', identity_data: { email: user.email, sub: user.id } }],
    created_at: now(), updated_at: now(),
  }
}

/** JWT giả: `supabase-js` chỉ giải mã phần payload, không kiểm chữ ký. */
function fakeJwt(user) {
  const b64 = (object) => Buffer.from(JSON.stringify(object)).toString('base64url')
  return [
    b64({ alg: 'HS256', typ: 'JWT' }),
    b64({ sub: user.id, email: user.email, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }),
    'chu-ky-gia',
  ].join('.')
}

function session(user) {
  const access_token = fakeJwt(user)
  tokens.set(access_token, user.id)
  return {
    access_token, token_type: 'bearer', expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: `refresh-${user.id}-${randomUUID()}`, user: userPayload(user),
  }
}

// ────────────────────────────────────────────────────── bộ máy truy vấn PostgREST

function splitTopLevel(text) {
  const parts = []
  let depth = 0
  let current = ''
  for (const char of text) {
    if (char === '(') depth++
    if (char === ')') depth--
    if (char === ',' && depth === 0) { parts.push(current); current = ''; continue }
    current += char
  }
  if (current) parts.push(current)
  return parts
}

function castValue(raw) {
  if (raw === 'null') return null
  if (raw === 'true') return true
  if (raw === 'false') return false
  if (raw !== '' && !Number.isNaN(Number(raw))) return Number(raw)
  return raw.replace(/^"|"$/g, '')
}

function matchOne(row, expression) {
  const firstDot = expression.indexOf('.')
  const column = expression.slice(0, firstDot)
  const rest = expression.slice(firstDot + 1)
  const secondDot = rest.indexOf('.')
  const op = secondDot === -1 ? rest : rest.slice(0, secondDot)
  const rawValue = secondDot === -1 ? '' : rest.slice(secondDot + 1)
  const value = castValue(rawValue)
  const cell = row[column]

  switch (op) {
    case 'eq': return cell === value
    case 'neq': return cell !== value
    case 'is': return value === null ? cell === null || cell === undefined : cell === value
    case 'gt': return cell > value
    case 'gte': return cell >= value
    case 'lt': return cell < value
    case 'lte': return cell <= value
    case 'in': {
      const list = rawValue.replace(/^\(|\)$/g, '').split(',').map((item) => castValue(item.trim()))
      return list.includes(cell)
    }
    case 'like':
    case 'ilike': {
      const pattern = String(rawValue).replace(/[*%]/g, '\u0001')
      const escaped = pattern.split('\u0001').map((piece) =>
        piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')
      return new RegExp(`^${escaped}$`, op === 'ilike' ? 'i' : '').test(String(cell ?? ''))
    }
    case 'not': return !matchOne(row, `${column}.${rawValue}`)
    default: return true
  }
}


// ── quan hệ nhúng kiểu PostgREST: `exams!inner(title, exam_mode)` ─────────────
const FK = {
  'exam_attempts>exams': 'exam_id',
  'homework_assignments>homeworks': 'homework_id',
  'theories>sections': 'section_id',
  'sections>categories': 'category_id',
  'categories>topics': 'topic_id',
  'user_badges>badges': 'badge_id',
}

function parseEmbed(piece) {
  const open = piece.indexOf('(')
  const head = piece.slice(0, open).trim()
  const inner = piece.slice(open + 1, piece.lastIndexOf(')'))
  const [nameRaw, hint] = head.split('!')
  const name = nameRaw.split(':').pop().trim()
  return { name, inner: hint === 'inner', select: inner }
}

function resolveEmbed(table, row, embed) {
  const fk = FK[`${table}>${embed.name}`]
  if (!fk || !db[embed.name]) return null
  const target = db[embed.name].find((item) => item.id === row[fk])
  if (!target) return null
  const pieces = splitTopLevel(embed.select).map((piece) => piece.trim())
  const picked = {}
  for (const piece of pieces) {
    if (piece.includes('(')) {
      const child = parseEmbed(piece)
      picked[child.name] = resolveEmbed(embed.name, target, child)
    } else if (piece === '*') {
      Object.assign(picked, target)
    } else {
      picked[piece] = target[piece] ?? null
    }
  }
  return picked
}

function queryRows(table, params, user) {
  let rows = (db[table] || []).map((row) => ({ ...row }))

  // Mô phỏng hai policy quan trọng của `exams` (20260722).
  if (table === 'exams') {
    if (!user) {
      rows = rows.filter((row) =>
        row.is_published && (row.exam_mode === 'simulation' || (ANON_PRACTICE && row.exam_mode === 'practice')))
    } else {
      rows = rows.filter((row) => row.is_published || row.created_by === user.id)
    }
  }
  const viewerRole = user ? db.profiles.find((profile) => profile.id === user.id)?.role : null
  if (table === 'exam_attempts' && user && viewerRole === 'student') rows = rows.filter((row) => row.student_id === user.id)
  if (table === 'question_feedbacks' && user) rows = rows.filter((row) => row.student_id === user.id)

  {
    const sel = params.get('select') || ''
    const embedsEarly = splitTopLevel(sel).map((piece) => piece.trim()).filter((piece) => piece.includes('(')).map(parseEmbed).filter(Boolean)
    for (const embed of embedsEarly) {
      rows = rows.map((row) => ({ ...row, [embed.name]: row[embed.name] ?? resolveEmbed(table, row, embed) }))
      if (embed.inner) rows = rows.filter((row) => row[embed.name])
    }
  }

  for (const [key, raw] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(key)) continue
    if (key.includes('.') && key !== 'or') {
      const [rel, col] = key.split('.')
      rows = rows.filter((row) => row[rel] && matchOne(row[rel], `${col}.${raw}`))
      continue
    }
    if (key === 'or') {
      const options = splitTopLevel(raw.replace(/^\(|\)$/g, ''))
      rows = rows.filter((row) => options.some((option) => matchOne(row, option)))
      continue
    }
    rows = rows.filter((row) => matchOne(row, `${key}.${raw}`))
  }

  for (const raw of params.getAll('order')) {
    for (const piece of raw.split(',')) {
      const [column, direction = 'asc'] = piece.split('.')
      rows.sort((left, right) => {
        const a = left[column], b = right[column]
        if (a === b) return 0
        const less = (a ?? '') < (b ?? '') ? -1 : 1
        return direction.startsWith('desc') ? -less : less
      })
    }
  }

  const total = rows.length
  const offset = Number(params.get('offset') || 0)
  const limit = params.get('limit')
  if (offset || limit) rows = rows.slice(offset, limit ? offset + Number(limit) : undefined)
  // Như `max-rows` của PostgREST trên Supabase: mỗi câu trả tối đa 1000 dòng và
  // CẮT IM LẶNG phần còn lại. Thiếu dòng này thì mock che mất lỗi quên phân trang.
  rows = rows.slice(0, Number(process.env.MOCK_MAX_ROWS || 1000))

  const select = params.get('select')
  if (select && select !== '*') {
    const pieces = splitTopLevel(select).map((piece) => piece.trim())
    const embeds = pieces.filter((piece) => piece.includes('(')).map(parseEmbed).filter(Boolean)
    const columns = pieces.filter((piece) => !piece.includes('('))
    // Grant theo CỘT của anon trên `exams` — chọn cột chưa cấp là cả câu bị từ chối.
    if (table === 'exams' && !user) {
      const denied = columns.find((column) => !ANON_EXAM_COLUMNS.has(column))
      if (denied) {
        return { error: { code: '42501', message: `permission denied for column ${denied} of relation exams`, details: null, hint: null } }
      }
    }
    rows = rows.map((row) => {
      const picked = {}
      for (const column of columns) picked[column] = row[column] ?? null
      for (const embed of embeds) if (!(embed.name in picked) || picked[embed.name] == null) picked[embed.name] = row[embed.name] ?? resolveEmbed(table, row, embed)
      return picked
    })
  }

  return { rows, total }
}

// ─────────────────────────────────────────────────────────────────────── RPC

function profileOf(userId) {
  return db.profiles.find((row) => row.id === userId) || null
}

function featureFlags() {
  const row = db.site_settings.find((item) => item.key === 'access.feature_flags')
  return row?.value || {}
}

/** Bản sao của `public.student_has_feature` (20260722:300). */
function studentHasFeature(user, feature) {
  if (!user) return false
  const profile = profileOf(user.id)
  if (!profile || profile.role !== 'student') return false
  if (profile.access_tier === 'full') return true
  const defaults = { practice: true, simulation: false, homework: true }
  const flags = featureFlags()
  const override = flags?.[profile.access_tier || 'basic']?.[feature]
  return typeof override === 'boolean' ? override : Boolean(defaults[feature])
}

function questionsOfExam(examId) {
  return db.exam_questions
    .filter((link) => link.exam_id === examId && db.questions.some((q) => q.id === link.question_id))
    .map((link) => {
      const question = db.questions.find((q) => q.id === link.question_id)
      return { ...question, answers: db.answers.filter((a) => a.question_id === question.id) }
    })
}

function rpcError(message, code = '42501') {
  return { status: code === '42501' ? 403 : 400, body: { code, message, details: null, hint: null } }
}

const RPC = {
  submit_practice_attempt(user, args) {
    return RPC.submit_exam_attempt(user, args)
  },

  get_my_grade(user) {
    const profile = user && profileOf(user.id)
    const klass = profile && db.classes.find((row) => row.id === profile.class_id)
    return { status: 200, body: klass ? klass.grade : null }
  },

  get_my_safe_bookmarks() {
    return { status: 200, body: [] }
  },

  get_exam_preparation(user, args) {
    if (!user) return rpcError('UNAUTHENTICATED')
    const exam = db.exams.find((row) => row.id === args.p_exam_id && row.is_published)
    if (!exam) return rpcError('EXAM_NOT_AVAILABLE')
    const mine = db.exam_attempts.filter((row) => row.exam_id === exam.id && row.student_id === user.id)
    const done = mine.filter((row) => ['submitted', 'graded'].includes(row.status))
    const open = mine.find((row) => row.status === 'in_progress') || null
    const max = exam.exam_mode === 'simulation' ? (exam.max_attempts ?? 1) : 0
    return {
      status: 200,
      body: {
        exam: {
          id: exam.id, title: exam.title, description: exam.description, subject: exam.subject,
          duration: exam.duration,
          question_count: db.exam_questions.filter((link) => link.exam_id === exam.id).length,
        },
        existing_attempt: open ? { id: open.id, start_time: open.start_time } : null,
        attempt_count: done.length,
        best_score: done.length ? Math.max(...done.map((row) => row.score || 0)) : null,
        max_attempts: max,
        attempts_remaining: max > 0 ? Math.max(0, max - done.length) : null,
      },
    }
  },

  start_exam_attempt(user, args) {
    if (!user) return rpcError('UNAUTHENTICATED')
    const exam = db.exams.find((row) => row.id === args.p_exam_id)
    if (!exam || !exam.is_published) return rpcError('EXAM_NOT_AVAILABLE')
    if (!['simulation', 'practice'].includes(exam.exam_mode)) return rpcError('UNSUPPORTED_EXAM_MODE', 'P0001')
    const profile = profileOf(user.id)
    if (!profile || profile.role !== 'student') return rpcError('STUDENT_ROLE_REQUIRED')
    if (!studentHasFeature(user, exam.exam_mode)) return rpcError('FEATURE_NOT_AVAILABLE')
    if (exam.class_id && exam.class_id !== profile.class_id) return rpcError('EXAM_NOT_ASSIGNED_TO_STUDENT_CLASS')

    const mine = db.exam_attempts.filter((row) => row.exam_id === exam.id && row.student_id === user.id)
    const open = mine.find((row) => row.status === 'in_progress')
    if (open) return { status: 200, body: { attempt_id: open.id, status: open.status, created: false } }

    const done = mine.filter((row) => ['submitted', 'graded'].includes(row.status))
    if (exam.exam_mode === 'simulation' && (exam.max_attempts ?? 1) > 0 && done.length >= (exam.max_attempts ?? 1)) {
      return rpcError('MAX_ATTEMPTS_REACHED')
    }

    const attempt = {
      id: `attempt-${randomUUID()}`, exam_id: exam.id, student_id: user.id,
      status: 'in_progress', grading_status: 'not_required', attempt_number: mine.length + 1,
      start_time: now(), submit_time: null, score: null, correct_answers: null,
      total_questions: db.exam_questions.filter((link) => link.exam_id === exam.id).length,
      created_at: now(),
    }
    db.exam_attempts.push(attempt)
    return { status: 200, body: { attempt_id: attempt.id, status: attempt.status, created: true } }
  },

  get_exam_attempt_questions(user, args) {
    if (!user) return rpcError('UNAUTHENTICATED')
    const attempt = db.exam_attempts.find((row) => row.id === args.p_attempt_id)
    if (!attempt || attempt.student_id !== user.id) return rpcError('ATTEMPT_NOT_FOUND')
    const exam = db.exams.find((row) => row.id === attempt.exam_id)
    const submitted = ['submitted', 'graded'].includes(attempt.status)
    const reveal = submitted && (exam.exam_mode === 'practice' || exam.allow_review)

    const questions = questionsOfExam(exam.id).map((question) => ({
      id: question.id, content: question.content, question_type: question.question_type,
      part_number: question.part_number, order_in_part: question.order_in_part,
      tikz_image_url: question.tikz_image_url ?? null,
      // Trong giờ thi KHÔNG trả đáp án đúng, lời giải hay giải thích.
      explanation: reveal ? question.explanation ?? null : null,
      solution: reveal ? question.solution ?? null : null,
      answers: question.answers.map((answer) => ({
        id: answer.id, question_id: answer.question_id, content: answer.content,
        order_index: answer.order_index, is_correct: reveal ? answer.is_correct : false,
      })),
    }))

    const mine = db.student_answers.filter((row) => row.attempt_id === attempt.id)
    return {
      status: 200,
      body: {
        exam: { id: exam.id, title: exam.title, duration: exam.duration, subject: exam.subject, exam_mode: exam.exam_mode },
        attempt: {
          id: attempt.id, status: attempt.status, grading_status: attempt.grading_status,
          total_questions: attempt.total_questions, correct_answers: attempt.correct_answers,
          score: attempt.score, pending_grading_count: 0,
          objective_points: attempt.score, essay_points: null,
          earned_points: attempt.score, max_points: submitted ? 10 : null,
          start_time: attempt.start_time, submit_time: attempt.submit_time,
          result_released: submitted, answer_key_revealed: reveal,
        },
        questions,
        student_answers: mine,
      },
    }
  },

  submit_exam_attempt(user, args) {
    if (!user) return rpcError('UNAUTHENTICATED')
    const attempt = db.exam_attempts.find((row) => row.id === args.p_attempt_id)
    if (!attempt || attempt.student_id !== user.id) return rpcError('ATTEMPT_NOT_FOUND')
    if (attempt.status !== 'in_progress') return { status: 200, body: { already_submitted: true } }

    const questions = questionsOfExam(attempt.exam_id)
    let correct = 0
    let points = 0

    for (const sent of args.p_answers || []) {
      const question = questions.find((row) => row.id === sent.question_id)
      if (!question) continue
      let isCorrect = false
      let score = 0

      if (question.question_type === 'multiple_choice') {
        const key = question.answers.find((answer) => answer.is_correct)
        isCorrect = Boolean(sent.selected_answer) && sent.selected_answer === key?.id
        score = isCorrect ? 0.25 : 0
      } else if (question.question_type === 'true_false') {
        // Thang MOET: đúng 1 ý 0,1 · 2 ý 0,25 · 3 ý 0,5 · 4 ý 1,0.
        // Khoá là `order_index` như RPC thật (20260806:470) — ExamRunner và
        // PracticeRunner đều gửi đúng kiểu đó; ý bỏ trống không được tính đúng.
        const picks = sent.selected_answers || {}
        const hit = question.answers.filter((answer) =>
          typeof picks[answer.order_index] === 'boolean' && picks[answer.order_index] === Boolean(answer.is_correct)).length
        score = { 1: 0.1, 2: 0.25, 3: 0.5, 4: 1 }[hit] || 0
        isCorrect = hit === question.answers.length
      } else if (question.question_type === 'short_answer') {
        const key = question.answers[0]?.content || ''
        const normalize = (text) => String(text ?? '').trim().replace(',', '.')
        isCorrect = normalize(sent.text_answer) === normalize(key)
        score = isCorrect ? 0.5 : 0
      }

      if (isCorrect) correct++
      points += score
      db.student_answers = db.student_answers.filter((row) =>
        !(row.attempt_id === attempt.id && row.question_id === sent.question_id))
      db.student_answers.push({
        id: `sa-${randomUUID()}`, attempt_id: attempt.id, question_id: sent.question_id,
        selected_answer: sent.selected_answer ?? null, selected_answers: sent.selected_answers ?? null,
        text_answer: sent.text_answer ?? null, is_correct: isCorrect,
        score, max_score: question.question_type === 'true_false' ? 1 : question.question_type === 'short_answer' ? 0.5 : 0.25,
        grading_status: null, grading_feedback: null, grading_confidence: null,
        grading_rubric_version: null, answer_hash: null,
      })
    }

    const maxPoints = questions.reduce((sum, question) =>
      sum + (question.question_type === 'true_false' ? 1 : question.question_type === 'short_answer' ? 0.5 : 0.25), 0)
    attempt.status = 'submitted'
    attempt.grading_status = 'completed'
    attempt.submit_time = now()
    attempt.correct_answers = correct
    attempt.score = maxPoints > 0 ? Math.round((points / maxPoints) * 10 * 100) / 100 : 0
    return { status: 200, body: { attempt_id: attempt.id, score: attempt.score } }
  },
}

// Bộ dữ liệu chụp giao diện khu học sinh (đợt phục dựng 2026-11): lịch sử, bài
// tập, cây kỹ năng, và các lượt `/result/demo-*` cho từng trạng thái công bố.
// Bật riêng bằng MOCK_UI_DEMO=1 để luồng quay video và phép thử phân trang
// vẫn chạy trên bộ dữ liệu gốc. Xem docs/STUDENT_UI_REDESIGN.md mục 6.
if (process.env.MOCK_UI_DEMO === '1') {
  await (await import('./mock-supabase-ui-demo.mjs')).extend({ db, RPC, users, daysAgo, now, profileOf })
}

// ─────────────────────────────────────────────────────────────────── HTTP

function send(res, status, body, extraHeaders = {}) {
  const text = body === undefined ? '' : JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Expose-Headers': 'Content-Range',
    ...extraHeaders,
  })
  res.end(res.req.method === 'HEAD' ? undefined : text)
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`)
  const params = url.searchParams
  let body = null
  if (req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT') {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const raw = Buffer.concat(chunks).toString('utf8')
    try { body = raw ? JSON.parse(raw) : null } catch { body = null }
  }
  if (req.method === 'OPTIONS') return send(res, 204)

  const user = authUser(req.headers)
  const log = (note) => console.log(`${req.method} ${url.pathname}${url.search ? '?' + url.searchParams.toString().slice(0, 90) : ''} → ${note}`)

  // ── GoTrue
  if (url.pathname === '/auth/v1/token') {
    const found = [...users.values()].find((item) =>
      item.email === String(body?.email || '').toLowerCase() && item.password === body?.password)
    if (!found) {
      log('400 invalid_credentials')
      return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials', msg: 'Invalid login credentials' })
    }
    log(`200 đăng nhập ${found.email}`)
    return send(res, 200, session(found))
  }

  if (url.pathname === '/auth/v1/signup') {
    const email = String(body?.email || '').toLowerCase()
    if ([...users.values()].some((item) => item.email === email)) {
      log('422 user_already_exists')
      return send(res, 422, { code: 'user_already_exists', msg: 'User already registered', message: 'User already registered' })
    }
    const created = { id: randomUUID(), email, password: body?.password, user_metadata: body?.data || {} }
    users.set(created.id, created)
    log(`200 tạo tài khoản ${email}`)
    return send(res, 200, session(created))
  }

  if (url.pathname === '/auth/v1/user') {
    if (!user) { log('401'); return send(res, 401, { message: 'invalid claim', code: 401 }) }
    if (req.method === 'PUT') {
      Object.assign(user, { password: body?.password ?? user.password })
      return send(res, 200, userPayload(user))
    }
    log(`200 ${user.email}`)
    return send(res, 200, userPayload(user))
  }

  if (url.pathname === '/auth/v1/logout') { log('204'); return send(res, 204) }

  const adminUser = /^\/auth\/v1\/admin\/users\/([^/]+)$/.exec(url.pathname)
  if (adminUser && req.method === 'PUT') {
    if (!isServiceRole(req.headers)) {
      log('403 API admin của GoTrue cần service key')
      return send(res, 403, { code: 'not_admin', message: 'User not allowed' })
    }
    const target = users.get(adminUser[1])
    if (!target) { log('404 user_not_found'); return send(res, 404, { code: 'user_not_found', message: 'User not found' }) }
    if (typeof body?.password === 'string') {
      if (body.password.length < MIN_PASSWORD_LENGTH) {
        log(`422 weak_password (< ${MIN_PASSWORD_LENGTH})`)
        return send(res, 422, {
          code: 'weak_password',
          message: `Password should be at least ${MIN_PASSWORD_LENGTH} characters.`,
          weak_password: { reasons: ['length'] },
        })
      }
      target.password = body.password
    }
    log(`200 admin đổi mật khẩu ${target.email}`)
    return send(res, 200, userPayload(target))
  }

  // ── PostgREST RPC
  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    const name = url.pathname.replace('/rest/v1/rpc/', '')
    const handler = RPC[name]
    if (!handler) {
      log(`404 RPC thiếu: ${name}`)
      return send(res, 404, { code: 'PGRST202', message: `Could not find the function public.${name}`, details: null, hint: null })
    }
    const result = handler(user, body || {})
    log(`${result.status} rpc ${name}`)
    return send(res, result.status, result.body)
  }

  // ── PostgREST tables
  if (url.pathname.startsWith('/rest/v1/')) {
    const table = url.pathname.replace('/rest/v1/', '')
    if (!(table in db)) {
      log(`404 bảng thiếu: ${table}`)
      return send(res, 404, { code: '42P01', message: `relation "public.${table}" does not exist`, details: null, hint: null })
    }
    const single = String(req.headers.accept || '').includes('pgrst.object')

    if (req.method === 'POST') {
      const rows = (Array.isArray(body) ? body : [body]).map((row) => ({
        // Cột `id` có DEFAULT gen_random_uuid() trong schema thật.
        id: randomUUID(),
        // Mặc định của cột trong schema: tài khoản mới là `basic`, không phải `full`.
        ...(table === 'profiles' ? { access_tier: 'basic', must_change_password: false, grade: null } : {}),
        ...row,
      }))
      // UNIQUE(user_id, question_id) của question_bookmarks: trùng thì 409 + 23505 như PostgREST.
      if (table === 'question_bookmarks' && rows.some((row) => db[table].some((item) => item.user_id === row.user_id && item.question_id === row.question_id))) {
        log('409 trùng khoá question_bookmarks')
        return send(res, 409, { code: '23505', message: 'duplicate key value violates unique constraint', details: null, hint: null })
      }
      // `upsert(..., { onConflict })` gửi `?on_conflict=<cột>`: dòng trùng khoá
      // thì THAY, không thêm bản sao. Thiếu nhánh này thì lưu lần hai tạo dòng
      // trùng và trang đọc nhầm bản cũ.
      const conflict = params.get('on_conflict')
      const keys = conflict ? conflict.split(',').map((key) => key.trim()) : []
      for (const row of rows) {
        const existing = keys.length
          ? db[table].findIndex((item) => keys.every((key) => item[key] === row[key]))
          : -1
        if (existing >= 0) db[table][existing] = { ...db[table][existing], ...row }
        else db[table].push(row)
      }
      log(`201 ${conflict ? 'upsert' : 'insert'} ${rows.length} dòng vào ${table}`)
      const wants = String(req.headers.prefer || '').includes('return=representation')
      return send(res, 201, wants ? (single ? rows[0] : rows) : undefined)
    }

    if (req.method === 'DELETE') {
      const { rows } = queryRows(table, params, user)
      const ids = new Set(rows.map((row) => row.id))
      db[table] = db[table].filter((row) => !ids.has(row.id))
      log(`204 xoá ${ids.size} dòng ở ${table}`)
      return send(res, 204, undefined)
    }

    if (req.method === 'PATCH') {
      const { rows } = queryRows(table, params, user)
      const ids = new Set(rows.map((row) => row.id))
      for (const row of db[table]) if (ids.has(row.id)) Object.assign(row, body)
      log(`200 update ${ids.size} dòng ở ${table}`)
      return send(res, 200, String(req.headers.prefer || '').includes('return=representation') ? [...ids].map((id) => db[table].find((row) => row.id === id)) : undefined)
    }

    const result = queryRows(table, params, user)
    if (result.error) {
      log(`403 ${result.error.message}`)
      return send(res, 403, result.error)
    }
    const { rows, total } = result
    const headers = { 'Content-Range': `0-${Math.max(0, rows.length - 1)}/${total}` }
    if (req.method === 'HEAD') { log(`200 count=${total} ${table}`); return send(res, 200, undefined, headers) }
    if (single) {
      if (rows.length !== 1) {
        log(`406 ${table} có ${rows.length} dòng`)
        return send(res, 406, { code: 'PGRST116', details: `The result contains ${rows.length} rows`, hint: null, message: 'JSON object requested, multiple (or no) rows returned' })
      }
      log(`200 ${table} 1 dòng`)
      return send(res, 200, rows[0], headers)
    }
    log(`200 ${table} ${rows.length}/${total} dòng`)
    return send(res, 200, rows, headers)
  }

  log('404')
  send(res, 404, { message: 'not found' })
})

// Điều khiển từ script quay video: đổi gói quyền, bật cờ, nạp lại dữ liệu.
server.on('request', () => {})
const control = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  if (url.pathname === '/tier') {
    const tier = url.searchParams.get('value') === 'full' ? 'full' : 'basic'
    for (const profile of db.profiles) if (profile.role === 'student') profile.access_tier = tier
    console.log(`[control] access_tier = ${tier} cho mọi học sinh`)
    res.writeHead(200).end(`tier=${tier}`)
    return
  }
  if (url.pathname === '/flag-simulation') {
    const on = url.searchParams.get('value') === '1'
    db.site_settings = db.site_settings.filter((row) => row.key !== 'access.feature_flags')
    db.site_settings.push({ key: 'access.feature_flags', value: { basic: { simulation: on } } })
    console.log(`[control] site_settings['access.feature_flags'].basic.simulation = ${on}`)
    res.writeHead(200).end(`flag=${on}`)
    return
  }
  res.writeHead(404).end('no')
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Supabase giả: http://127.0.0.1:${PORT}`)
  console.log(`  access_tier mặc định: ${DEFAULT_TIER} · anon thấy cột grade: ${ANON_GRADE} · anon thấy đề ôn tập: ${ANON_PRACTICE}`)
})
control.listen(PORT + 1, '127.0.0.1', () => console.log(`Điều khiển: http://127.0.0.1:${PORT + 1}/tier?value=full`))
