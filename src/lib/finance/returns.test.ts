import { describe, expect, it } from 'vitest'
import { convertToCnyFen, monthlyReturns } from './returns'

const fx = { CNY: 10000, USD: 72500, HKD: 9300 } as const

describe('快照汇率折算到人民币分', () => {
  it.each([
    ['CNY', 12345, 12345], ['USD', 100, 725], ['USD', 2, 15], ['HKD', 50, 47], ['HKD', 0, 0],
    ['CNY', Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
    ['HKD', Number.MAX_SAFE_INTEGER, 8_376_695_306_909_122],
  ] as const)('%s %i 分折算为 %i 分', (currency, amount, expected) => {
    expect(convertToCnyFen(amount, currency, fx)).toBe(expected)
  })

  it('只使用传入快照，汇率缺失、无效金额及折算溢出时拒绝计算', () => {
    expect(convertToCnyFen(100, 'USD', { ...fx, USD: 71000 })).toBe(710)
    expect(convertToCnyFen(100, 'USD', fx)).toBe(725)
    for (const USD of [0, -1, 0.01, NaN]) {
      expect(() => convertToCnyFen(100, 'USD', { ...fx, USD })).toThrow()
    }
    for (const amount of [-1, 0.1, Number.MAX_SAFE_INTEGER]) {
      expect(() => convertToCnyFen(amount, 'USD', fx)).toThrow()
    }
  })
})

describe('简化 Modified Dietz', () => {
  const month = { previousTotalFen: 1_000_000, previousCumCostFen: 900_000, totalValueFen: 1_255_000, netFlowFen: 200_000 }

  it('只减去已经计入本期市值的实际净流入，投入按半期加权', () => {
    expect(monthlyReturns(month)).toEqual({ cumCostFen: 1_100_000, monthlyProfitFen: 55_000, monthlyReturnBp: 500 })
    expect(monthlyReturns({ ...month, totalValueFen: 1_200_000 }).monthlyReturnBp).toBe(0)
  })

  it('支持净流出及负收益', () => {
    expect(monthlyReturns({ ...month, netFlowFen: -200_000, totalValueFen: 710_000 }))
      .toEqual({ cumCostFen: 700_000, monthlyProfitFen: -90_000, monthlyReturnBp: -1000 })
  })

  it('净流入是奇数分时先对半期资金四舍五入，分母非正时返回 0 bp', () => {
    expect(monthlyReturns({ ...month, previousTotalFen: 1, netFlowFen: 1, totalValueFen: 3 }).monthlyReturnBp).toBe(5000)
    for (const netFlowFen of [0, -2]) {
      expect(monthlyReturns({ ...month, previousTotalFen: 0, netFlowFen }).monthlyReturnBp).toBe(0)
    }
  })

  it('拒绝非整数分、负市值、累计投入及收益率溢出', () => {
    for (const patch of [{ netFlowFen: 1.1 }, { totalValueFen: -1 }, { previousCumCostFen: Number.MAX_SAFE_INTEGER },
      { previousTotalFen: 1, netFlowFen: 0, totalValueFen: Number.MAX_SAFE_INTEGER }]) {
      expect(() => monthlyReturns({ ...month, ...patch })).toThrow()
    }
  })
})
