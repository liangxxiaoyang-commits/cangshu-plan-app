// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { HashRouter } from 'react-router-dom'
import { db } from '@/lib/db/schema'
import { exportTextFile } from '@/lib/backup/files'
import { App } from '@/App'
import './Analytics'

vi.mock('@/lib/backup/files',()=>({exportTextFile:vi.fn().mockResolvedValue('download')}))
afterEach(async()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();await db.delete()})

it('空状态、首月、收益趋势、占比切换、明细、防窥和 CSV',async()=>{
  location.hash='#/analytics'
  await db.open()
  render(<HashRouter><App/></HashRouter>)
  await screen.findByText('先记录第一份持仓')
  const add = (monthKey:string,totalValueFen:number)=>db.monthlySnapshots.add({
    id:monthKey,monthKey,recordedAt:new Date().toISOString(),totalValueFen,newContributionFen:300000,
    netFlowFen:0,fxRates:{CNY:10000,USD:72500,HKD:9300},fxAsof:'2020-01-01',
    items:[{id:'a',categoryKey:'gold',currency:'CNY',name:'测试资产',originalAmountFen:totalValueFen,amountCNYFen:totalValueFen}],
  })
  await add('2020-01',10000)
  await screen.findByText(/再记一个月/)
  await add('2020-02',10500)
  await screen.findByText('105.00')
  expect(screen.getAllByText('5.00%').length).toBeGreaterThan(0)
  await waitFor(()=>expect(document.querySelectorAll('.recharts-line').length).toBe(2))
  fireEvent.click(screen.getByText('持仓占比'))
  await waitFor(()=>expect(document.querySelectorAll('.recharts-area').length).toBe(4))
  fireEvent.click(screen.getByText('导出 CSV'))
  await screen.findByText(/已发起 CSV 下载/)
  expect(exportTextFile).toHaveBeenCalledWith(expect.stringMatching(/\.csv$/),expect.stringContaining('2020-02,105.00,100.00,0.00,5.00,5.00%'))
  fireEvent.click(screen.getByLabelText('隐藏金额'))
  await screen.findByText(/点击顶部眼睛查看复盘/)
  expect(screen.queryByText('导出 CSV')).toBeNull()
  expect(document.body.textContent).not.toContain('105.00')
},12000)
