import type { MonthlySnapshot, SnapshotItem } from '../db/schema'
import { parseHundredths } from './overview'
import { convertToCnyFen } from './returns'

export type Entry = Omit<SnapshotItem, 'originalAmountFen' | 'amountCNYFen'> & { amount: string }

export function valueEntry(entry: Entry, rates: MonthlySnapshot['fxRates']): SnapshotItem {
  const { amount, ...fields } = entry
  const name = fields.name.trim()
  if (!name) throw new Error('请填写资产名称')
  const originalAmountFen = parseHundredths(amount)
  return { ...fields, name, originalAmountFen, amountCNYFen: convertToCnyFen(originalAmountFen, fields.currency, rates) }
}

export function parseFlow(input: string) {
  const value = input.trim()
  if (!value) return undefined
  return value.startsWith('-') ? -parseHundredths(value.slice(1)) : parseHundredths(value)
}
