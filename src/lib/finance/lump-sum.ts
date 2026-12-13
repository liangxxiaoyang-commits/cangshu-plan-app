import { z } from 'zod'
import { nonNegativeInt, sum } from './integer'

const termSchema = z.literal([3, 6, 12])

export function splitLumpSum(lumpSumFen: number, months: number): number[] {
  const total = BigInt(nonNegativeInt.parse(lumpSumFen))
  const term = BigInt(termSchema.parse(months))
  const regular = total / term
  const first = regular + total % term
  return Array.from({ length: months }, (_, i) => Number(i === 0 ? first : regular))
}

export function monthlyPlan(amountFen:number, months:number, budgetFen:number, start:string) {
  const key = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).parse(start)
  const offset = Number(key.slice(0,4))*12 + Number(key.slice(5))-1
  const budget = nonNegativeInt.parse(budgetFen)
  return splitLumpSum(amountFen,months).map((extraFen,i)=>{
    const position = offset+i
    const month = Math.floor(position/12)+'-'+String(position%12+1).padStart(2,'0')
    return {month,extraFen,combinedFen:sum([extraFen,budget])}
  })
}
