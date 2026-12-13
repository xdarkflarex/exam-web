import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { CAPTCHA_ERROR_MESSAGE, isCaptchaError, readCaptchaToken, withCaptchaToken } from '@/lib/auth/captcha'

/**
 * POST /api/auth/signup
 * 
 * Creates a new student account with email/password.
 * 
 * SECURITY:
 * - Role is hardcoded as 'student' (no user input)
 * - Email uniqueness: do Supabase Auth báo, SAU bước kiểm Turnstile (không tự
 *   đọc `profiles` trước — xem ghi chú ở thân hàm)
 * - Password validation
 * - No auto-login after signup
 * 
 * ERROR HANDLING:
 * - Explicit handling for all error cases
 * - User-friendly Vietnamese error messages
 * - Handles orphaned auth.users (profile creation failure)
 */
export async function POST(request: NextRequest) {
  try {
    // ============================================
    // PARSE REQUEST BODY
    // ============================================
    let body
    try {
      body = await request.json()
    } catch {
      return NextResponse.json(
        { error: 'Dữ liệu không hợp lệ. Vui lòng thử lại.', code: 'INVALID_JSON' },
        { status: 400 }
      )
    }
    
    const { email, password, fullName, school, grade } = body
    // Token Turnstile từ trình duyệt; Supabase Auth mới là nơi kiểm (src/lib/auth/captcha.ts).
    const captchaToken = readCaptchaToken(body?.captchaToken)

    // ============================================
    // INPUT VALIDATION
    // ============================================
    if (!email || typeof email !== 'string') {
      return NextResponse.json(
        { error: 'Email là bắt buộc', code: 'EMAIL_REQUIRED' },
        { status: 400 }
      )
    }
    
    if (!password || typeof password !== 'string') {
      return NextResponse.json(
        { error: 'Mật khẩu là bắt buộc', code: 'PASSWORD_REQUIRED' },
        { status: 400 }
      )
    }
    
    if (!fullName || typeof fullName !== 'string') {
      return NextResponse.json(
        { error: 'Họ tên là bắt buộc', code: 'FULLNAME_REQUIRED' },
        { status: 400 }
      )
    }

    const normalizedEmail = email.toLowerCase().trim()
    const trimmedFullName = fullName.trim()

    // Email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(normalizedEmail)) {
      return NextResponse.json(
        { error: 'Định dạng email không hợp lệ', code: 'INVALID_EMAIL_FORMAT' },
        { status: 400 }
      )
    }

    // Password strength validation
    if (password.length < 8) {
      return NextResponse.json(
        { error: 'Mật khẩu phải có ít nhất 8 ký tự', code: 'PASSWORD_TOO_SHORT' },
        { status: 400 }
      )
    }
    
    // Check for password complexity
    const hasUppercase = /[A-Z]/.test(password)
    const hasLowercase = /[a-z]/.test(password)
    const hasNumber = /[0-9]/.test(password)
    
    if (!hasUppercase || !hasLowercase || !hasNumber) {
      return NextResponse.json(
        { error: 'Mật khẩu phải chứa ít nhất 1 chữ hoa, 1 chữ thường và 1 số', code: 'PASSWORD_WEAK' },
        { status: 400 }
      )
    }

    // Full name validation
    if (trimmedFullName.length < 2) {
      return NextResponse.json(
        { error: 'Họ tên phải có ít nhất 2 ký tự', code: 'FULLNAME_TOO_SHORT' },
        { status: 400 }
      )
    }

    const cookieStore = await cookies()
    
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          get(name: string) {
            return cookieStore.get(name)?.value
          },
          set(name: string, value: string, options: CookieOptions) {
            cookieStore.set({ name, value, ...options })
          },
          remove(name: string, options: CookieOptions) {
            cookieStore.delete({ name, ...options })
          },
        },
      }
    )

    // ============================================
    // KHÔNG KIỂM "EMAIL ĐÃ CÓ" TRƯỚC SUPABASE AUTH (bỏ 2026-12-14)
    // ============================================
    //
    // Bản trước đọc `profiles` theo email ngay đây và trả 409 "Email này đã được
    // đăng ký" — TRƯỚC khi Supabase kiểm token Turnstile. Tức là bot không cần
    // qua ô chống bot vẫn dò được email nào đã có tài khoản, và mỗi lần dò là
    // một truy vấn database miễn phí. Token Turnstile chỉ dùng được MỘT lần nên
    // không thể kiểm nó ở đây rồi gửi tiếp cho Supabase.
    //
    // `signUp` tự báo email trùng (lỗi `user_already_exists`, hoặc user giả có
    // `identities` rỗng khi bật xác minh email) — và chỉ báo SAU khi token đạt.
    // `profiles.id` trỏ về `auth.users`, nên không có email nào nằm trong
    // `profiles` mà thiếu trong Auth: bỏ bước này không để lọt trường hợp nào.

    // ============================================
    // CREATE SUPABASE AUTH USER
    // ============================================
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email: normalizedEmail,
      password: password,
      options: withCaptchaToken(
        {
          data: {
            full_name: trimmedFullName,
          },
        },
        captchaToken
      ),
    })

    if (authError) {
      console.error('Supabase auth signup error:', authError.message, authError.code)

      if (isCaptchaError(authError)) {
        return NextResponse.json(
          { error: CAPTCHA_ERROR_MESSAGE, code: 'CAPTCHA_FAILED' },
          { status: 400 }
        )
      }

      // Handle specific Supabase errors with user-friendly messages
      const errorMessage = authError.message.toLowerCase()
      
      if (errorMessage.includes('user already registered') || 
          errorMessage.includes('email already') ||
          authError.code === 'user_already_exists') {
        return NextResponse.json(
          { error: 'Email này đã được đăng ký. Vui lòng đăng nhập.', code: 'AUTH_EMAIL_EXISTS' },
          { status: 409 }
        )
      }
      
      if (errorMessage.includes('password') && errorMessage.includes('weak')) {
        return NextResponse.json(
          { error: 'Mật khẩu quá yếu. Vui lòng sử dụng mật khẩu mạnh hơn.', code: 'AUTH_PASSWORD_WEAK' },
          { status: 400 }
        )
      }
      
      if (errorMessage.includes('password') && errorMessage.includes('at least')) {
        return NextResponse.json(
          { error: 'Mật khẩu không đáp ứng yêu cầu bảo mật.', code: 'AUTH_PASSWORD_POLICY' },
          { status: 400 }
        )
      }
      
      if (errorMessage.includes('invalid email')) {
        return NextResponse.json(
          { error: 'Email không hợp lệ.', code: 'AUTH_INVALID_EMAIL' },
          { status: 400 }
        )
      }
      
      if (errorMessage.includes('rate limit') || errorMessage.includes('too many')) {
        return NextResponse.json(
          { error: 'Quá nhiều yêu cầu. Vui lòng thử lại sau vài phút.', code: 'RATE_LIMITED' },
          { status: 429 }
        )
      }

      // Generic auth error
      return NextResponse.json(
        { error: 'Không thể tạo tài khoản xác thực. Vui lòng thử lại sau.', code: 'AUTH_ERROR' },
        { status: 500 }
      )
    }

    const user = authData.user
    
    // Check for fake signup (email confirmation required but user not created)
    if (!user || !user.id) {
      return NextResponse.json(
        { error: 'Không thể tạo tài khoản. Máy chủ xác thực không phản hồi.', code: 'AUTH_NO_USER' },
        { status: 500 }
      )
    }
    
    // Check if this is a "fake" signup where email confirmation is pending
    // In this case, identities array will be empty
    if (authData.user?.identities?.length === 0) {
      return NextResponse.json(
        // Supabase trả đúng dạng này cho email ĐÃ có tài khoản (đã xác minh
        // hay chưa), để không lộ trạng thái — nên lời báo phải đúng cho cả hai.
        { error: 'Email này đã được đăng ký. Vui lòng đăng nhập, hoặc kiểm tra hộp thư nếu chưa xác minh email.', code: 'EMAIL_UNVERIFIED' },
        { status: 409 }
      )
    }

    // ============================================
    // LỚP: ĐỔI TỪ Ô CHỮ TỰ DO SANG KHOÁ THẬT
    // ============================================
    //
    // Trước đây form đăng ký là một ô chữ tự do ("VD: 12A1") và giá trị gõ vào
    // được ghi thẳng vào `profiles.class_id`. Nhưng `class_id` là KHOÁ trỏ tới
    // `classes.id` — mà `classes.id` có dạng `class_1781517811246`. Không có
    // FOREIGN KEY nào chặn, nên database nhận tuốt: `"10a1"`, `"9/1"`, `"12"`.
    // Học sinh đó không thuộc lớp nào cả, dù nhìn hồ sơ thì tưởng có.
    //
    // Hậu quả im lặng: bài tập giao theo lớp không tới được họ
    // (`homework_assignment_recipients` khớp theo `class_id`), họ không xuất
    // hiện trong bộ lọc lớp ở trang quản trị, và số học sinh của lớp đếm thiếu.
    //
    // Giờ client gửi 10/11/12, server tra ra `classes.id` thật. Client KHÔNG
    // được gửi `class_id` nữa: nhận khoá từ client là mở lại đúng cái cửa vừa
    // đóng, chỉ khác là lần này giá trị rác đến từ người biết mình đang làm gì.
    const gradeNumber = Number(grade)
    let resolvedClassId: string | null = null
    if ([10, 11, 12].includes(gradeNumber)) {
      // Nhiều lớp cùng khối thì lấy lớp tạo sớm nhất, cho kết quả ỔN ĐỊNH giữa
      // các lần đăng ký. Giáo viên chuyển học sinh sang lớp đúng ở
      // `/admin/classes` — việc đó vốn đã phải làm bằng tay.
      const { data: classRow } = await supabase
        .from('classes')
        .select('id')
        .eq('grade', gradeNumber)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()
      resolvedClassId = classRow?.id ?? null
    }
    // Khối chưa có lớp nào thì `class_id` để NULL. KHÔNG tự tạo lớp ở đây: tạo
    // lớp là việc của giáo viên, và để một luồng đăng ký công khai sinh ra bản
    // ghi lớp là cho người lạ ghi vào bảng quản trị.

    // ============================================
    // CREATE PROFILE RECORD
    // ============================================
    // Role is hardcoded as 'student' for security - NEVER from user input
    const { error: profileError } = await supabase
      .from('profiles')
      .insert({
        id: user.id,
        email: normalizedEmail,
        role: 'student', // HARDCODED - no user input for role
        full_name: trimmedFullName,
        school: school?.trim() || null,
        class_id: resolvedClassId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })

    if (profileError) {
      console.error('Profile creation error:', profileError.message, profileError.code)
      
      // Handle specific profile errors
      if (profileError.code === '23505') { // Unique violation
        return NextResponse.json(
          { error: 'Hồ sơ với email này đã tồn tại. Vui lòng đăng nhập.', code: 'PROFILE_EXISTS' },
          { status: 409 }
        )
      }
      
      if (profileError.code === '23503') { // Foreign key violation
        return NextResponse.json(
          { error: 'Lỗi liên kết tài khoản. Vui lòng thử lại.', code: 'PROFILE_FK_ERROR' },
          { status: 500 }
        )
      }
      
      // Profile creation failed but auth user exists
      // This creates an orphaned auth user - log for admin attention
      console.error(`CRITICAL: Orphaned auth user created. User ID: ${user.id}, Email: ${normalizedEmail}`)
      
      return NextResponse.json(
        { 
          error: 'Tạo hồ sơ thất bại. Tài khoản đã được tạo một phần. Vui lòng liên hệ hỗ trợ hoặc thử đăng nhập.', 
          code: 'PROFILE_CREATE_FAILED',
          details: 'Auth user created but profile insert failed'
        },
        { status: 500 }
      )
    }

    // ============================================
    // SUCCESS RESPONSE
    // ============================================
    return NextResponse.json({
      success: true,
      message: 'Tài khoản đã được tạo thành công. Vui lòng đăng nhập.',
      code: 'SIGNUP_SUCCESS',
      user: {
        id: user.id,
        email: user.email,
        fullName: trimmedFullName,
      }
    })

  } catch (error) {
    console.error('Signup API unexpected error:', error)
    return NextResponse.json(
      { error: 'Lỗi máy chủ không mong đợi. Vui lòng thử lại sau.', code: 'INTERNAL_ERROR' },
      { status: 500 }
    )
  }
}

/**
 * Handle non-POST requests
 */
export async function GET() {
  return NextResponse.json(
    { error: 'Method not allowed' },
    { status: 405 }
  )
}
