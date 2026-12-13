// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { HashRouter } from 'react-router-dom'
import { db } from '@/lib/db/schema'
import { localDate } from '@/lib/db/months'
import { getOrCreateRecommendation } from '@/lib/db/recommendations'
import { App } from './App'
// 将 Recharts 冷启动编译放在测试计时之外，仍渲染真实图表。
import './components/AllocationRing'
import './components/Settings'
import './components/RecordPage'

function start() {
  render(<HashRouter><App /></HashRouter>)
}

beforeEach(async () => {
  vi.stubGlobal('crypto', webcrypto)
  location.hash = '#/'
  await db.open()
})
afterEach(async () => {
  cleanup()
  await db.delete()
  vi.unstubAllGlobals()
})

it('离线录入外币，手动调整汇率，保存后总览展示真实快照并可打卡', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  location.hash = '#/record'
  start()
  fireEvent.change(await screen.findByLabelText('全球权益市值'), {target:{value:'100.01'}})
  fireEvent.change(screen.getByLabelText('全球权益币种'), {target:{value:'USD'}})
  await screen.findByText(/未取得有效牌价/)
  expect(screen.getAllByText('725.07')).toHaveLength(2)
  fireEvent.change(screen.getByLabelText('1 美元折合（元）'), {target:{value:'7.1'}})
  fireEvent.click(screen.getByText('保存快照并生成清单'))
  await screen.findByText(/请先应用手动汇率/)
  expect(await db.monthlySnapshots.count()).toBe(0)
  fireEvent.click(screen.getByText('应用手动汇率'))
  await screen.findByText(/手动汇率 ·/)
  expect(screen.getAllByText('710.07')).toHaveLength(2)
  fireEvent.click(screen.getByText('保存快照并生成清单'))
  await screen.findByText(/总资产/, {selector:'h1'})
  expect(await db.monthlySnapshots.count()).toBe(1)
  expect(await db.recommendations.count()).toBe(1)
  expect((await db.monthlySnapshots.toArray())[0]).toMatchObject({totalValueFen:71007,fxSource:'MANUAL',newContributionFen:500000})
  expect(screen.getAllByRole('checkbox').length).toBeGreaterThan(0)
  fireEvent.click(screen.getByRole('link', {name:'记一笔'}))
  await screen.findByDisplayValue('100.01')
  expect(fetch).toHaveBeenCalledTimes(1)
}, 12000)

it('编辑已有快照时刷新失败，保留该快照的汇率和折算市值', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  const stamp = new Date().toISOString()
  await db.monthlySnapshots.add({
    id:'fx', monthKey:localDate().slice(0,7), recordedAt:stamp, newContributionFen:0,
    fxRates:{ CNY:10000, USD:71000, HKD:9200 }, fxAsof:stamp, fxSource:'MANUAL', totalValueFen:71000,
    items:[{id:'usd', name:'美元', categoryKey:'cash', currency:'USD', originalAmountFen:10000, amountCNYFen:71000}],
  })
  location.hash = '#/record'
  start()
  fireEvent.click(await screen.findByText('刷新中行牌价'))
  await screen.findByText(/未取得有效牌价/)
  expect(screen.getByLabelText('1 美元折合（元）')).toHaveProperty('value','7.1000')
  fireEvent.click(screen.getByText('保存快照并生成清单'))
  await screen.findByText(/总资产/, {selector:'h1'})
  expect(await db.monthlySnapshots.get('fx')).toMatchObject({totalValueFen:71000,fxAsof:stamp,fxSource:'MANUAL'})
})

it('切换五个标签，防窥跨页面及重启生效，保留百分比', async () => {
  await db.policyVersions.toCollection().modify({ reason: '预算 5,000 元' })
  start()
  await screen.findByText('5,000.00')
  fireEvent.click(screen.getByRole('button', { name: '隐藏金额' }))
  await screen.findByText('****')
  expect(document.body.textContent).not.toContain('5,000')
  expect(screen.getAllByText('35%')).toHaveLength(2)
  for (const name of ['记一笔', '工具', '复盘', 'AI', '总览']) {
    const link = screen.getByRole('link', { name })
    fireEvent.click(link)
    await waitFor(() => expect(link.getAttribute('aria-current')).toBe('page'))
    expect(document.body.textContent).not.toContain('5,000')
  }
  cleanup()
  start()
  await screen.findByText('****')
  fireEvent.click(screen.getByRole('button', { name: '显示金额' }))
  await screen.findByText('5,000.00')
})

it('读取当月持仓、确认和修改实际执行金额，防窥时移除编辑框，重启保留打卡', async () => {
  const now = new Date()
  const stamp = now.toISOString()
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const fxRates = { CNY: 10000, USD: 72500, HKD: 9300 } as const
  const policy = (await db.policyVersions.toArray())[0]!
  const snapshot = {
    id: 'test', monthKey, recordedAt: stamp, fxAsof: stamp, fxRates,
    newContributionFen: 500_000, totalValueFen: 1_500_000,
    items: [{ id: 'cash', name: '货基', currency: 'CNY' as const, categoryKey: 'cash' as const,
      originalAmountFen: 1_500_000, amountCNYFen: 1_500_000 }],
  }
  await db.monthlySnapshots.add(snapshot)
  const rec = await getOrCreateRecommendation(db, {
    monthKey, policyVersionId: policy.id, targetsBp: policy.targetsBp, fxAsof: stamp, fxRates, dataAsof: stamp,
    currentFen: { cash: 1_500_000, fixed_income: 0, global_equity: 0, gold: 0 },
    newContributionFen: 500_000, cashCapFen: 3_000_000, emergencyMode: 'STRICT', cashOverflowStrategy: 'PROPORTIONAL',
  })
  start()
  await screen.findByText('3.0 / 6.0 个月')
  expect(screen.getByRole('progressbar').getAttribute('value')).toBe('5000')
  fireEvent.click(screen.getByLabelText('应急现金打卡'))
  fireEvent.change(screen.getByLabelText('实际金额（元）'), { target: { value: '4200.06' } })
  fireEvent.click(screen.getByText('确认打卡'))
  await screen.findByText('4,200.06')
  fireEvent.click(screen.getByText('修改金额'))
  fireEvent.click(screen.getByRole('button', { name: '隐藏金额' }))
  await waitFor(() => expect(screen.queryByLabelText('实际金额（元）')).toBeNull())
  expect(document.body.textContent).not.toMatch(/4,200|15,000|5,000/)
  cleanup()
  start()
  await screen.findByText('已执行 1/1')
  fireEvent.click(screen.getByRole('button', { name: '显示金额' }))
  fireEvent.click(await screen.findByText('修改金额'))
  fireEvent.change(screen.getByLabelText('实际金额（元）'), { target: { value: '4567.89' } })
  fireEvent.click(screen.getByText('确认打卡'))
  await screen.findByText('4,567.89')
  expect((await db.recommendations.get(rec.id))?.items[0]?.actualFen).toBe(456789)
  expect(await db.monthlySnapshots.get('test')).toEqual(snapshot)
})

it('设置保存后联动总览，编辑方案即时预演，版本和保险续保列表可持久化', async () => {
  start()
  const enter = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  const click = (label: string) => fireEvent.click(screen.getByText(label))
  fireEvent.click(await screen.findByRole('link', { name: '设置' }))
  await screen.findByLabelText('计划投入（元）')
  enter('计划投入（元）', '6123.45')
  click('保存基础参数')
  await screen.findByText('已保存到本机')
  click('配置方案')
  await screen.findByText('当前 V1')
  enter('全球权益（%）', '34')
  expect(screen.getByRole('alert').textContent).toContain('99.00%')
  enter('稳健固收（%）', '36')
  expect(screen.getByText('-10.5%')).toBeTruthy()
  expect(screen.getByText('-10.2%')).toBeTruthy()
  click('保存为新版本')
  await screen.findByText('请填写修改原因')
  enter('修改原因（必填）', '减少权益')
  click('保存为新版本')
  await screen.findByText('当前 V2')
  expect((await db.policyVersions.count())).toBe(2)
  click('提醒续保')
  click('添加续保提醒')
  enter('保险名称', '医疗险')
  enter('到期月日', '02-30')
  click('保存续保提醒')
  await screen.findByRole('alert')
  enter('到期月日', '09-30')
  enter('年保费（元）', '888.08')
  click('保存续保提醒')
  await screen.findByText('888.08')
  click('编辑')
  enter('保险名称', '健康险')
  click('保存续保提醒')
  await screen.findByText('健康险')
  click('删除')
  click('确认删除')
  await screen.findByText('暂无续保记录')
  fireEvent.click(screen.getByRole('link', { name: '返回总览' }))
  await screen.findByText('6,123.45')
  expect(screen.getByText('36%')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '隐藏金额' }))
  fireEvent.click(screen.getByRole('link', { name: '设置' }))
  await screen.findByText('防窥模式已开启')
  expect(screen.queryByLabelText('计划投入（元）')).toBeNull()
}, 12000)

it('总览仅提示仍有效且达到 3% 的基金，混合过期记录独立处理',async()=>{
  const dataAsof = new Date().toISOString()
  await db.qdiiWatchItems.update('513100',{dataAsof,premiumBp:300})
  await db.qdiiWatchItems.update('513500',{dataAsof,premiumBp:299})
  await db.qdiiWatchItems.update('518880',{dataAsof:'2020-01-01T00:00:00Z',premiumBp:600})
  start()
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('3.00%')
  expect(alert.textContent).toContain('行情时间')
  expect(alert.textContent).not.toMatch(/标普|黄金/)
  expect(screen.getByRole('status').textContent).toContain('黄金')
  await db.qdiiWatchItems.update('513100',{premiumBp:100})
  await waitFor(()=>expect(screen.queryByRole('alert')).toBeNull())
})

it('离线有过期缓存时总览显示两类警告，移除缓存后不误报', async () => {
  const old = '2020-01-01T00:00:00Z'
  await db.exchangeRateCache.add({ currency: 'USD', dataAsof: old, updatedAt: old, rateScaled: 72500 })
  await db.qdiiWatchItems.update('513100', { premiumBp: 420, dataAsof: old })
  start()
  await screen.findByText(/汇率已过期/)
  await screen.findByText(/QDII 行情已过期/)
  await db.exchangeRateCache.clear()
  await db.qdiiWatchItems.clear()
  await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
})

it('启用 PIN 需二次确认，后台返回、冷启动和深链接均需验证，关闭前校验旧 PIN', async () => {
  const enter = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } })
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  start()
  await screen.findByText('5,000.00')
  click('设置 PIN 锁')
  enter('新 PIN', '0123')
  enter('确认 PIN', '0124')
  click('启用 PIN 锁')
  await screen.findByText('两次输入的 PIN 不一致')
  enter('确认 PIN', '0123')
  click('启用 PIN 锁')
  await screen.findByText('5,000.00', {}, { timeout: 4000 })
  const stored = (await db.userSettings.get('default'))!.pinHash
  expect(stored).toMatch(/^pbkdf2-sha256\$/)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  fireEvent(document, new Event('visibilitychange'))
  vi.restoreAllMocks()
  fireEvent(document, new Event('visibilitychange'))
  await screen.findByLabelText('输入 PIN')
  expect(screen.queryByRole('navigation')).toBeNull()
  expect(document.body.textContent).not.toContain('5,000')
  cleanup()
  location.hash = '#/tools'
  start()
  await screen.findByLabelText('输入 PIN')
  enter('输入 PIN', 'abcdef')
  click('解锁')
  await screen.findByText('请输入 4 至 6 位数字')
  enter('输入 PIN', '1123')
  click('解锁')
  await screen.findByText('PIN 不正确，请重试', {}, { timeout: 4000 })
  enter('输入 PIN', '0123')
  click('解锁')
  await screen.findByRole('navigation', {}, { timeout: 4000 })
  click('管理 PIN 锁')
  enter('当前 PIN', '1123')
  click('关闭 PIN 锁')
  await screen.findByText('PIN 不正确，请重试', {}, { timeout: 4000 })
  expect((await db.userSettings.get('default'))?.pinHash).toBe(stored)
  enter('当前 PIN', '0123')
  click('关闭 PIN 锁')
  await screen.findByRole('navigation', {}, { timeout: 4000 })
  expect((await db.userSettings.get('default'))?.pinHash).toBeUndefined()
}, 15000)
