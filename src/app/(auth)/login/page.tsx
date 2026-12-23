import LoginClient from './LoginClient'

/**
 * Dựng theo từng request, không dựng sẵn lúc build.
 *
 * Trang đọc `next`, `error`, `expired` từ URL. Dựng sẵn thì HTML đầu tiên không
 * biết các giá trị đó: người mở `/login?next=/admin` thấy màn đăng nhập của học
 * sinh nháy lên rồi mới đổi sang màn quản trị. `await searchParams` là chỗ nói
 * với Next rằng trang phụ thuộc vào request.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await searchParams
  return <LoginClient />
}
