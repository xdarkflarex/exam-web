/**
 * Dữ liệu bịa cho Supabase giả (`scripts/mock-supabase.mjs`) — CHỈ để chụp và
 * bấm thử giao diện khu học sinh. Bật bằng `MOCK_UI_DEMO=1`.
 *
 * Mọi tên người, điểm, đề và bài tập ở đây đều bịa. Không chép dữ liệu học
 * sinh thật vào file này (`AGENTS.md` mục 5).
 *
 * Có gì:
 *   - cây tri thức Toán 10–12 cho `/learn`, thêm đề thi thử và ôn tập lớp 12;
 *   - lịch sử làm bài, một lượt ôn tập đang dở, năm bài tập về nhà, số liệu
 *     chủ đề / mức độ cho Lịch sử và Phân tích, bảng xếp hạng;
 *   - năm lượt kết quả dựng sẵn, mỗi lượt một trạng thái trang `/result`:
 *       /result/demo-ketqua        đã công bố: đúng, sai, bỏ trống, Đúng/Sai
 *       /result/demo-on-tap        đề ôn tập (nút quay lại về /student/practice)
 *       /result/demo-chua-cong-bo  chưa công bố kết quả lẫn đáp án
 *       /result/demo-cho-cham      còn câu tự luận chờ giáo viên duyệt
 *       /result/demo-ai-cham       tự luận do AI chấm, đã công bố
 *   - một lượt thi đang dở của đề `exam-gk1-11` cho `/exam/prepare`.
 *
 * Còn TRỐNG, bổ sung trước khi làm trang tương ứng: `badges`, `user_badges`,
 * `user_goals`, và RPC `get_my_safe_bookmarks` (bản gốc luôn trả mảng rỗng).
 * Dựng theo đúng kiểu trả về của bảng / RPC thật — đọc migration, đừng đoán.
 *
 * MOCK_EMPTY=1: tài khoản không có bài tập, không có lịch sử.
 * MOCK_TOPICS=grades: bỏ các chủ đề gốc, chỉ giữ ba chủ đề Toán 10 / 11 / 12.
 */

export async function extend({ db, RPC, daysAgo, now }) {
  const S = db.profiles.find((row) => row.email === 'hocsinh.cu@example.com').id
  const daysAhead = (n) => new Date(Date.now() + n * 86400000).toISOString()
  const minutesAgo = (n) => new Date(Date.now() - n * 60000).toISOString()
  const LIGHT = process.env.MOCK_EMPTY === '1' // tài khoản trống: không bài tập, không lịch sử

  // ── cây tri thức cho /learn ────────────────────────────────────────────────
  db.topics = process.env.MOCK_TOPICS === 'grades'
    ? []
    : db.topics
  db.topics.push(
    { id: 'tp-10', name: 'Toán 10', order_index: 110 },
    { id: 'tp-11', name: 'Toán 11', order_index: 111 },
    { id: 'tp-12', name: 'Toán 12', order_index: 112 },
  )
  db.categories = [
    { id: 'c-12-1', name: 'Chương 1. Ứng dụng đạo hàm để khảo sát hàm số', topic_id: 'tp-12', order_index: 1 },
    { id: 'c-12-4', name: 'Chương 4. Nguyên hàm và tích phân', topic_id: 'tp-12', order_index: 4 },
    { id: 'c-12-5', name: 'Chương 5. Phương pháp toạ độ trong không gian', topic_id: 'tp-12', order_index: 5 },
    { id: 'c-12-6', name: 'Chương 6. Xác suất có điều kiện', topic_id: 'tp-12', order_index: 6 },
    { id: 'c-11-2', name: 'Chương 2. Dãy số. Cấp số cộng và cấp số nhân', topic_id: 'tp-11', order_index: 2 },
    { id: 'c-10-2', name: 'Chương 2. Bất phương trình bậc nhất hai ẩn', topic_id: 'tp-10', order_index: 2 },
  ]
  db.sections = []
  db.theory_edges = []
  db.knowledge_blocks = []
  db.knowledge_block_edges = []
  db.homework_knowledge_targets = []
  db.theory_mastery = []
  db.theory_mastery_by_level = []
  db.knowledge_block_mastery = []
  db.question_theories = []
  db.latex_templates = []
  db.user_goals = []
  db.badges = []
  db.user_badges = []

  const THEORIES = [
    ['th-don-dieu', 'Tính đơn điệu của hàm số', 'c-12-1', 0],
    ['th-cuc-tri', 'Cực trị của hàm số', 'c-12-1', 1],
    ['th-gtln', 'Giá trị lớn nhất và giá trị nhỏ nhất của hàm số', 'c-12-1', 2],
    ['th-tiem-can', 'Đường tiệm cận của đồ thị hàm số', 'c-12-1', 3],
    ['th-khao-sat', 'Khảo sát sự biến thiên và vẽ đồ thị hàm số', 'c-12-1', 4],
    ['th-nguyen-ham', 'Nguyên hàm', 'c-12-4', 0],
    ['th-tich-phan', 'Tích phân', 'c-12-4', 1],
    ['th-ung-dung-tp', 'Ứng dụng hình học của tích phân', 'c-12-4', 2],
    ['th-mat-phang', 'Phương trình mặt phẳng', 'c-12-5', 0],
    ['th-duong-thang', 'Phương trình đường thẳng trong không gian', 'c-12-5', 1],
    ['th-mat-cau', 'Phương trình mặt cầu', 'c-12-5', 2],
    ['th-xs-dieu-kien', 'Xác suất có điều kiện', 'c-12-6', 0],
    ['th-bayes', 'Công thức xác suất toàn phần và công thức Bayes', 'c-12-6', 1],
    ['th-day-so', 'Dãy số', 'c-11-2', 0],
    ['th-csc', 'Cấp số cộng', 'c-11-2', 1],
    ['th-csn', 'Cấp số nhân', 'c-11-2', 2],
    ['th-bpt', 'Bất phương trình bậc nhất hai ẩn', 'c-10-2', 0],
    ['th-he-bpt', 'Hệ bất phương trình bậc nhất hai ẩn', 'c-10-2', 1],
  ]
  db.theories = THEORIES.map(([id, title, categoryId, order], index) => {
    const sectionId = `s-${id}`
    db.sections.push({ id: sectionId, name: title, category_id: categoryId, topic_id: db.categories.find((c) => c.id === categoryId).topic_id, order_index: order })
    return {
      id, title, section_id: sectionId, order_index: order, is_published: true,
      description: 'Lý thuyết trọng tâm, ví dụ mẫu và bài tập tự luyện.',
      content_md: `## ${title}\n\nCho hàm số $y = f(x)$ xác định trên $K$.`,
      difficulty_level: (index % 3) + 1,
    }
  })
  // Đủ để dải số liệu ở trang chủ vượt ngưỡng hiển thị.
  for (let i = 0; i < 14; i++) db.theories.push({ id: `theory-x${i}`, title: `Bài bổ sung ${i + 1}`, is_published: true, section_id: null, order_index: 99 })
  db.theory_edges.push(
    { from_theory_id: 'th-don-dieu', to_theory_id: 'th-cuc-tri', relation_type: 'prerequisite' },
    { from_theory_id: 'th-cuc-tri', to_theory_id: 'th-gtln', relation_type: 'prerequisite' },
    { from_theory_id: 'th-nguyen-ham', to_theory_id: 'th-tich-phan', relation_type: 'prerequisite' },
  )

  // ── thêm đề cho lớp 12 ─────────────────────────────────────────────────────
  const baseExam = {
    subject: 'Toán', is_published: true, class_id: null, start_time: null, end_time: null,
    total_score: 10, passing_score: 5, created_by: 'teacher-1',
    show_results_immediately: true, allow_review: true,
  }
  db.exams.push(
    { ...baseExam, id: 'exam-on-oxyz', title: 'Ôn tập Phương pháp toạ độ Oxyz', description: 'Mặt phẳng, đường thẳng, mặt cầu — 20 câu có lời giải.', duration: 0, grade: 12, exam_mode: 'practice', max_attempts: 0, created_at: daysAgo(3), scoring_profile: 'custom' },
    { ...baseExam, id: 'exam-on-khao-sat', title: 'Ôn tập Khảo sát hàm số — 30 câu chọn lọc', description: 'Đơn điệu, cực trị, GTLN – GTNN, tiệm cận.', duration: 0, grade: 12, exam_mode: 'practice', max_attempts: 0, created_at: daysAgo(15), scoring_profile: 'custom' },
    { ...baseExam, id: 'exam-hk1-12', title: 'Đề thi học kì 1 — Lớp 12', description: 'Đề do tổ Toán biên soạn, đủ ba phần theo cấu trúc mới.', duration: 90, grade: 12, exam_mode: 'simulation', max_attempts: 1, created_at: daysAgo(1), end_time: daysAhead(3), scoring_profile: 'custom' },
    { ...baseExam, id: 'exam-chuyen-de-tp', title: 'Đề chuyên đề Tích phân — mức vận dụng', description: null, duration: 45, grade: 12, exam_mode: 'simulation', max_attempts: 0, created_at: daysAgo(6), scoring_profile: 'custom' },
  )
  for (const [examId, count] of Object.entries({ 'exam-on-oxyz': 20, 'exam-on-khao-sat': 30, 'exam-hk1-12': 22, 'exam-chuyen-de-tp': 12 })) {
    for (let i = 0; i < count; i++) db.exam_questions.push({ id: `eq-${examId}-${i}`, exam_id: examId, question_id: `qx-${examId}-${i}` })
  }
  db.posts.push(
    { id: 'p3', title: 'Lịch khai giảng lớp Toán 12 luyện thi tốt nghiệp', slug: 'lich-khai-giang-12', excerpt: 'Ba ca học mỗi tuần, có lớp buổi tối cho học sinh học chính khoá cả ngày.', cover_image: null, category: 'Thông báo', status: 'published', published_at: daysAgo(1) },
    { id: 'p4', title: 'Đọc bảng biến thiên trong 30 giây', slug: 'doc-bang-bien-thien', excerpt: 'Bốn thứ cần nhìn theo đúng thứ tự: tập xác định, dấu đạo hàm, cực trị, giới hạn.', cover_image: null, category: 'Kiến thức', status: 'published', published_at: daysAgo(14) },
  )

  if (LIGHT) return

  // ── lịch sử làm bài ────────────────────────────────────────────────────────
  const attempt = (id, examId, status, submittedDaysAgo, score, extra = {}) => ({
    id, exam_id: examId, student_id: S, status,
    grading_status: 'completed', attempt_number: 1,
    start_time: submittedDaysAgo === null ? minutesAgo(25) : daysAgo(submittedDaysAgo + 0.05),
    submit_time: submittedDaysAgo === null ? null : daysAgo(submittedDaysAgo),
    score, correct_answers: score === null ? null : Math.round(score * 2),
    total_questions: 22, created_at: daysAgo(submittedDaysAgo ?? 0),
    ...extra,
  })
  db.exam_attempts.push(
    attempt('att-h1', 'exam-tn-2025-l3', 'submitted', 34, 6.25),
    attempt('att-h2', 'exam-nhanh-ham-so', 'submitted', 21, 7.0),
    attempt('att-h3', 'exam-nhanh-ham-so', 'submitted', 13, 8.5),
    attempt('att-h4', 'exam-on-tich-phan', 'submitted', 9, 7.5),
    attempt('att-h5', 'exam-on-tich-phan', 'submitted', 4, 9.0),
    attempt('att-h6', 'exam-on-khao-sat', 'submitted', 2, 8.0),
    attempt('att-h7', 'exam-chuyen-de-tp', 'submitted', 1, 4.5, { grading_status: 'pending_review' }),
    attempt('att-p1', 'exam-on-oxyz', 'in_progress', null, null, { start_time: daysAgo(1) }),
  )
  for (let i = 0; i < 7; i++) {
    db.student_answers.push({ id: `sa-p1-${i}`, attempt_id: 'att-p1', question_id: `qx-exam-on-oxyz-${i}`, is_correct: null })
  }

  // ── bài tập về nhà ─────────────────────────────────────────────────────────
  db.homeworks = [
    { id: 'hw-1', title: 'Bài tập tuần 9 — Cực trị và GTLN, GTNN', description: 'Mười lăm câu, trọng tâm là tìm tham số để hàm số đạt cực trị.', grade: 12, session_size: 10, is_published: true },
    { id: 'hw-2', title: 'Bài tập tuần 10 — Nguyên hàm cơ bản', description: 'Bảng nguyên hàm và phương pháp đổi biến.', grade: 12, session_size: 10, is_published: true },
    { id: 'hw-3', title: 'Bài tập tuần 11 — Tích phân từng phần', description: null, grade: 12, session_size: 10, is_published: true },
    { id: 'hw-4', title: 'Bài tập tuần 8 — Tính đơn điệu của hàm số', description: 'Xét dấu đạo hàm, lập bảng biến thiên.', grade: 12, session_size: 10, is_published: true },
    { id: 'hw-5', title: 'Bài tập bổ sung — Oxyz: phương trình mặt phẳng', description: 'Dành cho bạn muốn luyện thêm trước kiểm tra.', grade: 12, session_size: 10, is_published: true },
  ]
  const HW = [
    // [assignment, homework, hạn (ngày tính từ hôm nay), tổng câu, đã làm, đúng, trạng thái, theory]
    ['as-1', 'hw-4', -12, 20, 20, 17, 'submitted', 'th-don-dieu'],
    ['as-2', 'hw-1', -2, 15, 9, 3, 'in_progress', 'th-cuc-tri'],
    ['as-3', 'hw-2', 2, 20, 8, 5, 'in_progress', 'th-nguyen-ham'],
    ['as-4', 'hw-3', 5, 12, 0, 0, null, 'th-tich-phan'],
    ['as-5', 'hw-5', 9, 10, 0, 0, null, 'th-mat-phang'],
  ]
  db.homework_assignments = []
  db.homework_assignment_recipients = []
  db.homework_attempts = []
  db.question_knowledge_links = []
  const questionMeta = []
  const answerMeta = []
  const LEVELS = ['NB', 'NB', 'TH', 'TH', 'VD', 'VDC']
  // Ngày có hoạt động trong bốn tuần gần đây (0 = hôm nay) — đủ cho chuỗi 4 ngày.
  const ACTIVE_DAYS = [0, 1, 2, 3, 5, 6, 8, 9, 12, 13, 14, 16, 19, 20, 23, 26]
  let dayCursor = 0

  for (const [assignmentId, homeworkId, dueIn, total, answered, correct, status, theoryId] of HW) {
    db.homework_assignments.push({
      id: assignmentId, homework_id: homeworkId, title: null,
      deadline: dueIn < 0 ? daysAgo(-dueIn) : daysAhead(dueIn), status: 'published', created_at: daysAgo(20),
    })
    db.homework_assignment_recipients.push({ id: `r-${assignmentId}`, assignment_id: assignmentId, class_id: 'class_12a1', student_id: null })
    for (let i = 0; i < total; i++) {
      const questionId = `${homeworkId}-q${i}`
      questionMeta.push({ homework_id: homeworkId, question_id: questionId, cognitive_level: LEVELS[i % LEVELS.length] })
      db.question_knowledge_links.push({ id: `l-${questionId}`, question_id: questionId, theory_id: theoryId, knowledge_block_id: null, weight: 1 })
    }
    if (status) {
      const attemptId = `hwa-${assignmentId}`
      db.homework_attempts.push({
        id: attemptId, assignment_id: assignmentId, student_id: S, status,
        answered_questions: answered, total_questions: total, correct_answers: correct,
        submitted_at: status === 'submitted' ? daysAgo(13) : null, started_at: daysAgo(15),
      })
      for (let i = 0; i < answered; i++) {
        const day = ACTIVE_DAYS[dayCursor % ACTIVE_DAYS.length]
        dayCursor++
        answerMeta.push({
          attempt_id: attemptId, question_id: `${homeworkId}-q${i}`,
          is_correct: i < correct, answered_at: daysAgo(day + 0.2),
        })
      }
    }
  }

  RPC.get_my_homework_question_metadata = () => ({ status: 200, body: questionMeta })
  RPC.get_my_homework_answer_metadata = () => ({ status: 200, body: answerMeta })

  // ── thống kê theo chủ đề / mức độ của trang Lịch sử ─────────────────────────
  const TAXONOMY = [
    // topic, category, section, [đúng, tổng], mức độ trội
    ['Toán 12', 'Ứng dụng đạo hàm', 'Tính đơn điệu', [11, 13]],
    ['Toán 12', 'Ứng dụng đạo hàm', 'Cực trị', [5, 11]],
    ['Toán 12', 'Ứng dụng đạo hàm', 'GTLN – GTNN', [6, 9]],
    ['Toán 12', 'Ứng dụng đạo hàm', 'Tiệm cận', [7, 8]],
    ['Toán 12', 'Nguyên hàm – Tích phân', 'Nguyên hàm', [8, 10]],
    ['Toán 12', 'Nguyên hàm – Tích phân', 'Tích phân từng phần', [3, 8]],
    ['Toán 12', 'Nguyên hàm – Tích phân', 'Ứng dụng tích phân', [4, 7]],
    ['Toán 12', 'Toạ độ trong không gian', 'Phương trình mặt phẳng', [6, 7]],
    ['Toán 12', 'Toạ độ trong không gian', 'Mặt cầu', [2, 5]],
    ['Toán 11', 'Dãy số – Cấp số', 'Cấp số cộng', [5, 6]],
    ['Toán 11', 'Dãy số – Cấp số', 'Cấp số nhân', [4, 6]],
  ]
  const examAnswerMeta = []
  TAXONOMY.forEach(([topic, category, section, [correct, total]], row) => {
    for (let i = 0; i < total; i++) {
      examAnswerMeta.push({
        attempt_id: 'att-h3', question_id: `tx-${row}-${i}`,
        is_correct: i < correct,
        difficulty: ((i + row) % 4) + 1,
        topic_id: `tp-${topic}`, topic_name: topic,
        category_id: `cat-${category}`, category_name: category,
        section_id: `sec-${section}`, section_name: section,
      })
    }
  })
  RPC.get_my_exam_answer_metadata = () => ({ status: 200, body: examAnswerMeta })

  RPC.get_simulation_leaderboard = () => ({
    status: 200,
    body: [
      { student_id: 'x1', full_name: 'Trần Thị Mai', score: 9.25, exam_title: 'Đề thi thử TN THPT 2026 — Lần 1', submit_time: daysAgo(1), rank: 1 },
      { student_id: 'x2', full_name: 'Lê Hoàng Nam', score: 9.0, exam_title: 'Đề thi thử TN THPT 2026 — Lần 1', submit_time: daysAgo(1), rank: 2 },
      { student_id: S, full_name: 'Nguyễn Văn An', score: 8.5, exam_title: 'Kiểm tra nhanh 20 phút — Hàm số và đồ thị', submit_time: daysAgo(13), rank: 3 },
    ],
  })

  // Thông báo ở đầu trang chủ.
  db.announcements.push({
    id: 'an-1', title: 'Lịch thi thử lần 2', content: 'Mở đề lúc 19:30 thứ Bảy tuần này, làm bài trong 90 phút.',
    type: 'new_exam', link_url: '/#exams', link_text: 'Xem đề', is_pinned: true, is_active: true,
    start_date: null, end_date: null, created_at: daysAgo(1),
  })
  extendResults({ db, RPC, daysAgo })
  void now
}

// ── lượt kết quả dựng sẵn cho trang /result ─────────────────────────────────
// Mỗi id là một trạng thái mà trang kết quả phải vẽ đúng. Đề, câu, điểm đều bịa.

function extendResults({ db, RPC, daysAgo }) {
  const S = db.profiles.find((row) => row.email === 'hocsinh.cu@example.com').id
  const minutesAgo = (n) => new Date(Date.now() - n * 60000).toISOString()

  const ans = (qid, list) => list.map(([content, ok], i) => ({
    id: `${qid}-a${i}`, question_id: qid, content, order_index: i, is_correct: ok,
  }))
  const q = (id, type, part, order, content, answers, extra = {}) => ({
    id, content, question_type: type, part_number: part, order_in_part: order,
    tikz_image_url: null, explanation: null, solution: null,
    answers: ans(id, answers), ...extra,
  })
  const sa = (questionId, fields) => ({
    id: `sa-${questionId}`, question_id: questionId,
    selected_answer: null, selected_answers: null, text_answer: null, is_correct: null,
    score: null, max_score: null, grading_status: null, grading_feedback: null,
    grading_confidence: null, grading_rubric_version: null, answer_hash: null, ...fields,
  })
  const attempt = (id, fields) => ({
    id, status: 'submitted', grading_status: 'completed', total_questions: null,
    correct_answers: null, score: null, pending_grading_count: 0, objective_points: null,
    essay_points: null, earned_points: null, max_points: 10,
    start_time: minutesAgo(72), submit_time: minutesAgo(6),
    result_released: true, answer_key_revealed: true, ...fields,
  })

  // ── Bộ câu dùng chung ─────────────────────────────────────────────────────
  const Q = {
    mc1: q('r-mc1', 'multiple_choice', 1, 1,
      'Hàm số $y = x^3 - 3x + 2$ đồng biến trên khoảng nào dưới đây?',
      [['$(-1; 1)$', false], ['$(1; +\\infty)$', true], ['$(-\\infty; 0)$', false], ['$(0; 2)$', false]],
      {
        explanation: '$y\' = 3x^2 - 3 > 0 \\Leftrightarrow x < -1$ hoặc $x > 1$.',
        solution: 'Ta có $y\' = 3(x-1)(x+1)$. Lập bảng xét dấu: $y\' > 0$ trên $(-\\infty; -1)$ và $(1; +\\infty)$. Vậy hàm số đồng biến trên $(1; +\\infty)$.',
      }),
    mc2: q('r-mc2', 'multiple_choice', 1, 2,
      'Họ nguyên hàm của hàm số $f(x) = 2x + \\cos x$ là',
      [['$x^2 - \\sin x + C$', false], ['$x^2 + \\sin x + C$', true], ['$2 + \\sin x + C$', false], ['$x^2 + \\cos x + C$', false]],
      { solution: '$\\displaystyle\\int (2x + \\cos x)\\,dx = x^2 + \\sin x + C$.' }),
    mc3: q('r-mc3', 'multiple_choice', 1, 3,
      'Trong không gian $Oxyz$, mặt phẳng $(P): 2x - y + 2z - 3 = 0$ có một vectơ pháp tuyến là',
      [['$\\vec n = (2; -1; 2)$', true], ['$\\vec n = (2; 1; 2)$', false], ['$\\vec n = (-1; 2; -3)$', false], ['$\\vec n = (2; -1; -3)$', false]],
      { explanation: 'Mặt phẳng $ax + by + cz + d = 0$ có vectơ pháp tuyến $(a; b; c)$.' }),
    mc4: q('r-mc4', 'multiple_choice', 1, 4,
      'Cho cấp số cộng $(u_n)$ có $u_1 = 2$ và công sai $d = 3$. Giá trị của $u_5$ bằng',
      [['$11$', false], ['$14$', true], ['$17$', false], ['$162$', false]],
      { solution: '$u_5 = u_1 + 4d = 2 + 12 = 14$.' }),
    tf1: q('r-tf1', 'true_false', 2, 1,
      'Cho hàm số $y = \\dfrac{2x+1}{x-1}$. Xét tính đúng sai của các mệnh đề sau:',
      [['Đồ thị có tiệm cận đứng $x = 1$.', true], ['Đồ thị có tiệm cận ngang $y = 2$.', true],
        ['Hàm số đồng biến trên $(1; +\\infty)$.', false], ['Đồ thị đi qua điểm $(0; -1)$.', true]],
      { solution: '$y\' = \\dfrac{-3}{(x-1)^2} < 0$ với mọi $x \\ne 1$ nên hàm số nghịch biến trên từng khoảng xác định — mệnh đề c) sai.' }),
    tf2: q('r-tf2', 'true_false', 2, 2,
      'Một hộp có $3$ bi đỏ và $2$ bi xanh. Lấy ngẫu nhiên $2$ bi.',
      [['Số cách lấy là $C_5^2 = 10$.', true], ['Xác suất lấy được $2$ bi đỏ là $\\dfrac{3}{10}$.', true],
        ['Xác suất lấy được $2$ bi khác màu là $\\dfrac{2}{5}$.', false], ['Xác suất có ít nhất một bi xanh là $\\dfrac{7}{10}$.', true]]),
    sa1: q('r-sa1', 'short_answer', 3, 1,
      'Giá trị nhỏ nhất của hàm số $y = x + \\dfrac{4}{x}$ trên khoảng $(0; +\\infty)$ bằng bao nhiêu?',
      [['4', true]],
      { solution: 'Theo bất đẳng thức Cô-si: $x + \\dfrac{4}{x} \\ge 2\\sqrt{4} = 4$, dấu bằng khi $x = 2$.' }),
    sa2: q('r-sa2', 'short_answer', 3, 2,
      'Tính tích phân $I = \\displaystyle\\int_0^1 (2x + 1)\\,dx$.',
      [['2', true]],
      { solution: '$I = \\left(x^2 + x\\right)\\Big|_0^1 = 2$.' }),
    es1: q('r-es1', 'essay', 4, 1,
      'Tìm tất cả giá trị của tham số $m$ để hàm số $y = x^3 - 3mx^2 + 3(m^2-1)x$ đạt cực tiểu tại $x = 2$.',
      []),
  }

  const objective = [Q.mc1, Q.mc2, Q.mc3, Q.mc4, Q.tf1, Q.tf2, Q.sa1, Q.sa2]
  const revealedAnswers = [
    sa('r-mc1', { selected_answer: 'r-mc1-a1', is_correct: true, score: 0.25, max_score: 0.25 }),
    sa('r-mc2', { selected_answer: 'r-mc2-a0', is_correct: false, score: 0, max_score: 0.25 }),
    sa('r-mc3', { selected_answer: 'r-mc3-a0', is_correct: true, score: 0.25, max_score: 0.25 }),
    // r-mc4: bỏ trống — không có dòng trả lời.
    sa('r-tf1', { selected_answers: { 0: true, 1: true, 2: true, 3: true }, is_correct: false, score: 0.5, max_score: 1 }),
    sa('r-tf2', { selected_answers: { 0: true, 1: true, 2: false, 3: true }, is_correct: true, score: 1, max_score: 1 }),
    sa('r-sa1', { text_answer: '4', is_correct: true, score: 0.5, max_score: 0.5 }),
    sa('r-sa2', { text_answer: '3', is_correct: false, score: 0, max_score: 0.5 }),
  ]

  const exam = (id, title, mode = 'simulation', duration = 90) => ({ id, title, duration, subject: 'Toán', exam_mode: mode })

  const BUNDLES = {
    // Đã công bố, đủ ba dạng câu cũ: đúng, sai, bỏ trống, Đúng/Sai đúng một phần.
    'demo-ketqua': {
      exam: exam('exam-tn-2026-l1', 'Đề thi thử TN THPT 2026 — Lần 1'),
      attempt: attempt('demo-ketqua', { score: 7.5, total_questions: 8, correct_answers: 4 }),
      questions: objective,
      student_answers: revealedAnswers,
    },
    // Ôn tập: nút quay lại phải về danh sách ôn tập.
    'demo-on-tap': {
      exam: exam('exam-on-tich-phan', 'Ôn tập Tích phân — làm lại tuỳ ý', 'practice', 0),
      attempt: attempt('demo-on-tap', { score: 6.7, total_questions: 3, correct_answers: 2, start_time: minutesAgo(30) }),
      questions: [Q.mc2, Q.sa2, Q.sa1],
      student_answers: [revealedAnswers[1], revealedAnswers[5], revealedAnswers[6]],
    },
    // Giáo viên chưa công bố kết quả: không được lộ đúng/sai.
    'demo-chua-cong-bo': {
      exam: exam('exam-gk1-11', 'Đề giữa kì 1 — Lớp 11'),
      attempt: attempt('demo-chua-cong-bo', { score: null, result_released: false, answer_key_revealed: false }),
      questions: [Q.mc1, Q.mc3, Q.tf1, Q.sa1],
      student_answers: [
        sa('r-mc1', { selected_answer: 'r-mc1-a1' }),
        sa('r-tf1', { selected_answers: { 0: true, 1: false, 2: true, 3: true } }),
        sa('r-sa1', { text_answer: '4' }),
      ],
    },
    // Tự luận đang chờ giáo viên duyệt: chưa có điểm tổng.
    'demo-cho-cham': {
      exam: exam('exam-hk1-12', 'Đề thi học kì 1 — Lớp 12'),
      attempt: attempt('demo-cho-cham', {
        grading_status: 'pending_review', pending_grading_count: 1, score: null,
        result_released: false, answer_key_revealed: false,
      }),
      questions: [Q.mc1, Q.mc2, Q.es1],
      student_answers: [
        sa('r-mc1', { selected_answer: 'r-mc1-a1' }),
        sa('r-mc2', { selected_answer: 'r-mc2-a1' }),
        sa('r-es1', {
          text_answer: "$y' = 3x^2 - 6mx + 3(m^2-1)$. Hàm số đạt cực tiểu tại $x = 2$ thì $y'(2) = 0 \\Rightarrow m^2 - 4m + 3 = 0 \\Rightarrow m = 1$ hoặc $m = 3$.",
          grading_status: 'pending_review', max_score: 1,
        }),
      ],
    },
    // AI đã chấm, đã công bố: điểm phải mang nhãn "có thể thay đổi".
    'demo-ai-cham': {
      exam: exam('exam-hk1-12', 'Đề thi học kì 1 — Lớp 12'),
      attempt: attempt('demo-ai-cham', { score: 6.8 }),
      questions: [Q.mc1, Q.mc2, Q.es1],
      student_answers: [
        sa('r-mc1', { selected_answer: 'r-mc1-a1', is_correct: true }),
        sa('r-mc2', { selected_answer: 'r-mc2-a0', is_correct: false }),
        sa('r-es1', {
          text_answer: "$y' = 3x^2 - 6mx + 3(m^2-1)$, $y'(2) = 0 \\Rightarrow m = 1$ hoặc $m = 3$. Thử lại với $y''(2) > 0$ được $m = 3$.",
          grading_status: 'ai_graded', is_correct: true, score: 0.75, max_score: 1,
          grading_feedback: 'Tìm đúng hai giá trị của m và có bước thử lại bằng đạo hàm cấp hai, nhưng kết luận sai: với m = 3 thì y″(2) = −6 < 0.',
        }),
      ],
    },
  }

  const original = RPC.get_exam_attempt_questions
  RPC.get_exam_attempt_questions = (user, args) => {
    const bundle = BUNDLES[args?.p_attempt_id]
    if (bundle) return user ? { status: 200, body: bundle } : { status: 403, body: { message: 'UNAUTHENTICATED' } }
    return original(user, args)
  }

  // Trang chuẩn bị: một lượt thi thử đang dở, còn giờ.
  db.exam_attempts.push({
    id: 'att-dang-thi', exam_id: 'exam-gk1-11', student_id: S, status: 'in_progress',
    grading_status: 'not_required', attempt_number: 1, start_time: minutesAgo(23), submit_time: null,
    score: null, correct_answers: null, total_questions: 22, created_at: minutesAgo(23),
  })
  void daysAgo
}
