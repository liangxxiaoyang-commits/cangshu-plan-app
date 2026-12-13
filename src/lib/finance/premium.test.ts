import { expect, it } from 'vitest'
import { quoteValues, premiumStatus } from './premium'

it('先按报价原精度计算溢价，再将金额存为分，不用舍入后的分反推溢价', () => {
  expect(quoteValues(2.055, 1.7341)).toEqual({lastPriceFen:206, iopvFen:173, premiumBp:1851})
  expect(quoteValues(7.473, 7.4921).premiumBp).toBe(-25)
  expect(quoteValues(1.0299, 1).premiumBp).toBe(299)
  expect(quoteValues(1.03, 1).premiumBp).toBe(300)
  expect(quoteValues(1.01, 1.01).premiumBp).toBe(0)
  for (const value of [0, -1, NaN, Infinity, 0.00001]) {
    expect(() => quoteValues(value,1)).toThrow()
    expect(() => quoteValues(1,value)).toThrow()
  }
})

it('3% 和 72 小时含边界，逐条过滤未来、缺失和过期数据', () => {
  const dataAsof = '2026-12-10T07:00:00Z'
  const end = Date.parse(dataAsof) + 72 * 3600000
  const item = {premiumBp:300,dataAsof}
  expect(premiumStatus(item,end)).toBe('high')
  expect(premiumStatus({...item,premiumBp:299},end)).toBe('normal')
  expect(premiumStatus(item,end+1)).toBe('stale')
  expect(premiumStatus(item,0)).toBe('stale')
  expect(premiumStatus({premiumBp:700},end)).toBe('stale')
  expect(premiumStatus({},end)).toBe('empty')
})
