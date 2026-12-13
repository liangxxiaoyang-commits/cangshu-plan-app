import { z } from 'zod'
import { BP, amountsSchema, scaled, sum, type Amounts } from './integer'

const shock = z.int().min(-BP).default(0)
const shocksSchema = z.strictObject({
  cash: shock, fixed_income: shock, global_equity: shock, gold: shock,
})

export function stressTest(currentFen: Amounts, shockBp: Partial<Amounts>) {
  const current = amountsSchema.parse(currentFen)
  const shocks = shocksSchema.parse(shockBp)
  const totalValueFen = sum(Object.values(current))
  const impactFen = {
    cash: scaled(current.cash, shocks.cash),
    fixed_income: scaled(current.fixed_income, shocks.fixed_income),
    global_equity: scaled(current.global_equity, shocks.global_equity),
    gold: scaled(current.gold, shocks.gold),
  }
  const totalImpactFen = sum(Object.values(impactFen))
  const totalDrawdownBp = totalValueFen > 0 ? scaled(totalImpactFen, BP, totalValueFen) : 0
  return { impactFen, totalImpactFen, totalDrawdownBp }
}

export function simulateDrop(currentFen: Amounts, declines: Omit<Amounts,'cash'>) {
  const d = amountsSchema.parse({...declines,cash:0})
  const result = stressTest(currentFen,{
    global_equity:-d.global_equity, gold:-d.gold, fixed_income:-d.fixed_income,
  })
  return {...result,remainingFen:sum([...Object.values(currentFen),result.totalImpactFen])}
}
