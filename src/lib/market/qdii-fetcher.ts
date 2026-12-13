import { z } from 'zod'
import type { HamsterPlanDB } from '../db/schema'
import { request } from '../net/http'
import { quoteValues } from '../finance/premium'
import { parseHundredths } from '../finance/overview'
import { marketFreshness } from '../finance/freshness'

const response = z.object({ rc:z.literal(0), data:z.object({diff:z.array(z.unknown())}) })
const quote = z.object({
  f12:z.string().regex(/^\d{6}$/), f2:z.number().positive(), f441:z.number().positive(), f124:z.int().positive(),
})

export async function refreshQuotes(db: HamsterPlanDB) {
  const codes = await db.qdiiWatchItems.toCollection().primaryKeys()
  const total = codes.length
  const secids = codes.filter(code=>/^5\d{5}$/.test(code)).map(code=>'1.'+code).join(',')
  if (!secids) return {updated:0,total}
  const url = 'https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids='+secids+'&fields=f12,f14,f2,f124,f402,f441'
  try {
    const {data,dataAsof:updatedAt} = await request({url,timeoutMs:5000})
    const {diff} = response.parse(typeof data === 'string' ? JSON.parse(data) : data).data
    const rows = diff.flatMap(raw=>{
      const parsed = quote.safeParse(raw)
      if (!parsed.success) return []
      const {f12:code,f2,f441,f124} = parsed.data
      if (!codes.includes(code)) return []
      try {
        const dataAsof = new Date(f124*1000).toISOString()
        if (marketFreshness(Date.now(),[],dataAsof).qdiiStale) return []
        return [{code,dataAsof,...quoteValues(f2,f441)}]
      } catch { return [] }
    })
    return await db.transaction('rw',db.qdiiWatchItems,async()=>{
      const saved = new Set<string>()
      for (const {code,...values} of rows) {
        const current = await db.qdiiWatchItems.get(code)
        if (!current || saved.has(code)) continue
        const old = Date.parse(current.dataAsof ?? '')
        if (old <= Date.now() && old > Date.parse(values.dataAsof)) continue
        await db.qdiiWatchItems.update(code,{...values,sourceType:'AUTO',updatedAt})
        saved.add(code)
      }
      return {updated:saved.size,total}
    })
  } catch { return {updated:0,total} }
}

export async function updateLimit(db: HamsterPlanDB, code: string, text: string) {
  const purchaseLimitFen = text.trim() ? parseHundredths(text) : undefined
  const updatedAt = new Date().toISOString()
  const count = await db.qdiiWatchItems.update(code, {
    purchaseLimitFen, purchaseLimit:undefined, limitUpdatedAt:purchaseLimitFen == null ? undefined : updatedAt, updatedAt,
  })
  if (!count) throw new Error('未找到该基金')
}
