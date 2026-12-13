import { it, expect } from 'vitest'
import { parseRate, rateText } from './rates'

it('汇率支持中行每百单位报价与手动每单位报价，精确到万分之一', () => {
  expect(parseRate('725.01', true)).toBe(72501)
  expect(parseRate('93', true)).toBe(9300)
  expect(parseRate(' 7.2501 ')).toBe(72501)
  expect(rateText(9300)).toBe('0.9300')
  expect(rateText(72501)).toBe('7.2501')
  for (const bad of ['0', '-1', '', '1e3', '1.00001', '900719925474.0992']) {
    expect(() => parseRate(bad)).toThrow()
  }
  expect(() => parseRate('93.012', true)).toThrow()
})
