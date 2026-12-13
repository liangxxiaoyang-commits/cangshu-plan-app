import type { CategoryKey, SnapshotItem, UserSettings } from '@/lib/db/schema'
import { BP, nonNegativeInt, safeNumber, scaled, sum, type Amounts } from './integer'

type EmergencySettings = Pick<UserSettings, 'monthlyExpenseFen' | 'emergencyTargetMonth'>

export function parseHundredths(input: string) {
  const match = /^(\d{1,14})(?:\.(\d{1,2}))?$/.exec(input.trim())
  if (!match) throw new Error('请填写非负数字，最多两位小数')
  return safeNumber(BigInt(match[1]! + (match[2] ?? '').padEnd(2, '0')))
}

export function toDecimal(value: number) {
  const digits = nonNegativeInt.parse(value).toString().padStart(3, '0')
  return digits.slice(0, -2) + '.' + digits.slice(-2)
}

export function emergencyCap(settings: EmergencySettings) {
  return safeNumber(BigInt(nonNegativeInt.parse(settings.monthlyExpenseFen))
    * BigInt(nonNegativeInt.parse(settings.emergencyTargetMonth)))
}

function reserveMonths(cashFen: number, expenseFen: number) {
  if (!expenseFen) return null
  // 月数乘十可能超出安全整数，直接用整数商和余数生成一位小数。
  const expense = BigInt(expenseFen)
  const tenths = (BigInt(cashFen) * 10n + expense / 2n) / expense
  return `${tenths / 10n}.${tenths % 10n}`
}

export function allocation(items: Pick<SnapshotItem, 'categoryKey' | 'amountCNYFen'>[]) {
  const amounts = { cash: 0, fixed_income: 0, global_equity: 0, gold: 0 }
  const actualBp = { ...amounts }
  for (const { categoryKey, amountCNYFen } of items) {
    amounts[categoryKey] = sum([amounts[categoryKey], nonNegativeInt.parse(amountCNYFen)])
  }
  const totalFen = sum(Object.values(amounts))
  if (totalFen > 0) {
    const keys = Object.keys(amounts) as CategoryKey[]
    let largest: CategoryKey = 'cash'
    for (const key of keys) {
      actualBp[key] = scaled(amounts[key], BP, totalFen)
      if (amounts[key] > amounts[largest]) largest = key
    }
    actualBp[largest] += BP - sum(Object.values(actualBp))
  }
  return {amounts, totalFen, actualBp}
}

export function overview(items: Pick<SnapshotItem, 'categoryKey' | 'amountCNYFen'>[],
  targets: Amounts, settings: EmergencySettings) {
  const {amounts, totalFen, actualBp} = allocation(items)
  const driftBp = { ...actualBp }
  if (totalFen > 0) {
    for (const key of Object.keys(actualBp) as CategoryKey[]) driftBp[key] -= targets[key]
  }
  const capFen = emergencyCap(settings)
  const fillBp = capFen ? scaled(Math.min(amounts.cash, capFen), BP, capFen) : 0
  const months = reserveMonths(amounts.cash, settings.monthlyExpenseFen)
  return { amounts, totalFen, actualBp, driftBp, capFen, fillBp, months }
}
