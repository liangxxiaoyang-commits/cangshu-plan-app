import type { ExchangeRateCache, HamsterPlanDB, MonthlySnapshot } from '../db/schema'
import { marketFreshness } from '../finance/freshness'
import { parseRate } from '../finance/rates'
import { request } from '../net/http'

export type Fx = {
  rates: MonthlySnapshot['fxRates']
  dataAsof: string
  source: 'AUTO' | 'MANUAL' | 'DEFAULT'
  stale: boolean
  warning?: string
}
export const unknownDate = '1970-01-01T00:00:00.000Z'

export async function loadFx(db: HamsterPlanDB): Promise<Fx> {
  const [usd, hkd] = await db.exchangeRateCache.bulkGet(['USD', 'HKD'])
  if (!usd || !hkd) return {
    rates: { CNY: 10000, USD: 72500, HKD: 9300 }, dataAsof: unknownDate, source: 'DEFAULT', stale: true,
  }
  const dates = [usd.dataAsof, hkd.dataAsof]
  return {
    rates: { CNY: 10000, USD: usd.rateScaled, HKD: hkd.rateScaled },
    source: usd.source === 'MANUAL' || hkd.source === 'MANUAL' ? 'MANUAL' : 'AUTO',
    dataAsof: Date.parse(dates[0]!) <= Date.parse(dates[1]!) ? usd.dataAsof : hkd.dataAsof,
    stale: marketFreshness(Date.now(), dates, []).fxStale,
  }
}

function quote(html: string, name: string) {
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = Array.from(row[1]!.matchAll(/<td\b[^>]*>([^<]*)<\/td>/gi), cell => cell[1]!.trim())
    if (cells[0] !== name || cells.length !== 8) continue
    const date = cells[6]!.split(' ')[0]!.replaceAll('/', '-')
    const dataAsof = date + 'T' + cells[7] + '+08:00'
    if (marketFreshness(Date.now(), dataAsof, []).fxStale) break
    return { rateScaled: parseRate(cells[5]!, true), dataAsof }
  }
  throw new Error('牌价缺失或已过期')
}

async function save(db: HamsterPlanDB, rows: ExchangeRateCache[]) {
  await db.exchangeRateCache.bulkPut(rows)
  return loadFx(db)
}

export async function manualFx(db: HamsterPlanDB, USD: string, HKD: string) {
  const now = new Date().toISOString()
  const rates = { USD, HKD }
  return save(db, (['USD','HKD'] as const).map(currency => ({
    currency, source: 'MANUAL', rateScaled: parseRate(rates[currency]), dataAsof: now, updatedAt: now,
  })))
}

export async function refreshFx(db: HamsterPlanDB): Promise<Fx> {
  const before = await db.exchangeRateCache.bulkGet(['USD', 'HKD'])
  try {
    const { data, dataAsof: updatedAt } = await request({ url: 'https://www.boc.cn/sourcedb/whpj/' })
    if (typeof data !== 'string') throw new Error('牌价格式有误')
    const rows: ExchangeRateCache[] = [
      { currency: 'USD', ...quote(data, '美元'), source: 'AUTO', updatedAt },
      { currency: 'HKD', ...quote(data, '港币'), source: 'AUTO', updatedAt },
    ]
    return await db.transaction('rw', db.exchangeRateCache, async () => {
      const current = await db.exchangeRateCache.bulkGet(['USD', 'HKD'])
      if (current.some((r, i) => r?.updatedAt !== before[i]?.updatedAt)) return loadFx(db)
      return save(db, rows)
    })
  } catch {
    return { ...await loadFx(db), warning: '未取得有效牌价，请核对汇率或手动填写。' }
  }
}
