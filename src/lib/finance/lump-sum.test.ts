import { expect, it } from 'vitest'
import { splitLumpSum } from './lump-sum'

it('5 万元分三个月，尾差两分并入首月', () => {
  expect(splitLumpSum(5_000_000, 3)).toEqual([1_666_668, 1_666_666, 1_666_666])
})

it.each([3, 6, 12])('分 %i 个月时本金守恒，支持小于期数的金额及安全整数上限', months => {
  for (const amount of [0, 1, 2, 123_456, Number.MAX_SAFE_INTEGER]) {
    const result = splitLumpSum(amount, months)
    expect(result).toHaveLength(months)
    expect(result.reduce((a, b) => a + b, 0)).toBe(amount)
    expect(result.slice(1).every(value => value === Number(BigInt(amount) / BigInt(months)))).toBe(true)
  }
})

it('拒绝无效的期数、负金额和小数分', () => {
  for (const months of [0, -1, 3.5, NaN]) expect(() => splitLumpSum(100, months)).toThrow()
  for (const amount of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) expect(() => splitLumpSum(amount, 3)).toThrow()
})
