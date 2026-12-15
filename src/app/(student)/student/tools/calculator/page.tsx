import type { Metadata } from 'next'
import { CalculatorClient } from '@/components/tools/clients'

export const metadata: Metadata = {
  title: 'Bấm máy tính (theo fx-580VN X)',
}

export default function CalculatorPage() {
  return <CalculatorClient />
}
