import type { MonthlySnapshot, Recommendation } from '../db/schema'
import { BP, scaled, sum } from './integer'
import { monthlyReturns } from './returns'
import { allocation, toDecimal } from './overview'

function monthIndex(key: string) {
  return Number(key.slice(0,4))*12 + Number(key.slice(5))
}

export function buildHistory(snapshots: MonthlySnapshot[], records: Recommendation[]) {
  const byId = new Map(records.map(r=>[r.id,r]))
  const latest = new Map([...records].sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).map(r=>[r.monthKey,r]))
  let cost: number | null = null
  return [...snapshots].sort((a,b)=>a.monthKey.localeCompare(b.monthKey)).map((s,i,all)=>{
    const previous = all[i-1]
    const gap = !!previous && monthIndex(s.monthKey)-monthIndex(previous.monthKey)!==1
    const flow = s.netFlowFen ?? null
    const total = s.totalValueFen
    let profit: number | null = null
    let rate: number | null = null
    // 首次记录只建立跟踪起点。缺月或缺流入后，不能再推断从起点累计的本金。
    if (!previous) cost = total
    else if (gap || flow===null) cost = null
    else {
      try {
        const result = monthlyReturns({previousTotalFen:previous.totalValueFen,
          previousCumCostFen:cost ?? 0,totalValueFen:total,netFlowFen:flow})
        if (cost !== null) cost = result.cumCostFen
        profit = result.monthlyProfitFen
        if (sum([previous.totalValueFen,scaled(flow,1,2)]) > 0) rate = result.monthlyReturnBp
      } catch { cost = null }
    }
    const record = s.recommendationId ? byId.get(s.recommendationId) : latest.get(s.monthKey)
    const actions = record?.items.filter(item=>item.action !== 'HOLD') ?? []
    const count = actions.length
    const confirmed = actions.filter(item=>item.status==='CONFIRMED').length
    const completion = count ? scaled(confirmed,BP,count) : null
    return {month:s.monthKey,total,cost,flow,profit,rate,completion,confirmed,count,gap,...allocation(s.items).actualBp}
  })
}

export type HistoryRow = ReturnType<typeof buildHistory>[number]

export function decimal(value:number) {
  return (value < 0 ? '-' : '') + toDecimal(Math.abs(value))
}

export function historyCsv(rows: HistoryRow[]) {
  const amount = (n:number|null)=> n===null ? '' : decimal(n)
  const percent = (n:number|null)=> n===null ? '' : decimal(n)+'%'
  const header = '月份,总资产(元),累计本金(元),净流入(元),市场盈亏(元),月收益率,打卡率,已执行,可执行,应急现金,稳健固收,全球权益,黄金'
  const data = rows.map(r=>[r.month,amount(r.total),amount(r.cost),amount(r.flow),amount(r.profit),
    percent(r.rate),percent(r.completion),r.confirmed,r.count,percent(r.cash),percent(r.fixed_income),
    percent(r.global_equity),percent(r.gold)].join(','))
  return '\uFEFF'+[header,...data].join('\r\n')
}
