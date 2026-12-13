import { z } from 'zod'
import type { Currency, MonthlySnapshot } from '@/lib/db/schema'
import { BP, nonNegativeInt, scaled, sum } from './integer'

export const fxRatesSchema = z.object({
  CNY: z.literal(10000), USD: z.int().positive(), HKD: z.int().positive(),
})

const currencySchema = z.enum(['CNY', 'USD', 'HKD'])

export function convertToCnyFen(originalAmountFen: number, currency: Currency, fxRates: MonthlySnapshot['fxRates']) {
  const rateScaled = fxRatesSchema.parse(fxRates)[currencySchema.parse(currency)]
  return scaled(nonNegativeInt.parse(originalAmountFen), rateScaled)
}

const monthSchema = z.object({
  previousTotalFen: nonNegativeInt,
  previousCumCostFen: z.int(),
  totalValueFen: nonNegativeInt,
  netFlowFen: z.int(),
})

// 简化 Modified Dietz。净流入须已计入期末市值，提款记负数，不传下一期的计划投入。
export function monthlyReturns(input: z.input<typeof monthSchema>) {
  const { previousTotalFen, previousCumCostFen, totalValueFen, netFlowFen } = monthSchema.parse(input)
  const cumCostFen = sum([previousCumCostFen, netFlowFen])
  const monthlyProfitFen = sum([totalValueFen, -previousTotalFen, -netFlowFen])
  const denominatorFen = sum([previousTotalFen, scaled(netFlowFen, 1, 2)])
  const monthlyReturnBp = denominatorFen > 0 ? scaled(monthlyProfitFen, BP, denominatorFen) : 0
  return { cumCostFen, monthlyProfitFen, monthlyReturnBp }
}
