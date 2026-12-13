// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { HashRouter } from 'react-router-dom'
import { App } from '@/App'
import { db } from '@/lib/db/schema'
import { canNotify, syncReminders, cancelReminders } from '@/lib/notify/reminders'
import { exportTextFile } from '@/lib/backup/files'
import './Settings'

vi.mock('@/lib/notify/reminders',()=>({canNotify:vi.fn(),syncReminders:vi.fn(),cancelReminders:vi.fn()}))
vi.mock('@/lib/backup/files',()=>({exportTextFile:vi.fn()}))
beforeEach(async()=>{
  vi.resetAllMocks()
  location.hash='#/settings?tab=reminders'
  await db.open()
  vi.mocked(syncReminders).mockResolvedValue(24)
  vi.mocked(canNotify).mockReturnValue(true)
})
afterEach(async()=>{cleanup();await db.delete()})
const start = ()=>render(<HashRouter><App/></HashRouter>)
const click = async (label:string)=> {
  const button = await screen.findByRole('button',{name:label})
  await waitFor(()=>expect(button.hasAttribute('disabled')).toBe(false))
  fireEvent.click(button)
}
it('浏览器不注册，主动导出日历，含保单名和发薪日，不含备注和保费',async()=>{
  vi.mocked(canNotify).mockReturnValue(false)
  vi.mocked(exportTextFile).mockResolvedValue('download')
  await db.insuranceReminders.put({id:'x',name:'医疗险',renewalMonthDay:'01-05',annualPremiumFen:789456,note:'私密'})
  start()
  await click('导出日历提醒')
  await screen.findByText(/已下载日历文件/)
  expect(screen.queryByText('开启本机通知')).toBeNull()
  expect(syncReminders).not.toHaveBeenCalled()
  const [name,file] = vi.mocked(exportTextFile).mock.calls[0]!
  expect(name).toBe('hamster-plan.ics')
  expect(file).toContain('医疗险')
  expect(file).toContain('发薪日')
  expect(file).not.toMatch(/私密|789456/)
})
it('许可拒绝不记开启，手动开启一次，增保或改发薪日不再申请，关闭后不再补排',async()=>{
  start()
  await screen.findByText('开启本机通知')
  expect(syncReminders).not.toHaveBeenCalled()
  vi.mocked(syncReminders).mockRejectedValueOnce(new Error('权限被拒绝'))
  await click('开启本机通知')
  await screen.findByText('权限被拒绝')
  expect((await db.userSettings.get('default'))?.notificationsEnabled).toBeFalsy()
  await click('开启本机通知')
  await screen.findByText('关闭本机通知')
  expect(syncReminders).toHaveBeenCalledTimes(2)
  expect(syncReminders).toHaveBeenLastCalledWith(10,[],true)
  const row = {id:'x',name:'医疗险',renewalMonthDay:'01-05'}
  await db.insuranceReminders.put(row)
  await waitFor(()=>expect(syncReminders).toHaveBeenLastCalledWith(10,[row],false))
  await db.userSettings.update('default',{paydayOfMonth:15})
  await waitFor(()=>expect(syncReminders).toHaveBeenLastCalledWith(15,[row],false))
  await click('关闭本机通知')
  await screen.findByText('开启本机通知')
  await db.insuranceReminders.delete('x')
  await screen.findByText('暂无续保记录')
  expect(cancelReminders).toHaveBeenCalledTimes(1)
  expect(syncReminders).toHaveBeenCalledTimes(4)
})
it('重新启动已开启提醒的设备静默补排',async()=>{
  await db.userSettings.update('default',{notificationsEnabled:true})
  start()
  await waitFor(()=>expect(syncReminders).toHaveBeenCalledWith(10,[],false))
})
