import { expect, it } from 'vitest'
import { stressTest } from './stress-test'

const portfolio = { cash: 1_500_000, fixed_income: 3_500_000, global_equity: 3_500_000, gold: 1_500_000 }
const zero = { cash: 0, fixed_income: 0, global_equity: 0, gold: 0 }

it('10 万元组合，35% 的权益下跌 30%，损失 10500 元、回撤 1050 bp', () => {
  expect(stressTest(portfolio, { global_equity: -3000 })).toEqual({
    impactFen: { ...zero, global_equity: -1_050_000 },
    totalImpactFen: -1_050_000, totalDrawdownBp: -1050,
  })
})

it('多类冲击分别按分取整，负半分向正无穷舍入，空仓不产生回撤', () => {
  expect(stressTest({ ...zero, gold: 3, fixed_income: 1, global_equity: 1 },
    { gold: -5000, fixed_income: 5000, global_equity: -5000 }))
    .toEqual({ impactFen: { ...zero, gold: -1, fixed_income: 1 }, totalImpactFen: 0, totalDrawdownBp: 0 })
  expect(stressTest(zero, { cash: -10000 }).totalDrawdownBp).toBe(0)
  expect(stressTest(portfolio, { global_equity: -3000, fixed_income: -300, gold: -1500 }).totalImpactFen)
    .toBe(-1_380_000)
})

it('拒绝跌幅超过 100%、非整数基点、非整数市值和总额溢出', () => {
  for (const gold of [-10001, 0.5, Infinity]) expect(() => stressTest(portfolio, { gold })).toThrow()
  for (const cash of [0.1, -1, Number.MAX_SAFE_INTEGER]) expect(() => stressTest({ ...portfolio, cash }, {})).toThrow()
})
