import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { HamsterPlanDB, type MonthlySnapshot, type Recommendation } from './schema'

let db: HamsterPlanDB

beforeEach(() => {
  db = new HamsterPlanDB(crypto.randomUUID())
})

afterEach(async () => {
  await db.delete()
})

it('首次打开仅写入默认设置、初始政策和三条无行情的监控项', async () => {
  await db.open()
  expect(db.tables).toHaveLength(8)
  expect(await db.userSettings.toArray()).toEqual([{
    id: 'default',
    monthlyBudgetFen: 500_000,
    monthlyExpenseFen: 500_000,
    emergencyTargetMonth: 6,
    emergencyMode: 'PROPORTIONAL',
    cashOverflowStrategy: 'PROPORTIONAL',
    minTradeFen: 10_000,
    paydayOfMonth: 10,
    riskMaxDrawdownBp: 1500,
    upcomingExpensesNote: '',
    aiBaseUrl: 'https://api.siliconflow.cn/v1',
    aiApiKey: '',
    aiVisionModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
    aiAdvisorModel: 'deepseek-ai/DeepSeek-V3',
    updatedAt: expect.any(String),
  }])
  const policies = await db.policyVersions.toArray()
  expect(policies).toHaveLength(1)
  const policy = policies[0]!
  expect(policy).toMatchObject({
    versionNumber: 1, isActive: true, warnBandBp: 500, rebalanceBandBp: 1000,
    targetsBp: { cash: 1500, fixed_income: 3500, global_equity: 3500, gold: 1500 },
  })
  expect(Object.values(policy.targetsBp).reduce((a, b) => a + b, 0)).toBe(10_000)
  expect(policy.reason.trim()).not.toBe('')
  const items = await db.qdiiWatchItems.toArray()
  expect(items.map(item => item.code)).toEqual(['513100', '513500', '518880'])
  for (const item of items) {
    expect(item.dataAsof).toBeUndefined()
    expect(item.premiumBp).toBeUndefined()
    expect(item.updatedAt).toBe(policy.createdAt)
  }
  for (const table of [db.monthlySnapshots, db.recommendations, db.exchangeRateCache,
    db.insuranceReminders, db.aiAdviceLogs]) {
    expect(await table.count()).toBe(0)
  }
})

it('并发打开只建库一次，重启保留用户修改和空监控列表', async () => {
  const second = new HamsterPlanDB(db.name)
  try {
    await Promise.all([db.open(), second.open()])
    expect(await second.policyVersions.count()).toBe(1)
    const initial = await second.policyVersions.get({ versionNumber: 1 })
    await second.userSettings.update('default', { monthlyBudgetFen: 123_456 })
    await second.qdiiWatchItems.clear()
    second.close()
    db.close()
    await db.open()
    expect((await db.userSettings.get('default'))?.monthlyBudgetFen).toBe(123_456)
    expect(await db.policyVersions.toArray()).toEqual([initial])
    expect(await db.qdiiWatchItems.count()).toBe(0)
  } finally {
    second.close()
  }
})

it('建库最后一步失败会整体回滚，下一次可正常初始化', async () => {
  db.qdiiWatchItems.hook('creating', () => { throw new Error('模拟存储失败') })
  await expect(db.open().then(() => true)).rejects.toThrow()
  db.close()
  db = new HamsterPlanDB(db.name)
  await db.open()
  expect(await db.userSettings.count()).toBe(1)
  expect(await db.policyVersions.count()).toBe(1)
  expect(await db.qdiiWatchItems.count()).toBe(3)
})

it('不同主键也不能重复写入同一政策版本、月份快照或建议指纹', async () => {
  const policy = (await db.policyVersions.toArray())[0]!
  await expect(db.policyVersions.add({ ...policy, id: 'other' }))
    .rejects.toMatchObject({ name: 'ConstraintError' })

  const snapshot: MonthlySnapshot = {
    id: 'a', monthKey: '2026-12', recordedAt: policy.createdAt,
    newContributionFen: 0, totalValueFen: 0, items: [],
    fxRates: { CNY: 10000, USD: 72500, HKD: 9300 }, fxAsof: policy.createdAt,
  }
  await db.monthlySnapshots.add(snapshot)
  await expect(db.monthlySnapshots.add({ ...snapshot, id: 'b' }))
    .rejects.toMatchObject({ name: 'ConstraintError' })

  const recommendation: Recommendation = {
    id: 'a', monthKey: snapshot.monthKey, policyVersionId: policy.id,
    dataAsof: snapshot.fxAsof, digest: 'digest-a', inputsJson: '{}',
    summary: '', status: 'PROPOSED', items: [], createdAt: policy.createdAt,
  }
  await db.recommendations.add(recommendation)
  await expect(db.recommendations.add({ ...recommendation, id: 'b' }))
    .rejects.toMatchObject({ name: 'ConstraintError' })
  await db.recommendations.add({ ...recommendation, id: 'b', digest: 'digest-b' })
  expect(await db.recommendations.where('monthKey').equals(snapshot.monthKey).count()).toBe(2)
})
