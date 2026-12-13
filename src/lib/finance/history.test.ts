import { expect, it } from 'vitest'
import { buildHistory, historyCsv } from './history'
import type { MonthlySnapshot, Recommendation } from '../db/schema'

function snap(monthKey:string,totalValueFen:number,netFlowFen?:number) {
  return {monthKey,totalValueFen,netFlowFen,newContributionFen:999_999,
    items:[{categoryKey:'gold',amountCNYFen:totalValueFen}]} as MonthlySnapshot
}
function rec(id:string,createdAt:string,confirmed:boolean) {
  return {id,monthKey:'2026-01',createdAt,items:[
    {action:'BUY',status:confirmed?'CONFIRMED':'PENDING'},
    {action:'HOLD',status:'PENDING'},{action:'BUY',status:'SKIPPED'},
  ]} as Recommendation
}

it('首月只建立起点，按实际资金进出而非计划计算，跨年、负流入和打卡正确',()=>{
  const start = snap('2025-12',1000000,123)
  const jan = {...snap('2026-01',1255000,200000), recommendationId:'a'}
  const feb = snap('2026-02',1000000,-200000)
  const records = [rec('b','2026-01-02',false),rec('a','2026-01-01',true)]
  const rows = buildHistory([feb,jan,start],records)
  expect(rows[0]).toMatchObject({month:'2025-12',cost:1000000,profit:null,rate:null,completion:null})
  expect(rows[1]).toMatchObject({cost:1200000,profit:55000,rate:500,completion:5000,confirmed:1,count:2,gold:10000})
  expect(rows[2]).toMatchObject({cost:1000000,profit:-55000})
  expect(buildHistory([jan],[])[0]!.completion).toBeNull()
  expect(buildHistory([{...jan,recommendationId:undefined}],records)[0]!.completion).toBe(0)
  const csv = historyCsv(rows)
  expect(csv.startsWith('\uFEFF月份')).toBe(true)
  expect(csv).toContain('2026-01,12550.00,12000.00,2000.00,550.00,5.00%,50.00%')
  expect(csv).toContain(',-2000.00,-550.00,')
})

it('漏月和缺失流量不补零，后续可恢复单月盈亏但不杜撰本金，实际零流入有效',()=>{
  expect(buildHistory([],[])).toEqual([])
  const rows = buildHistory([snap('2026-01',50),snap('2026-02',52),snap('2026-03',53,0),
    snap('2026-05',0,0),snap('2026-06',0,0)],[])
  expect(rows[1]).toMatchObject({profit:null,cost:null,flow:null})
  expect(rows[2]).toMatchObject({profit:1,cost:null,flow:0})
  expect(rows[3]).toMatchObject({gap:true,profit:null,cost:null,gold:0})
  expect(rows[4]).toMatchObject({rate:null,profit:0})
  expect(historyCsv(rows)).toContain('2026-02,0.52,,,,,,')
  expect(buildHistory([snap('2026-01',100),snap('2026-03',200,100)],[])[1]!.cost).toBeNull()
})

it('极值收益率溢出时保留可用的资产数据',()=>{
  const rows = buildHistory([snap('2026-01',1),snap('2026-02',Number.MAX_SAFE_INTEGER,0)],[])
  expect(rows[1]).toMatchObject({rate:null,total:Number.MAX_SAFE_INTEGER})
})
