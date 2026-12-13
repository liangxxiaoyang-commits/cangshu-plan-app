import { it,expect } from 'vitest'
import { examplePortfolio } from './policy'
import { simulateDrop } from './stress-test'
import { monthlyPlan } from './lump-sum'

const targets = {cash:1500, fixed_income:3500, global_equity:3500, gold:1500}

it('示例按生效方案构建十万本金，模拟三类资产同时下跌，现金保持不变',()=>{
  const example = examplePortfolio(targets)
  const declines = {global_equity:3000, gold:0, fixed_income:0}
  expect(simulateDrop(example,declines)).toMatchObject({
    totalImpactFen:-1050000,totalDrawdownBp:-1050, remainingFen:8950000,
  })
  expect(simulateDrop(example,{...declines,gold:1500,fixed_income:300}).remainingFen).toBe(8620000)
  expect(simulateDrop(example,{...declines,global_equity:0}).remainingFen).toBe(10000000)
  expect(()=>simulateDrop(example,{...declines,gold:-1})).toThrow()
  expect(()=>simulateDrop(example,{...declines,gold:10001})).toThrow()
})

it('三期跨年，分批合计五万，首月吸收尾差，每月预算只相加一次',()=>{
  const plan = monthlyPlan(5_000_000,3,500_000,'2026-12')
  expect(plan).toEqual([
    {month:'2026-12',extraFen:1666668,combinedFen:2166668},
    {month:'2027-01',extraFen:1666666,combinedFen:2166666},
    {month:'2027-02',extraFen:1666666,combinedFen:2166666},
  ])
  expect(monthlyPlan(1,12,0,'2027-01').at(-1)).toEqual({month:'2027-12',extraFen:0,combinedFen:0})
  expect(()=>monthlyPlan(123,3,500,'2026-13')).toThrow()
  expect(()=>monthlyPlan(123,3,Number.MAX_SAFE_INTEGER,'2026-12')).toThrow()
})
