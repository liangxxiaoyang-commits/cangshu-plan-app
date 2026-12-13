import 'fake-indexeddb/auto'
import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { HamsterPlanDB } from '@/lib/db/schema'
import { getOrCreateRecommendation } from '@/lib/db/recommendations'
import { generateRecommendation, type RecommendationInput } from './recommendation'

const input: RecommendationInput = {
  monthKey: '2026-12', policyVersionId: 'policy-1',
  dataAsof: '2026-12-10T00:00:00Z', fxAsof: '2026-12-09T00:00:00Z',
  fxRates: { CNY: 10000, USD: 72500, HKD: 9300 },
  currentFen: { cash: 0, fixed_income: 0, global_equity: 0, gold: 0 },
  targetsBp: { cash: 1500, fixed_income: 3500, global_equity: 3500, gold: 1500 },
  newContributionFen: 500_000, cashCapFen: 3_000_000,
  emergencyMode: 'PROPORTIONAL', cashOverflowStrategy: 'PROPORTIONAL',
}

it('规范化键顺序及默认值，指纹为可复算的 SHA-256，不包含无关设置', async () => {
  const first = await generateRecommendation({ ...input, ...{ aiApiKey: 'secret' } })
  const next = await generateRecommendation({
    ...input, minTradeFen: 10_000, warnBandBp: 500,
    currentFen: { gold: 0, global_equity: 0, fixed_income: 0, cash: 0 },
    fxRates: { HKD: 9300, USD: 72500, CNY: 10000 },
  })
  expect(first).toEqual(next)
  expect(first.inputsJson).not.toContain('secret')
  expect(first.digest).toBe(createHash('sha256').update(first.inputsJson).digest('hex'))
  expect(await generateRecommendation(JSON.parse(first.inputsJson))).toEqual(first)
})

it('截止日、实际汇率、资产、策略、投入和交易规则变化时不复用旧建议', async () => {
  const changes: Partial<RecommendationInput>[] = [
    { monthKey: '2027-01' }, { policyVersionId: 'policy-2' }, { newContributionFen: 500_001 },
    { dataAsof: input.fxAsof }, { fxAsof: input.dataAsof },
    { fxRates: { ...input.fxRates, USD: 72501 } }, { currentFen: { ...input.currentFen, cash: 1 } },
    { cashCapFen: 1 }, { emergencyMode: 'STRICT' }, { cashOverflowStrategy: 'FIXED_INCOME' },
    { minTradeFen: 1 }, { warnBandBp: 501 }, { rebalanceBandBp: 1001 },
  ]
  const results = await Promise.all([{}, ...changes].map(change => generateRecommendation({ ...input, ...change })))
  expect(new Set(results.map(result => result.digest)).size).toBe(results.length)
})

it('无新增投入和不足最低交易额的摘要不提示买入', async () => {
  expect((await generateRecommendation({ ...input, newContributionFen: 0 })).summary).toContain('没有新增投入')
  expect((await generateRecommendation({ ...input, newContributionFen: 500 })).summary).toContain('暂缓买入')
})

it('并发生成同一建议仅写入一次，重复请求保留打卡记录', async () => {
  const db = new HamsterPlanDB(crypto.randomUUID())
  try {
    const run = () => getOrCreateRecommendation(db, input)
    const [a, b] = await Promise.all([run(), run()] as const)
    expect(a).toEqual(b)
    expect(await run()).toEqual(a)
    await db.recommendations.update(a.id, { status: 'COMPLETED' })
    expect((await run()).status).toBe('COMPLETED')
    expect(await db.recommendations.count()).toBe(1)
  } finally {
    await db.delete()
  }
})
