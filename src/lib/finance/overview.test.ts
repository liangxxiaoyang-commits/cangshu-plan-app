import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { HamsterPlanDB } from '@/lib/db/schema'
import { getOrCreateRecommendation, recordExecution } from '@/lib/db/recommendations'
import { overview, parseHundredths, toDecimal, emergencyCap } from './overview'

const settings = { monthlyExpenseFen: 500_000, emergencyTargetMonth: 6 }
const targets = { cash: 1500, fixed_income: 3500, global_equity: 3500, gold: 1500 }

it('相同大类合并，按总市值计算实际、目标差异和应急金月数', () => {
  const result = overview([
    { categoryKey: 'cash', amountCNYFen: 1_000_000 },
    { categoryKey: 'cash', amountCNYFen: 500_000 },
    { categoryKey: 'fixed_income', amountCNYFen: 2_500_000 },
    { categoryKey: 'global_equity', amountCNYFen: 6_000_000 },
  ], targets, settings)
  expect(result.totalFen).toBe(10_000_000)
  expect(result.months).toBe('3.0')
  expect(result.fillBp).toBe(5000)
  expect(result.actualBp).toEqual({ cash: 1500, fixed_income: 2500, global_equity: 6000, gold: 0 })
  expect(result.driftBp.gold).toBe(-1500)
})

it('空仓和零开支不除零，超额时保留实际月数，水位封顶，持仓比例尾差归入最大项', () => {
  const empty = overview([], targets, { ...settings, monthlyExpenseFen: 0 })
  expect(empty.months).toBeNull()
  expect(empty.fillBp).toBe(0)
  expect(empty.driftBp.cash).toBe(0)
  const data = overview([
    { categoryKey: 'cash', amountCNYFen: 4_000_000 },
    { categoryKey: 'gold', amountCNYFen: 4_000_000 },
    { categoryKey: 'global_equity', amountCNYFen: 4_000_000 },
  ], targets, settings)
  expect(data.months).toBe('8.0')
  expect(data.fillBp).toBe(10000)
  expect(Object.values(data.actualBp).reduce((a,b) => a+b, 0)).toBe(10000)
  expect(() => emergencyCap({ ...settings, monthlyExpenseFen: Number.MAX_SAFE_INTEGER })).toThrow()
})

it('月开支极小时月数仍可精确显示，半个十分位向上舍入', () => {
  const months = (cash: number, expense: number) => overview(
    [{ categoryKey: 'cash', amountCNYFen: cash }], targets, { ...settings, monthlyExpenseFen: expense },
  ).months
  expect(months(Number.MAX_SAFE_INTEGER, 1)).toBe('9007199254740991.0')
  expect(months(19, 20)).toBe('1.0')
  expect(months(1, 20)).toBe('0.1')
  expect(months(1, 21)).toBe('0.0')
})

it('输入金额与百分比通过十进制字符串精确换算，拒绝超限或超过两位小数', () => {
  for (const v of [0, 1, 10, 100, 12345, Number.MAX_SAFE_INTEGER]) {
    expect(parseHundredths(toDecimal(v))).toBe(v)
  }
  expect(parseHundredths(' 1.2 ')).toBe(120)
  expect(parseHundredths('12')).toBe(1200)
  for (const invalid of ['', '1.111', '-1', '0x11', '2e3', '90071992547409.92']) {
    expect(() => parseHundredths(invalid)).toThrow()
  }
})

it('并发打卡不覆盖，全部跳过、部分执行与撤销同步主状态，保留建议金额', async () => {
  const db = new HamsterPlanDB(crypto.randomUUID())
  try {
    const policy = (await db.policyVersions.toArray())[0]!
    const rec = await getOrCreateRecommendation(db, {
      policyVersionId: policy.id, monthKey: '2026-12', dataAsof: '2026-12-12', fxAsof: '2026-12-12',
      fxRates: { CNY: 10000, USD: 72500, HKD: 9300 }, cashCapFen: 3_000_000, targetsBp: targets,
      currentFen: { cash: 0, fixed_income: 0, global_equity: 0, gold: 0 },
      emergencyMode: 'PROPORTIONAL', cashOverflowStrategy: 'PROPORTIONAL', newContributionFen: 500_000,
    })
    const read = () => db.recommendations.get(rec.id)
    await Promise.all(rec.items.map(item => recordExecution(db, rec.id, item.id, 'SKIPPED')))
    expect((await read())?.status).toBe('SKIPPED')
    await recordExecution(db, rec.id, 'gold', 'CONFIRMED', 12_345)
    expect(await read()).toMatchObject({ status: 'COMPLETED' })
    expect((await read())?.items.find(i => i.id === 'gold')).toMatchObject({ actualFen: 12345, suggestedFen: 75000 })
    await recordExecution(db, rec.id, 'gold', 'PENDING')
    expect((await read())?.status).toBe('PROPOSED')
    expect((await read())?.items.find(i => i.id === 'gold')?.actualFen).toBeUndefined()
    await expect(recordExecution(db, rec.id, 'gold', 'CONFIRMED', 0)).rejects.toThrow()
    await expect(recordExecution(db, rec.id, 'bad', 'PENDING')).rejects.toThrow()
    await expect(recordExecution(db, 'bad', 'cash', 'PENDING')).rejects.toThrow()
    await db.recommendations.update(rec.id, { items: [{ ...rec.items[0]!, action: 'HOLD' }] })
    await expect(recordExecution(db, rec.id, rec.items[0]!.id, 'CONFIRMED', 100)).rejects.toThrow()
  } finally { await db.delete() }
})
