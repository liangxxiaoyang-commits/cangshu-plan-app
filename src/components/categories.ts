import { Landmark, Layers, PiggyBank, TrendingUp } from 'lucide-react'

export const currencyNames = { CNY: '人民币', USD: '美元', HKD: '港币' } as const

export const categories = [
  { key: 'fixed_income', label: '稳健固收', icon: Landmark, color: '#659b89' },
  { key: 'global_equity', label: '全球权益', icon: TrendingUp, color: '#849ad2' },
  { key: 'gold', label: '黄金', icon: Layers, color: '#eab340' },
  { key: 'cash', label: '应急现金', icon: PiggyBank, color: '#ed9470' },
] as const
