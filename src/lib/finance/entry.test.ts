import { expect, it } from 'vitest'
import { valueEntry, parseFlow } from './entry'

it('持仓按原币折算，实际净流入与下笔计划分开', () => {
  const fx = { CNY:10000 as const, USD:72500, HKD:9300 }
  const item = { id:'a', name:' 港股 ', categoryKey:'global_equity' as const, currency:'HKD' as const, amount:'200' }
  expect(valueEntry(item,fx)).toMatchObject({ name:'港股', amountCNYFen:18600, originalAmountFen:20000 })
  expect(() => valueEntry({...item,name:' '},fx)).toThrow()
  expect(parseFlow('')).toBeUndefined()
  expect(parseFlow('0')).toBe(0)
  expect(parseFlow('-123.45')).toBe(-12345)
  expect(() => parseFlow('-')).toThrow()
})
