import 'fake-indexeddb/auto'
import { it,expect } from 'vitest'
import { HamsterPlanDB } from '../db/schema'
import { exportBackup, previewBackup, restoreBackup } from './local'

it('预览只读，支持 BOM，拒绝不存在的建议、重复月份、负计划投入和错误汇率折算',async()=>{
  const db = new HamsterPlanDB(crypto.randomUUID())
  try {
    await db.monthlySnapshots.add({id:'a',monthKey:'2026-01',recordedAt:'2026-01-01T00:00:00Z',
      newContributionFen:0, totalValueFen:725, fxRates:{CNY:10000,USD:72500,HKD:9300}, fxAsof:'2026-01-01',
      items:[{id:'q',name:'美元',currency:'USD',categoryKey:'cash',originalAmountFen:100,amountCNYFen:725}]})
    await db.userSettings.update('default',{notificationsEnabled:true})
    const json = await exportBackup(db)
    expect(json).not.toContain('notificationsEnabled')
    expect(previewBackup('\uFEFF'+json)).toMatchObject({months:1,latest:'2026-01',policies:1})
    const data = JSON.parse(json)
    const first = data.monthlySnapshots[0]
    for(const rows of [[{...first,recommendationId:'unknown'}],[first,{...first,id:'b'}],
      [{...first,newContributionFen:-1}],
      [{...first,fxRates:{...first.fxRates,USD:30000}}]]){
      const bad=JSON.stringify({...data,monthlySnapshots:rows})
      expect(()=>previewBackup(bad)).toThrow()
      await expect(restoreBackup(db,bad)).rejects.toThrow()
      expect(await exportBackup(db)).toBe(json)
    }
    await db.monthlySnapshots.clear()
    await restoreBackup(db,'\uFEFF'+json)
    expect((await db.userSettings.get('default'))?.notificationsEnabled).toBe(true)
    expect(await db.monthlySnapshots.count()).toBe(1)
  } finally { await db.delete() }
})

it('实际写入发生异常时整体回滚',async()=>{
  const db = new HamsterPlanDB(crypto.randomUUID())
  try {
    const json = await exportBackup(db)
    await db.userSettings.update('default',{monthlyBudgetFen:555})
    const before = await exportBackup(db)
    db.qdiiWatchItems.hook('creating',()=>{throw new Error('模拟写入失败')})
    await expect(restoreBackup(db,json)).rejects.toThrow()
    expect(await exportBackup(db)).toBe(before)
  } finally { await db.delete() }
})
