import type { Metadata } from 'next'
import Link from 'next/link'
import LandingHeader from '@/components/landing/LandingHeader'
import LandingFooter from '@/components/landing/LandingFooter'
import { getPublicBrand } from '@/lib/landing/public-catalog'
import DeleteAccountPanel from './DeleteAccountPanel'

/**
 * XOÁ TÀI KHOẢN — `/xoa-tai-khoan`, công khai.
 *
 * Google Play bắt app có tạo tài khoản phải khai một ĐƯỜNG LINK WEB nơi người
 * dùng xoá được tài khoản mà không cần mở app (Play Console → App content →
 * Data deletion). Đây là đường link đó. App điện thoại có nút xoá riêng trong
 * màn Tài khoản; cả hai cùng gọi `POST /api/account/delete`.
 *
 * Công khai trong middleware để người chưa đăng nhập vẫn đọc được trang này biết
 * phải làm gì; nút xoá tự kiểm phiên ở trình duyệt.
 */

export const metadata: Metadata = {
  title: 'Xoá tài khoản | Minh Math',
  description: 'Cách xoá tài khoản Minh Math và dữ liệu học tập đi kèm.',
}

export const dynamic = 'force-dynamic'

export default async function DeleteAccountPage() {
  const brand = await getPublicBrand()
  const brandName = brand.name || 'Minh Math'

  return (
    <div className="min-h-screen transition-colors">
      <LandingHeader brandName={brandName} hotline={brand.hotline} />

      <main className="mx-auto max-w-2xl px-4 pb-20 pt-8 sm:px-6">
        <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Xoá tài khoản</h1>
        <p className="mt-3 text-slate-600 dark:text-slate-300">
          Bạn có thể tự xoá tài khoản {brandName} của mình bất cứ lúc nào, trên trang này hoặc
          trong app điện thoại (Cá nhân → Tài khoản &amp; mật khẩu → Xoá tài khoản).
        </p>

        <section className="mt-8 space-y-3 text-slate-700 dark:text-slate-200">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Những gì bị xoá</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Tài khoản đăng nhập (email, mật khẩu, liên kết Google).</li>
            <li>Hồ sơ: họ tên, trường, khối lớp.</li>
            <li>
              Toàn bộ bài làm thi thử, ôn tập, bài tập về nhà; điểm; câu trả lời; ảnh bài tự luận
              và chữ đọc được từ ảnh.
            </li>
            <li>Câu hỏi đã lưu, góp ý đã gửi, mục tiêu, huy hiệu, mức thành thạo theo bài học.</li>
            <li>Kết quả tự luyện theo bài và nhật ký hoạt động trong lúc làm bài thi thử.</li>
          </ul>

          <h2 className="pt-4 text-lg font-semibold text-slate-900 dark:text-white">
            Những gì không bị xoá
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              Đơn đăng ký học (nếu bạn từng điền trên trang chủ): đó là hồ sơ tuyển sinh của trung
              tâm. Đơn được gỡ liên kết khỏi tài khoản nhưng họ tên, email và số điện thoại trên
              đơn vẫn còn. Muốn xoá cả đơn, hãy liên hệ trung tâm
              {brand.email ? (
                <>
                  {' '}qua <a className="underline" href={`mailto:${brand.email}`}>{brand.email}</a>
                </>
              ) : null}
              .
            </li>
            <li>
              Bảng xếp hạng và thống kê tổng của lớp được tính lại từ dữ liệu còn lại, nên điểm của
              bạn không còn xuất hiện ở đó.
            </li>
          </ul>

          <p className="pt-4 font-medium text-red-700 dark:text-red-300">
            Xoá là vĩnh viễn. Không có thùng rác và không khôi phục được.
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Tài khoản giáo viên và quản trị không tự xoá được ở đây, vì lớp học và đề thi của cả lớp
            gắn với chúng — hãy liên hệ quản trị hệ thống.
          </p>
        </section>

        <section className="mt-8">
          <DeleteAccountPanel />
        </section>

        <p className="mt-8 text-sm text-slate-500 dark:text-slate-400">
          Xem thêm{' '}
          <Link href="/chinh-sach-bao-mat" className="font-medium text-teal-700 underline dark:text-teal-400">
            Chính sách quyền riêng tư
          </Link>
          .
        </p>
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
