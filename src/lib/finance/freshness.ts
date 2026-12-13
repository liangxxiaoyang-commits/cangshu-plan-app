import { z } from 'zod'

const timestamp = z.iso.datetime({ offset: true })

function stale(now: number, asof: string | undefined, hours: number) {
  const parsed = timestamp.safeParse(asof)
  if (!parsed.success || !Number.isSafeInteger(now)) return true
  const age = now - Date.parse(parsed.data)
  return !(age >= 0 && age <= hours * 3_600_000)
}

type Dates = string | (string | undefined)[]

// 空数组表示尚无监控数据，缺失时间戳的已有记录按过期处理。
export function marketFreshness(now: number, fxAsof?: Dates, qdiiAsof?: Dates) {
  const rates = Array.isArray(fxAsof) ? fxAsof : [fxAsof]
  const quotes = Array.isArray(qdiiAsof) ? qdiiAsof : [qdiiAsof]
  const fxStale = rates.some(asof => stale(now, asof, 48))
  const qdiiStale = quotes.some(asof => stale(now, asof, 72))
  const warnings: string[] = []
  if (fxStale) warnings.push('汇率已过期或不可用，请核对折算金额。')
  if (qdiiStale) warnings.push('QDII 行情已过期或不可用，已暂停溢价预警。')
  return { fxStale, qdiiStale, warnings }
}
