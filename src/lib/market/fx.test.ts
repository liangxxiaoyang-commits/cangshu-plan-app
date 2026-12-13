import 'fake-indexeddb/auto'
import { expect, it, vi, beforeEach, afterEach } from 'vitest'
import { HamsterPlanDB } from '../db/schema'
import { loadFx, manualFx, refreshFx } from './fx'
import { request } from '../net/http'
import { Capacitor, CapacitorHttp } from '@capacitor/core'

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false }, CapacitorHttp: { request: vi.fn() },
}))
let db: HamsterPlanDB
beforeEach(() => { db = new HamsterPlanDB(crypto.randomUUID()) })
const row = (name: string, price: string) =>
  '<tr>' + [name, 1, 2, 3, 4, price, '2026/12/13 10:30:00', '10:30:00'].map(v => '<td>' + v + '</td>').join('') + '</tr>'
const page = row('美元','725.01') + row('港币','93.1')
const now = Date.parse('2026-12-13T03:00:00Z')
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  await db.delete()
})

it('离线兜底不冒充实时价，手动覆盖可跨重启，坏数据不污染缓存', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(new Response('bad')))
  expect(await refreshFx(db)).toMatchObject({ source: 'DEFAULT', stale: true, rates: { USD: 72500, HKD: 9300 } })
  await manualFx(db, '7.1', '0.92')
  db.close()
  await db.open()
  expect(await refreshFx(db)).toMatchObject({ source: 'MANUAL', rates: { USD: 71000, HKD: 9200 }, stale: false })
  await expect(manualFx(db, '1', '0')).rejects.toThrow()
  expect((await loadFx(db)).rates.USD).toBe(71000)
})

it('按上海发布时间计算过期，过期和未来报价不能覆盖已保存的记录', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
  vi.stubGlobal('fetch', vi.fn(async () => new Response(page)))
  expect(await refreshFx(db)).toMatchObject({ source: 'AUTO', rates: { USD: 72501, HKD: 9310 }, stale: false })
  vi.setSystemTime(Date.parse('2026-12-15T02:30:00Z'))
  expect((await loadFx(db)).stale).toBe(false)
  vi.setSystemTime(Date.now() + 1)
  expect((await refreshFx(db)).stale).toBe(true)
  await manualFx(db, '7', '1')
  expect((await refreshFx(db)).source).toBe('MANUAL')
  vi.setSystemTime(now - 3600000)
  expect((await refreshFx(db)).source).toBe('MANUAL')
})

it('浏览器超时中止请求，拒绝异常状态码', async () => {
  vi.useFakeTimers()
  const send = vi.fn().mockResolvedValueOnce(new Response('', { status: 503 })).mockReturnValueOnce(new Promise(() => {}))
  vi.stubGlobal('fetch', send)
  await expect(request({url:'https://example.org'})).rejects.toThrow('503')
  const done = expect(request({url:'https://example.org'})).rejects.toThrow('超时')
  await vi.advanceTimersByTimeAsync(5000)
  await done
  expect(send.mock.calls[1]![1].signal.aborted).toBe(true)
})

it('安卓通过原生 HTTP 请求，连接与读取都有超时', async () => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true)
  const native = vi.spyOn(CapacitorHttp, 'request').mockResolvedValue({status:200,data:page,headers:{},url:''})
  expect((await request({url:'https://example.org'})).data).toBe(page)
  expect(native).toHaveBeenCalledWith(expect.objectContaining({connectTimeout:5000, readTimeout:5000}))
})
