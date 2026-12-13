import type { Metadata } from 'next'
import { IntegralClient } from '@/components/tools/clients'

export const metadata: Metadata = {
  title: 'Tích phân · Diện tích · Thể tích',
}

export default function IntegralPage() {
  return <IntegralClient />
}
