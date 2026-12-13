import { z } from 'zod'

export const BP = 10_000
export const nonNegativeInt = z.int().nonnegative()
export const amountsSchema = z.strictObject({
  cash: nonNegativeInt,
  fixed_income: nonNegativeInt,
  global_equity: nonNegativeInt,
  gold: nonNegativeInt,
})
export type Amounts = z.infer<typeof amountsSchema>

export function safeNumber(value: bigint): number {
  const result = Number(value)
  if (!Number.isSafeInteger(result)) throw new RangeError('结果超出安全整数范围')
  return result
}

export function sum(values: readonly number[]) {
  return safeNumber(values.reduce((total, value) => total + BigInt(value), 0n))
}

// 与 Math.round 一致，恰好半分时向正无穷取整，包括负数。
export function roundedRatio(numerator: bigint, denominator: bigint): number {
  if (denominator <= 0n) throw new RangeError('分母必须为正')
  const remainder = (numerator % denominator + denominator) % denominator
  const floor = (numerator - remainder) / denominator
  return safeNumber(remainder * 2n >= denominator ? floor + 1n : floor)
}

export function scaled(value: number, factor: number, divisor = BP): number {
  return roundedRatio(BigInt(value) * BigInt(factor), BigInt(divisor))
}
