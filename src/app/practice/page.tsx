import { redirect } from 'next/navigation'

export default function LegacyPracticePage() {
  redirect('/student/exams?loai=on-tap')
}
