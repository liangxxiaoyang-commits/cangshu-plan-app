import { describe, expect, it } from 'vitest'
import { roundedRatio } from './integer'
import { rebalance, validateTargets, type RebalanceInput } from './rebalance'

const empty = { cash: 0, fixed_income: 0, global_equity: 0, gold: 0 }
const base: RebalanceInput = {
  currentFen: empty,
  targetsBp: { cash: 1500, fixed_income: 3500, global_equity: 3500, gold: 1500 },
  cashCapFen: 3_000_000,
  newContributionFen: 500_000,
  emergencyMode: 'PROPORTIONAL',
  cashOverflowStrategy: 'PROPORTIONAL',
}
const sum = (values: Record<string, number>) => Object.values(values).reduce((a, b) => a + b, 0)

describe('政策与应急金', () => {
  it('拒绝总和 9900 bp 及非法权重', () => {
    expect(() => validateTargets({ ...base.targetsBp, cash: 1400 })).toThrow(/10000/)
    for (const cash of [-1, 0.5, NaN]) {
      expect(() => validateTargets({ ...base.targetsBp, cash, gold: 3000 - cash })).toThrow()
    }
  })

  it('空仓按目标投入，不产生取整误差', () => {
    const result = rebalance(base)
    expect(result.allocFen).toEqual({ cash: 75_000, fixed_income: 175_000, global_equity: 175_000, gold: 75_000 })
    expect(sum(result.effectiveBp)).toBe(10_000)
    expect(result.isCashCapped).toBe(false)
  })

  it('严格模式下差额超过预算，只补足应急金', () => {
    const result = rebalance({ ...base, emergencyMode: 'STRICT', currentFen: { ...empty, cash: 2_000_000 } })
    expect(result.allocFen).toEqual({ ...empty, cash: 500_000 })
    expect(result.items.map(item => item.action)).toEqual(['FILL_EMERGENCY'])
  })

  it.each(['STRICT', 'PROPORTIONAL'] as const)('%s 仅补足差额，剩余资金分配到非现金资产', emergencyMode => {
    const result = rebalance({ ...base, emergencyMode, currentFen: { ...empty, cash: 2_950_000 } })
    expect(result.isCashCapped).toBe(true)
    expect(result.allocFen.cash).toBe(50_000)
    expect(sum(result.allocFen)).toBe(500_000)
    expect(result.allocFen.global_equity).toBeGreaterThan(0)
  })

  it('固定收益策略仅把被封顶截留的现金份额并入债券', () => {
    const result = rebalance({ ...base, cashOverflowStrategy: 'FIXED_INCOME', cashCapFen: 50_000 })
    expect(result.allocFen).toEqual({ cash: 50_000, fixed_income: 200_000, global_equity: 175_000, gold: 75_000 })
  })

  it('应急金未封顶时允许非现金目标全零，封顶后不凭空选择资产', () => {
    const cashOnly = { ...base, targetsBp: { ...empty, cash: 10_000 } }
    expect(rebalance(cashOnly).allocFen.cash).toBe(500_000)
    expect(() => rebalance({ ...cashOnly, cashCapFen: 0 })).toThrow(/非现金/)
  })
})

describe('增量再平衡', () => {
  const balanced = {
    ...base, targetsBp: { cash: 0, fixed_income: 4000, global_equity: 4000, gold: 2000 },
    currentFen: { cash: 3_000_000, fixed_income: 3_400_000, global_equity: 4_600_000, gold: 2_000_000 },
  }

  it('债券低配、权益超配各 600 bp，只按买入后缺口补债券和黄金', () => {
    const { allocFen, items } = rebalance(balanced)
    expect(allocFen).toEqual({ cash: 0, fixed_income: 444_000, global_equity: 0, gold: 56_000 })
    expect(items.every(item => item.action === 'BUY')).toBe(true)
  })

  it('权益加仓后仍超配 1200 bp，仅提示可卖出的超额部分', () => {
    const result = rebalance({
      ...balanced, currentFen: { ...balanced.currentFen, fixed_income: 2_540_000, global_equity: 5_460_000 },
    })
    expect(result.drift.global_equity).toMatchObject({ driftBp: 1200, level: 'REBALANCE_REQUIRED' })
    expect(result.allocFen.global_equity).toBe(0)
    expect(result.items.filter(item => item.categoryKey === 'global_equity')).toMatchObject([
      { action: 'REBALANCE_SELL', suggestedFen: 1_260_000 },
    ])
  })

  it.each([0, -100])('投入 %i 时分配为零，仍计算实际偏离', newContributionFen => {
    const result = rebalance({ ...balanced, newContributionFen })
    expect(result.status).toBe('NO_CONTRIBUTION')
    expect(result.allocFen).toEqual(empty)
    expect(result.items).toEqual([])
    expect(result.drift.fixed_income).toMatchObject({ driftBp: -600, level: 'WARNING' })
  })

  it.each([[499, 'NORMAL'], [500, 'WARNING'], [999, 'WARNING'], [1000, 'REBALANCE_REQUIRED']] as const)(
    '偏离 %i bp 时正负方向均分级为 %s', (delta, level) => {
      const result = rebalance({
        ...balanced, newContributionFen: 0,
        currentFen: { ...empty, fixed_income: 4000 - delta, global_equity: 4000 + delta, gold: 2000 },
      })
      expect(result.drift.fixed_income.level).toBe(level)
      expect(result.drift.global_equity.level).toBe(level)
    })

  it('按政策的自定义偏离阈值分级', () => {
    const result = rebalance({ ...balanced, newContributionFen: 0, warnBandBp: 700, rebalanceBandBp: 800 })
    expect(result.drift.fixed_income.level).toBe('NORMAL')
    expect(() => rebalance({ ...balanced, warnBandBp: 1000 })).toThrow()
  })

  it('小额归并给最大缺口，整笔不足最低交易额时保留待投金额', () => {
    const result = rebalance({ ...balanced, newContributionFen: 25_001 })
    expect(result.allocFen).toEqual({ ...empty, fixed_income: 25_001 })
    const tiny = rebalance({ ...balanced, newContributionFen: 99 })
    expect(tiny.items).toMatchObject([{ action: 'HOLD', categoryKey: 'fixed_income', suggestedFen: 99 }])
  })

  it('最大权重可在权益，取整后不足门槛则归并，超配卖出低于门槛也不发指令', () => {
    const result = rebalance({
      ...base, cashCapFen: 0, minTradeFen: 10_100, newContributionFen: 30_500,
      targetsBp: { cash: 0, fixed_income: 3333, global_equity: 6667, gold: 0 },
      currentFen: { ...empty, gold: 5000 },
    })
    expect(result.items).toMatchObject([{ categoryKey: 'global_equity', action: 'BUY', suggestedFen: 30_500 }])
    expect(result.drift.gold.level).toBe('REBALANCE_REQUIRED')
    const half = rebalance({ ...base, cashCapFen: 0, minTradeFen: 10_100, newContributionFen: 20_300,
      targetsBp: { cash: 0, fixed_income: 5000, global_equity: 5000, gold: 0 } })
    expect(half.allocFen.fixed_income).toBe(20_300)
  })

  it('只有一分钱且三个理想金额都舍入为零，按权重稳定选择主项', () => {
    const result = rebalance({ ...base, cashCapFen: 0, newContributionFen: 1 })
    expect(result.allocFen.global_equity).toBe(1)
    expect(() => roundedRatio(1n, 0n)).toThrow(/分母/)
  })

  it('固定收益溢出策略不得给仍然超配的债券加仓', () => {
    const result = rebalance({ ...base, cashOverflowStrategy: 'FIXED_INCOME',
      currentFen: { ...empty, cash: base.cashCapFen, fixed_income: 9_000_000 } })
    expect(result.allocFen.fixed_income).toBe(0)
    expect(sum(result.allocFen)).toBe(500_000)
  })

  it('中间乘积可超过安全整数，输入和最终总额不能溢出', () => {
    const max = Number.MAX_SAFE_INTEGER
    expect(sum(rebalance({ ...base, newContributionFen: max }).allocFen)).toBe(max)
    for (const newContributionFen of [1.01, NaN, max + 1, max]) {
      expect(() => rebalance({ ...balanced, newContributionFen })).toThrow()
    }
    expect(() => rebalance({ ...base, currentFen: { ...empty, cash: -1 } })).toThrow()
  })

  it('多种尾差和门槛下保持总额、封顶约束与单一交易方向', () => {
    for (const emergencyMode of ['STRICT', 'PROPORTIONAL'] as const) {
      for (const cashOverflowStrategy of ['FIXED_INCOME', 'PROPORTIONAL'] as const) {
        for (const newContributionFen of [1, 2, 499, 999, 1000, 9999, 10_000, 10_001, 23_999, 123_456, 500_003]) {
          const result = rebalance({ ...base, emergencyMode, cashOverflowStrategy, newContributionFen,
            minTradeFen: 10_001, cashCapFen: 9_843 })
          expect(sum(result.allocFen)).toBe(newContributionFen)
          expect(result.allocFen.cash).toBeLessThanOrEqual(9_843)
          const { fixed_income, global_equity, gold } = result.allocFen
          expect([fixed_income, global_equity, gold].filter(value => value % 1000 !== 0).length).toBeLessThanOrEqual(1)
          expect(new Set(result.items.map(item => item.categoryKey)).size).toBe(result.items.length)
          for (const item of result.items) {
            expect(Number.isSafeInteger(item.suggestedFen)).toBe(true)
            if (item.action === 'BUY') expect(item.suggestedFen).toBeGreaterThanOrEqual(10_001)
          }
        }
      }
    }
  })
})
