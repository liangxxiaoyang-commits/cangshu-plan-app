import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HamsterPlanDB } from '../db/schema'
import { refreshQuotes, updateLimit } from './qdii-fetcher'

let db: HamsterPlanDB
const now = Date.parse('2026-12-13T07:10:00Z')
const row = { f12:'513100', f2:1.03, f441:1, f124:now/1000-120 }
const send = vi.fn()
const feed = (...diff:unknown[]) => new Response(JSON.stringify({rc:0,data:{diff}}))

beforeEach(async()=>{
  vi.useFakeTimers({toFake:['Date']})
  vi.setSystemTime(now)
  vi.stubGlobal('fetch',send.mockReset())
  db = new HamsterPlanDB(crypto.randomUUID())
  await db.open()
})
afterEach(async()=>{vi.useRealTimers();vi.unstubAllGlobals();await db.delete()})

it('一次批量查询公开代码，写入源时间，不用本机请求时间代替，缺行不污染其他缓存',async()=>{
  send.mockResolvedValueOnce(feed(row,{...row,f12:'513500',f441:'-'},{...row,f12:'518880',f2:0.992}))
  expect(await refreshQuotes(db)).toMatchObject({updated:2,total:3})
  expect(send).toHaveBeenCalledTimes(1)
  expect(send.mock.calls[0]![0]).toContain('1.513100,1.513500,1.518880')
  expect(send.mock.calls[0]![1].body).toBeUndefined()
  expect(await db.qdiiWatchItems.get('513100')).toMatchObject({premiumBp:300,dataAsof:'2026-12-13T07:08:00.000Z'})
  expect((await db.qdiiWatchItems.get('513500'))?.premiumBp).toBeUndefined()
  expect((await db.qdiiWatchItems.get('518880'))?.premiumBp).toBe(-80)
})

it('过期、时间倒退、未来、缺净值、网络失败都保留原值，限购更新不刷新行情时间',async()=>{
  send.mockResolvedValueOnce(feed(row))
  await refreshQuotes(db)
  await updateLimit(db,'513100','120.05')
  for (const patch of [{f124:row.f124-1},{f124:row.f124+200},{f124:row.f124-72*3600},{f441:0},{f124:null}]) {
    send.mockResolvedValueOnce(feed({...row,f2:3,...patch}))
    expect((await refreshQuotes(db)).updated).toBe(0)
  }
  send.mockRejectedValueOnce(new Error('offline'))
  expect((await refreshQuotes(db)).updated).toBe(0)
  expect(await db.qdiiWatchItems.get('513100')).toMatchObject({purchaseLimitFen:12005,premiumBp:300,dataAsof:'2026-12-13T07:08:00.000Z'})
  await expect(updateLimit(db,'513100','-1')).rejects.toThrow()
  await updateLimit(db,'513100','0')
  send.mockResolvedValueOnce(feed({...row,f2:1.04,f124:row.f124+5}))
  await refreshQuotes(db)
  expect(await db.qdiiWatchItems.get('513100')).toMatchObject({purchaseLimitFen:0,premiumBp:400})
  await updateLimit(db,'513100','')
  expect((await db.qdiiWatchItems.get('513100'))?.purchaseLimitFen).toBeUndefined()
  await expect(updateLimit(db,'123456','100')).rejects.toThrow()
})

it('异常响应不会引发自动重试，空清单不发请求',async()=>{
  send.mockResolvedValueOnce(new Response('bad'))
  expect((await refreshQuotes(db)).updated).toBe(0)
  await db.qdiiWatchItems.clear()
  expect((await refreshQuotes(db)).total).toBe(0)
  expect(send).toHaveBeenCalledTimes(1)
})
