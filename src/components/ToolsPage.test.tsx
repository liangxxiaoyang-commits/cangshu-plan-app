// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { HashRouter } from 'react-router-dom'
import { App } from '@/App'
import { db } from '@/lib/db/schema'
import { localDate } from '@/lib/db/months'
import './ToolsPage'
import './AllocationRing'

const click = (name:string)=>fireEvent.click(screen.getByRole('button',{name}))
const enter = (label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}})
const start = ()=>render(<HashRouter><App/></HashRouter>)
beforeEach(async()=>{
  location.hash='#/tools'
  await db.open()
})
afterEach(async()=>{
  cleanup()
  vi.unstubAllGlobals()
  await db.delete()
})

it('手动刷新、部分成功、保存限购、断网重试、总览跳转和防窥',async()=>{
  const quote = {f12:'513100',f2:1.03,f441:1,f124:Math.floor(Date.now()/1000)}
  const send = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({rc:0,data:{diff:[quote]}}))).mockRejectedValueOnce(new Error())
  vi.stubGlobal('fetch',send)
  start()
  await screen.findByText('国泰纳斯达克100ETF')
  expect(send).not.toHaveBeenCalled()
  click('刷新行情')
  await screen.findByText('溢价 3.00%')
  await screen.findByText(/已核对 1 只/)
  click('国泰纳斯达克100ETF编辑限购')
  enter('场外联接每日限购（元）','125.40')
  click('保存限购')
  await screen.findByText('125.40')
  click('刷新行情')
  await screen.findByText(/未取得有效行情，已保留原记录/)
  expect(screen.getByText('溢价 3.00%')).toBeTruthy()
  fireEvent.click(screen.getByRole('link',{name:'总览'}))
  await screen.findByText(/场内溢价达到/)
  fireEvent.click(screen.getByText(/查看行情与限购/))
  await screen.findByText('125.40')
  click('隐藏金额')
  await waitFor(()=>expect(document.body.textContent).not.toContain('125.40'))
  expect(screen.queryByText('修改')).toBeNull()
},12000)

it('无持仓标明示例，滑块即时更新，切换期数和开始月不写库',async()=>{
  start()
  await screen.findByText('模拟下跌')
  click('模拟下跌')
  await screen.findByText(/暂无持仓，按当前目标比例模拟/)
  expect(screen.getByText('10.50%')).toBeTruthy()
  enter('全球权益','5000')
  expect(screen.getByText('17.50%')).toBeTruthy()
  expect(screen.getByText(/^超过你设置/)).toBeTruthy()
  click('重置')
  expect(screen.getByText('10.50%')).toBeTruthy()
  click('分批投入')
  enter('额外资金（元）','-1')
  expect(screen.getByRole('alert')).toBeTruthy()
  enter('额外资金（元）','50000')
  const table = screen.getByRole('table')
  expect(within(table).getByText('16,666.68')).toBeTruthy()
  expect(within(table).getByText('21,666.68')).toBeTruthy()
  click('12 个月')
  enter('开始时间','next')
  expect(within(table).getAllByRole('row')).toHaveLength(13)
  expect(within(table).queryByText(localDate().slice(0,7))).toBeNull()
  expect(await db.monthlySnapshots.count()).toBe(0)
  expect((await db.userSettings.get('default'))?.monthlyBudgetFen).toBe(500000)
  click('隐藏金额')
  await screen.findByText(/点击顶部眼睛后即可试算/)
  expect(screen.queryByLabelText('额外资金（元）')).toBeNull()
},12000)

it('有快照时依据真实大类金额而非目标比例试算',async()=>{
  const stamp = new Date().toISOString()
  await db.monthlySnapshots.add({
    monthKey:localDate().slice(0,7),id:'snapshot',recordedAt:stamp,fxAsof:stamp,
    fxRates:{CNY:10000,USD:72500,HKD:9300},totalValueFen:100000,newContributionFen:0,
    items:[{id:'a',name:'权益',currency:'CNY',categoryKey:'global_equity',originalAmountFen:100000,amountCNYFen:100000}],
  })
  start()
  await screen.findByText('模拟下跌')
  click('模拟下跌')
  await screen.findByText('30.00%')
  expect(screen.getByText('300.00')).toBeTruthy()
  expect(screen.getByText('700.00')).toBeTruthy()
})
