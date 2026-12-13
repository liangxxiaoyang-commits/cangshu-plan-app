import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { HamsterPlanDB } from '@/lib/db/schema'
import { getOrCreateRecommendation } from '@/lib/db/recommendations'
import { exportBackup, restoreBackup } from '@/lib/backup/local'
import { marketFreshness } from './freshness'

const now = Date.parse('2026-12-13T02:00:00Z')
const stamp = new Date(now).toISOString()
const ago = (hours: number, extra = 0) => new Date(now - hours * 3600000 - extra).toISOString()

it('用例 7：恰好 48 / 72 小时仍有效，多一毫秒分别过期并给出提示', () => {
  expect(marketFreshness(now, ago(48), ago(72))).toEqual({ fxStale: false, qdiiStale: false, warnings: [] })
  expect(marketFreshness(now, ago(48, 1), stamp)).toMatchObject({
    fxStale: true, qdiiStale: false, warnings: [expect.stringContaining('汇率')],
  })
  expect(marketFreshness(now, stamp, ago(72, 1))).toMatchObject({
    fxStale: false, qdiiStale: true, warnings: [expect.stringContaining('QDII')],
  })
})

it('用例 7：离线无缓存、错误时间和未来时间均保守降级', () => {
  for (const value of [undefined, '无效', ago(-1), '2026-02-30T00:00:00Z']) {
    expect(marketFreshness(now, value, value).warnings).toHaveLength(2)
  }
  expect(marketFreshness(NaN, stamp, stamp).warnings).toHaveLength(2)
  expect(marketFreshness(now, [], []).warnings).toEqual([])
  expect(marketFreshness(now, [stamp, ago(49)], [undefined, stamp]).warnings).toHaveLength(2)
})

let db: HamsterPlanDB
beforeEach(() => { db = new HamsterPlanDB(crypto.randomUUID()) })
afterEach(async () => { await db.delete() })

it('用例 9：真实 Dexie 八表导出、清空、恢复，分与基点无损，重复生成命中原记录', async () => {
  const policy = (await db.policyVersions.toArray())[0]!
  const fxRates = { CNY: 10000, HKD: 9300, USD: 72500 } as const
  const monthKey = '2026-12'
  const amount = Number.MAX_SAFE_INTEGER - 500_003
  await db.monthlySnapshots.add({
    id: 'snapshot', monthKey, recordedAt: stamp, newContributionFen: 500_003, totalValueFen: amount,
    fxRates, fxAsof: stamp, items: [{ id: 'a', currency: 'CNY', name: '持仓', categoryKey: 'gold',
      originalAmountFen: amount, amountCNYFen: amount }],
  })
  const input = {
    monthKey, policyVersionId: policy.id, dataAsof: stamp, fxAsof: stamp, fxRates,
    targetsBp: policy.targetsBp, currentFen: { cash: 0, fixed_income: 0, global_equity: 0, gold: amount },
    newContributionFen: 500_003, emergencyMode: 'PROPORTIONAL', cashCapFen: 3_000_000,
    cashOverflowStrategy: 'PROPORTIONAL',
  } as const
  const record = await getOrCreateRecommendation(db, input)
  await db.qdiiWatchItems.update('513100', { premiumBp: -137, dataAsof: stamp })
  await db.exchangeRateCache.add({ currency: 'USD', rateScaled: 72500, dataAsof: stamp, updatedAt: stamp })
  await db.insuranceReminders.add({ id: 'ins', name: '续保', annualPremiumFen: 110_023, renewalMonthDay: '02-29' })
  await db.aiAdviceLogs.add({ id: 'report', monthKey, model: 'model', baseUrl: 'https://example.org',
    dataAsof: stamp, createdAt: stamp, headline: '复盘', payloadJson: '{}' })
  const contents = () => Promise.all(db.tables.map(table => table.toArray()))
  const before = await contents()
  const json = await exportBackup(db)
  expect(JSON.parse(json).schemaVersion).toBe(1)
  for (const table of db.tables) await table.clear()
  await restoreBackup(db, json)
  expect(await contents()).toEqual(before)
  expect(await getOrCreateRecommendation(db, input)).toEqual(record)
})

it('用例 1、9：无效政策、缺表、不安全金额与未知版本不得覆盖现有数据', async () => {
  const original = await exportBackup(db)
  const data = JSON.parse(original)
  for (const bad of [
    '{', JSON.stringify({ ...data, schemaVersion: 2 }), JSON.stringify({ ...data, aiAdviceLogs: undefined }),
    original.replace('"cash":1500', '"cash":1400'),
    original.replace('"monthlyBudgetFen":500000', '"monthlyBudgetFen":1.01'),
    original.replace('"monthlyBudgetFen":500000', '"monthlyBudgetFen":9007199254740992'),
  ]) {
    await expect(restoreBackup(db, bad)).rejects.toThrow()
    expect(await exportBackup(db)).toEqual(original)
  }
  expect(await db.policyVersions.count()).toBe(1)
})

it('恢复过程中出现唯一索引冲突，之前清空和写入的各表一起回滚', async () => {
  const data = JSON.parse(await exportBackup(db))
  data.qdiiWatchItems.push(data.qdiiWatchItems[0])
  await db.userSettings.update('default', { monthlyBudgetFen: 98765 })
  const before = await exportBackup(db)
  await expect(restoreBackup(db, JSON.stringify(data))).rejects.toThrow()
  expect(await exportBackup(db)).toEqual(before)
})

it('备份不携带凭据，恢复不会重置本机 PIN，切换接口时不复用密钥', async () => {
  await db.userSettings.update('default', { aiApiKey: 'local-key', pinHash: 'local-pin', webdavPassword: 'local-pass' })
  const json = await exportBackup(db)
  expect(json).not.toMatch(/local-key|local-pin|local-pass/)
  await restoreBackup(db, json)
  expect(await db.userSettings.get('default')).toMatchObject({
    aiApiKey: 'local-key', pinHash: 'local-pin', webdavPassword: 'local-pass',
  })
  const data = JSON.parse(json)
  data.userSettings[0].aiBaseUrl = 'https://example.org'
  await restoreBackup(db, JSON.stringify(data))
  expect((await db.userSettings.get('default'))?.aiApiKey).toBe('')
})
