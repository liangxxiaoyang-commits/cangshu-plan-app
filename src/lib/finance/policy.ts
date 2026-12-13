import { stressTest } from './stress-test'
import { validateTargets } from './rebalance'
import type { Amounts } from './integer'

// 以 10 万元的统一假设本金比较目标组合，每个基点正好对应 1000 分。
export function examplePortfolio(targets: Amounts) {
  const t = validateTargets(targets)
  return {
    cash: t.cash * 1000, fixed_income: t.fixed_income * 1000,
    global_equity: t.global_equity * 1000, gold: t.gold * 1000,
  }
}

export function policyShockBp(targets: Amounts) {
  return stressTest(examplePortfolio(targets), { global_equity: -3000 }).totalDrawdownBp
}
