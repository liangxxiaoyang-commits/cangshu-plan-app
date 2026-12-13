import { Pie, PieChart } from 'recharts'
import type { Amounts } from '@/lib/finance/integer'
import { categories } from './categories'

export default function AllocationRing({ values }: { values: Amounts }) {
  const data = categories.map(({ key, label, color }) => ({ name: label, value: values[key], fill: color }))
    .filter(row => row.value > 0)
  return <PieChart width={118} height={118} accessibilityLayer={false}>
    <Pie data={data} dataKey="value" innerRadius={40} outerRadius={56} paddingAngle={2}
      startAngle={90} endAngle={-270} stroke="none" cornerRadius={3} isAnimationActive={false} />
  </PieChart>
}
