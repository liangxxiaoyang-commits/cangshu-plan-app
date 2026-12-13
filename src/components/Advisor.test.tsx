// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { HashRouter } from 'react-router-dom'
import { App } from '@/App'
import { db } from '@/lib/db/schema'
import { localDate, saveMonth } from '@/lib/db/months'
import { loadFx } from '@/lib/market/fx'
import './Advisor'

afterEach(async()=>{cleanup();vi.unstubAllGlobals();await db.delete()})
it('从记账、配置到主动发送，保留反方观点和失效条件，防窥隐藏报告',async()=>{
  location.hash='#/advisor'
  vi.stubGlobal('crypto',webcrypto)
  const report = {healthScore:88,headline:'沿用原计划',defaultStance:'减少波动影响',mindsetNote:'长期观察',riskAlerts:[],
    actionChecklist:[{priority:'high',title:'核对应急金',rationale:'支出增加',counterArgument:'可能过于保守',invalidationCondition:'支出已取消'}]}
  const send = vi.fn().mockResolvedValue(new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(report)}}]})))
  vi.stubGlobal('fetch',send)
  await db.open()
  render(<HashRouter><App/></HashRouter>)
  await screen.findByText('记录本月持仓')
  await saveMonth(db,{monthKey:localDate().slice(0,7),settings:(await db.userSettings.get('default'))!,fx:await loadFx(db),
    flow:'',contribution:'100',entries:[{id:'a',name:'现金',amount:'12',currency:'CNY',categoryKey:'cash'}]})
  await screen.findByText('设置 AI 服务')
  await db.userSettings.update('default',{aiApiKey:'private',aiAdvisorModel:'review',upcomingExpensesNote:'私人备注'})
  const submit = await screen.findByText('发送摘要并生成复盘')
  expect(send).not.toHaveBeenCalled()
  fireEvent.click(submit)
  await screen.findByText(/可能过于保守/)
  expect(screen.getByText(/支出已取消/)).toBeTruthy()
  expect(send.mock.calls[0]![1].body).not.toContain('私人备注')
  fireEvent.click(screen.getByLabelText('隐藏金额'))
  await waitFor(()=>expect(screen.queryByText(/可能过于保守/)).toBeNull())
  expect(send).toHaveBeenCalledTimes(1)
})
