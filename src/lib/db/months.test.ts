import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { HamsterPlanDB } from './schema'
import { recordExecution } from './recommendations'
import { saveMonth, readMonth } from './months'
import { loadFx } from '../market/fx'

it('跨年只复制上月，汇率快照固定，重复保存、切回旧建议及打卡保护', async () => {
  const db = new HamsterPlanDB(crypto.randomUUID())
  try {
    const fx = await loadFx(db)
    const settings = (await db.userSettings.get('default'))!
    const first = { monthKey:'2026-12', entries:[{id:'1',categoryKey:'cash' as const, name:'备用金',currency:'USD' as const, amount:'100.01'}],
      contribution:'1000', flow:'-12.34', fx, settings }
    const last = await saveMonth(db, first)
    expect(last.totalValueFen).toBe(72507)
    expect(last.netFlowFen).toBe(-1234)
    expect((await readMonth(db, '2027-01')).previous).toEqual(last)
    expect((await readMonth(db, '2027-02')).previous).toBeUndefined()
    const second = await saveMonth(db, { ...first, existing:last, contribution:'2000' })
    const back = await saveMonth(db, { ...first, existing:second })
    expect(back.recommendationId).toBe(last.recommendationId)
    expect(await db.recommendations.count()).toBe(2)
    expect(await db.monthlySnapshots.count()).toBe(1)
    await recordExecution(db, back.recommendationId!, 'cash','CONFIRMED',1000)
    await saveMonth(db, { ...first, existing:back })
    expect((await db.recommendations.get(back.recommendationId!))?.items.find(i=>i.id==='cash')?.actualFen).toBe(1000)
    await expect(saveMonth(db,{...first,existing:back,contribution:'1500'})).rejects.toThrow('打卡')
    await expect(saveMonth(db,first)).rejects.toThrow('变更')
    expect(await db.recommendations.count()).toBe(2)
    expect((await db.monthlySnapshots.get(last.id))?.fxRates.USD).toBe(72500)
  } finally { await db.delete() }
})
