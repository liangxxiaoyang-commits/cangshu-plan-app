import { z } from 'zod'
import type { CategoryKey, RecommendationItem } from '@/lib/db/schema'
import { BP, amountsSchema, nonNegativeInt, roundedRatio, scaled, sum, type Amounts } from './integer'

const tradeStepFen = 1000
const investmentKeys = ['fixed_income', 'global_equity', 'gold'] as const
type Investment = typeof investmentKeys[number]
type Investments = Record<Investment, number>
const zero = { fixed_income: 0, global_equity: 0, gold: 0 }

const targetsSchema = amountsSchema.refine(
  targets => Object.values(targets).reduce((total, value) => total + BigInt(value), 0n) === BigInt(BP),
  '政策权重之和必须等于 10000 bp',
)

export function validateTargets(targets: Amounts) {
  return targetsSchema.parse(targets)
}

export const rebalanceSchema = z.object({
  currentFen: amountsSchema,
  targetsBp: targetsSchema,
  newContributionFen: z.int(),
  cashCapFen: nonNegativeInt,
  emergencyMode: z.enum(['STRICT', 'PROPORTIONAL']),
  cashOverflowStrategy: z.enum(['PROPORTIONAL', 'FIXED_INCOME']),
  minTradeFen: nonNegativeInt.default(10_000),
  warnBandBp: z.int().positive().max(BP).default(500),
  rebalanceBandBp: z.int().positive().max(BP).default(1000),
}).refine(p => p.warnBandBp < p.rebalanceBandBp, '预警阈值必须小于再平衡阈值')

export type RebalanceInput = z.input<typeof rebalanceSchema>
type Rules = z.output<typeof rebalanceSchema>

function normalizedTargets(targets: Amounts): Investments {
  const total = BP - targets.cash
  if (total === 0) return { ...zero }
  const result = { ...zero }
  let largest: Investment = 'fixed_income'
  for (const key of investmentKeys) {
    result[key] = scaled(targets[key], BP, total)
    if (targets[key] > targets[largest]) largest = key
  }
  result[largest] += BP - sum(Object.values(result))
  return result
}

// 将最大缺口排到最后承担小额归并和取整尾差。缺口相同按固定顺序选择主项。
function roundTrades(weights: Investments, budget: number, minTrade: number, bondOverflow: number): Investments {
  const result = { ...zero }
  const total = Object.values(weights).reduce((acc, value) => acc + BigInt(value), 0n)
  // 先把溢出份额合并到分子，再统一取整，避免两笔交易都带零头。
  const [primary, ...others] = investmentKeys.filter(key => weights[key] > 0)
    .map(key => ({
      key,
      share: BigInt(budget - bondOverflow) * BigInt(weights[key])
        + (key === 'fixed_income' ? BigInt(bondOverflow) * total : 0n),
    }))
    .sort((a, b) => a.share === b.share ? 0 : a.share > b.share ? -1 : 1)
  if (!primary) throw new RangeError('货基封顶后没有可分配的非现金目标')
  let remaining = budget
  for (const { key, share } of others) {
    if (share < total * BigInt(minTrade)) continue
    const rounded = roundedRatio(share, total * BigInt(tradeStepFen)) * tradeStepFen
    if (rounded >= minTrade && remaining - rounded >= minTrade) {
      result[key] = rounded
      remaining -= rounded
    }
  }
  result[primary.key] = remaining
  return result
}

function allocateInvestments(p: Rules, effectiveBp: Investments, after: number, budget: number, overflow: number) {
  if (!budget) return { ...zero }
  const deficits = { ...zero }
  for (const key of investmentKeys) {
    deficits[key] = Math.max(0, scaled(after, effectiveBp[key]) - p.currentFen[key])
  }
  // 只转入被封顶截留的现金份额。债券已经超配时仍遵守缺口优先。
  const reserved = p.cashOverflowStrategy === 'FIXED_INCOME' && deficits.fixed_income > 0
    ? overflow : 0
  const weights = Object.values(deficits).some(value => value > 0) ? deficits : effectiveBp
  return roundTrades(weights, budget, p.minTradeFen, reserved)
}

function deviation(value: number, total: number, targetBp: number, p: Rules) {
  const actualBp = total > 0 ? scaled(value, BP, total) : 0
  const driftBp = total > 0 ? actualBp - targetBp : 0
  const magnitude = Math.abs(driftBp)
  const level = magnitude >= p.rebalanceBandBp ? 'REBALANCE_REQUIRED'
    : magnitude >= p.warnBandBp ? 'WARNING' : 'NORMAL'
  return { actualBp, targetBp, driftBp, level } as const
}

export function rebalance(input: RebalanceInput) {
  const p = rebalanceSchema.parse(input)
  const current = p.currentFen
  const contribution = Math.max(0, p.newContributionFen)
  const totalAfter = sum([...Object.values(current), contribution])
  const gap = Math.max(0, p.cashCapFen - current.cash)
  const nominalCash = scaled(contribution, p.targetsBp.cash)
  const cash = Math.min(gap, p.emergencyMode === 'STRICT' ? contribution : nominalCash)
  const remaining = contribution - cash
  const nonCashAfter = totalAfter - (current.cash + cash)
  const effectiveBp = normalizedTargets(p.targetsBp)
  const invested = allocateInvestments(p, effectiveBp, nonCashAfter, remaining, Math.max(0, nominalCash - cash))
  const allocFen = { cash, ...invested }

  // 应急金按整个组合显示占比，非现金三类均以可投资资产为分母。
  const investmentDrift = (key: Investment) =>
    deviation(current[key] + invested[key], nonCashAfter, effectiveBp[key], p)
  const drift = {
    cash: deviation(current.cash + cash, totalAfter, p.targetsBp.cash, p),
    fixed_income: investmentDrift('fixed_income'),
    global_equity: investmentDrift('global_equity'),
    gold: investmentDrift('gold'),
  }

  const items: RecommendationItem[] = []
  function add(categoryKey: CategoryKey, action: RecommendationItem['action'], suggestedFen: number, reason: string) {
    items.push({ id: categoryKey, categoryKey, action, suggestedFen, reason,
      driftBp: drift[categoryKey].driftBp, status: 'PENDING' })
  }
  if (cash) add('cash', 'FILL_EMERGENCY', cash, '补充应急金，不超过封顶金额')
  if (remaining > 0) {
    for (const key of investmentKeys) {
      if (invested[key] > 0) {
        if (invested[key] < p.minTradeFen) add(key, 'HOLD', invested[key], '不足最低交易额，暂缓买入')
        else add(key, 'BUY', invested[key], '使用新增资金补足配置缺口')
      } else if (drift[key].driftBp >= p.rebalanceBandBp) {
        // 目标金额向上取整，卖出后不低于目标。不把拟卖出金额再次计入新增资金。
        const target = (BigInt(nonCashAfter) * BigInt(effectiveBp[key]) + 9999n) / 10000n
        const sell = current[key] - Number(target)
        if (sell > 0 && sell >= p.minTradeFen) add(key, 'REBALANCE_SELL', sell, '超出再平衡阈值，复核后可减持超额部分')
      }
    }
  }
  return {
    status: contribution === 0 ? 'NO_CONTRIBUTION' as const : 'ALLOCATED' as const,
    isCashCapped: cash === gap,
    allocFen, effectiveBp, drift, items,
  }
}
