import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import LandingHeader from '@/components/landing/LandingHeader'
import LandingFooter from '@/components/landing/LandingFooter'
import { getPublicBrand } from '@/lib/landing/public-catalog'

/**
 * CHÍNH SÁCH QUYỀN RIÊNG TƯ — `/chinh-sach-bao-mat`, công khai.
 *
 * Google Play và App Store đều bắt khai một đường link chính sách quyền riêng
 * tư. Trang này áp cho CẢ website lẫn app điện thoại, vì hai bên dùng chung một
 * database.
 *
 * NGUYÊN TẮC VIẾT: mỗi câu phải khớp với code đang chạy. Thêm một loại dữ liệu
 * mới (cột, bảng, nhà cung cấp AI, công cụ đo lường) thì phải sửa trang này
 * cùng lúc — một chính sách nói sai về dữ liệu thì tệ hơn không có. Nguồn của
 * từng mục:
 *   - Hồ sơ: `profiles`; đăng nhập Google: Supabase Auth.
 *   - Bài làm: `exam_attempts`, `student_answers`, `homework_*`.
 *   - Ảnh tự luận: bucket private `essay-uploads`; TTL ở `/api/essay-ai/uploads-ttl`
 *     (mặc định 365 ngày; ảnh khách tự vào 3 ngày, `guest_uploads_due_for_purge`).
 *   - Khách: `guest_exam_links.guest_name`, `guest_ai_usage.ip_hash` (HMAC, không
 *     lưu IP); chuyển bài sang tài khoản: `claim_guest_result` (20261227).
 *   - AI: `src/lib/essay-ai/model-allowlist.ts` (OpenAI, Gemini, DeepSeek);
 *     `redaction.ts` bỏ thông tin cá nhân khỏi gói chấm.
 *   - Nhật ký thi: `anti_cheat_logs`.
 *   - Chống bot: Cloudflare Turnstile (`src/lib/auth/captcha.ts`).
 *   - Xoá tài khoản: `/xoa-tai-khoan`, `POST /api/account/delete`.
 *
 * CHỦ DỰ ÁN cần đọc lại trước khi nộp lên cửa hàng: đây là bản mô tả kỹ thuật
 * trung thực, không phải văn bản do luật sư soạn.
 */

export const metadata: Metadata = {
  title: 'Chính sách quyền riêng tư | Minh Math',
  description: 'Minh Math thu thập dữ liệu gì, dùng để làm gì, lưu bao lâu và cách xoá.',
}

export const dynamic = 'force-dynamic'

const UPDATED_AT = '24/12/2026'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8 space-y-3">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{title}</h2>
      <div className="space-y-3 text-slate-700 dark:text-slate-200">{children}</div>
    </section>
  )
}

export default async function PrivacyPolicyPage() {
  const brand = await getPublicBrand()
  const brandName = brand.name || 'Minh Math'

  return (
    <div className="min-h-screen transition-colors">
      <LandingHeader brandName={brandName} hotline={brand.hotline} />

      <main className="mx-auto max-w-3xl px-4 pb-20 pt-8 leading-relaxed sm:px-6">
        <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Chính sách quyền riêng tư</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Cập nhật lần cuối: {UPDATED_AT}</p>
        <p className="mt-4 text-slate-700 dark:text-slate-200">
          Trang này nói rõ {brandName} — website và app điện thoại luyện thi Toán — thu thập dữ liệu
          gì của bạn, dùng để làm gì, lưu bao lâu, và cách bạn tự xoá. Website và app dùng chung một
          hệ thống, nên chính sách này áp cho cả hai.
        </p>

        <Section title="1. Dữ liệu chúng tôi thu thập">
          <p><strong>Khi bạn tạo tài khoản:</strong> email, họ tên, trường, khối lớp. Nếu bạn đăng nhập bằng Google, chúng tôi nhận email và tên từ tài khoản Google; chúng tôi không nhận mật khẩu Google của bạn.</p>
          <p><strong>Khi bạn học và làm bài:</strong> đề bạn đã làm, câu trả lời, điểm, thời điểm bắt đầu và nộp bài, câu hỏi bạn lưu để ôn lại, góp ý bạn gửi về câu hỏi, mục tiêu và huy hiệu.</p>
          <p><strong>Khi bạn nộp bài tự luận bằng ảnh:</strong> ảnh chụp bài làm và chữ hệ thống đọc được từ ảnh.</p>
          <p><strong>Trong lúc làm bài thi thử:</strong> việc bạn rời khỏi trang hoặc app, và thời gian không thao tác. Đây là nhật ký để giáo viên tham khảo; hệ thống không tự trừ điểm hay khoá bài vì nó.</p>
          <p><strong>Khi bạn điền đơn đăng ký học trên trang chủ:</strong> họ tên, email, số điện thoại, lớp muốn học, và nếu bạn ghi thêm thì tên, số điện thoại phụ huynh và ghi chú.</p>
          <p><strong>Khi bạn làm đề không cần tài khoản:</strong> họ tên bạn nhập, bài làm của lượt đó, và nếu bạn nhờ AI chấm ảnh thì một mã băm của địa chỉ IP để giới hạn số lượt. Chúng tôi không lưu địa chỉ IP gốc. Nếu sau đó bạn tạo tài khoản, bài vừa làm được chuyển sang tài khoản đó.</p>
          <p>Chúng tôi <strong>không</strong> thu thập vị trí, danh bạ, ảnh trong máy (ngoài ảnh bạn tự chọn để nộp bài), và không dùng công cụ quảng cáo hay theo dõi quảng cáo.</p>
        </Section>

        <Section title="2. Chúng tôi dùng dữ liệu để làm gì">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Cho bạn đăng nhập, làm bài, xem kết quả và lời giải.</li>
            <li>Chấm điểm và cho giáo viên của lớp xem bài làm, điểm, tiến độ của học sinh trong lớp mình phụ trách.</li>
            <li>Gợi ý bài nên ôn dựa trên những câu bạn làm sai.</li>
            <li>Liên hệ lại khi bạn gửi đơn đăng ký học.</li>
          </ul>
          <p>Chúng tôi không bán dữ liệu của bạn, và không dùng nó để quảng cáo.</p>
        </Section>

        <Section title="3. Dịch vụ bên thứ ba xử lý dữ liệu">
          <ul className="list-disc space-y-1.5 pl-5">
            <li><strong>Supabase:</strong> lưu trữ cơ sở dữ liệu, tài khoản đăng nhập và ảnh bài làm.</li>
            <li><strong>Vercel:</strong> chạy website.</li>
            <li><strong>Google:</strong> khi bạn chọn đăng nhập bằng Google.</li>
            <li><strong>Cloudflare Turnstile:</strong> ô kiểm tra chống bot ở trang đăng ký và đăng nhập.</li>
            <li><strong>YouTube, jsDelivr, TikZJax:</strong> video bài giảng và thư viện hiển thị công thức, hình vẽ. Khi tải chúng, trình duyệt của bạn kết nối thẳng tới các dịch vụ này.</li>
            <li>
              <strong>Dịch vụ AI (OpenAI, Google Gemini, DeepSeek — tuỳ cấu hình):</strong> đọc chữ trong ảnh bài tự luận và gợi ý điểm theo đáp án của giáo viên. Hệ thống <strong>không gửi kèm</strong> họ tên, email hay lớp của bạn. Ảnh được gửi nguyên như bạn chụp, nên đừng viết họ tên lên phần giấy sẽ chụp. Điểm do AI chấm luôn được ghi rõ và giáo viên có thể sửa.
            </li>
          </ul>
        </Section>

        <Section title="4. Ai xem được dữ liệu của bạn">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Bạn.</li>
            <li>Giáo viên phụ trách lớp của bạn và quản trị hệ thống.</li>
            <li>Học sinh khác <strong>không</strong> xem được bài làm của bạn. Bảng xếp hạng thi thử hiện tên và điểm trung bình.</li>
          </ul>
        </Section>

        <Section title="5. Lưu bao lâu">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Tài khoản và bài làm: tới khi bạn xoá tài khoản.</li>
            <li>Ảnh bài tự luận: tự xoá sau tối đa 365 ngày (chữ đọc được và điểm vẫn giữ để bài đã chấm còn ý nghĩa). Ảnh của khách tự vào làm đề: 3 ngày; ảnh nộp qua link giáo viên gửi thì theo hạn chung.</li>
            <li>Đơn đăng ký học: tới khi trung tâm hoặc bạn yêu cầu xoá.</li>
          </ul>
        </Section>

        <Section title="6. Xoá tài khoản và dữ liệu">
          <p>
            Học sinh tự xoá được tài khoản bất cứ lúc nào: trong app (Cá nhân → Tài khoản &amp; mật khẩu
            → Xoá tài khoản) hoặc tại trang{' '}
            <Link href="/xoa-tai-khoan" className="font-medium text-teal-700 underline dark:text-teal-400">
              Xoá tài khoản
            </Link>
            . Xoá là vĩnh viễn: tài khoản, hồ sơ, bài làm, điểm, ảnh bài làm và mọi dữ liệu học tập đi kèm bị xoá khỏi hệ thống.
          </p>
          <p>Tài khoản giáo viên/quản trị và đơn đăng ký học được xoá theo yêu cầu gửi về trung tâm.</p>
        </Section>

        <Section title="7. Học sinh chưa đủ tuổi trưởng thành">
          <p>
            Phần lớn người dùng là học sinh phổ thông. Nếu bạn chưa đủ 18 tuổi, hãy dùng dịch vụ khi cha mẹ
            hoặc người giám hộ đã biết và đồng ý. Cha mẹ có thể yêu cầu xem hoặc xoá dữ liệu của con qua liên hệ bên dưới.
          </p>
        </Section>

        <Section title="8. Bảo mật">
          <p>
            Dữ liệu truyền qua kết nối mã hoá (HTTPS). Quyền xem dữ liệu được kiểm ở phía máy chủ theo từng
            tài khoản, không chỉ ở giao diện. Ảnh bài làm lưu ở kho riêng tư, chỉ mở được bằng đường link có hạn.
          </p>
        </Section>

        <Section title="9. Liên hệ">
          <p>
            Câu hỏi về dữ liệu của bạn, hoặc yêu cầu xem/sửa/xoá:{' '}
            {brand.email ? (
              <a className="font-medium text-teal-700 underline dark:text-teal-400" href={`mailto:${brand.email}`}>
                {brand.email}
              </a>
            ) : (
              'liên hệ giáo viên phụ trách lớp của bạn'
            )}
            {brand.hotline ? <> · điện thoại {brand.hotline}</> : null}.
          </p>
          <p>Khi chính sách thay đổi, chúng tôi cập nhật ngày ở đầu trang này.</p>
        </Section>
      </main>

      <LandingFooter
        brandName={brandName}
        copyright={brand.copyright || '© 2025 Minh Math. Luyện Thi Toán - Tin Cấp 2/Cấp 3'}
        hotline={brand.hotline}
        email={brand.email}
        address={brand.address}
        facebookUrl={brand.facebook_page}
        teacherFacebookUrl={brand.facebook_teacher}
      />
    </div>
  )
}
