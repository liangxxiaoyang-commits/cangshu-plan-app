// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { HashRouter } from 'react-router-dom'
import { db } from '@/lib/db/schema'
import { exportTextFile } from '@/lib/backup/files'
import { exportBackup } from '@/lib/backup/local'
import { App } from '@/App'
import './BackupPage'
import './Settings'

vi.mock('@/lib/backup/files',()=>({exportTextFile:vi.fn().mockResolvedValue('download')}))
const send = vi.fn()
const click = (name:string)=>fireEvent.click(screen.getByRole('button',{name}))
function select(json:string) {
  fireEvent.change(screen.getByLabelText('选择 JSON 备份'),{target:{files:[{name:'test.json',text:async()=>json}]}})
}
beforeEach(async()=>{
  await db.open()
  send.mockReset()
  vi.stubGlobal('fetch',send)
  location.hash='#/settings'
  render(<HashRouter><App/></HashRouter>)
  fireEvent.click(await screen.findByRole('link',{name:'备份与恢复'}))
  await screen.findByText('本地备份')
})
afterEach(async()=>{cleanup();vi.unstubAllGlobals();await db.delete()})

it('选择备份先校验，取消不写入，确认才替换，防窥不可导出',async()=>{
  const json = await exportBackup(db)
  await db.userSettings.update('default',{monthlyBudgetFen:100,aiApiKey:'secret'})
  click('导出备份文件')
  await screen.findByText(/已开始下载/)
  expect(exportTextFile).toHaveBeenCalledWith(expect.stringMatching(/^hamster-plan-backup-\d{8}\.json$/),expect.not.stringContaining('secret'))
  select('invalid')
  await screen.findByRole('alert')
  select(json)
  await screen.findByText('确认要恢复这份备份吗？')
  click('取消，保留本机数据')
  expect((await db.userSettings.get('default'))?.monthlyBudgetFen).toBe(100)
  select(json)
  await screen.findByText('确认要恢复这份备份吗？')
  click('确认覆盖并恢复')
  await screen.findByText(/已恢复本机记录/)
  expect(await db.userSettings.get('default')).toMatchObject({monthlyBudgetFen:500000,aiApiKey:'secret'})
  expect(send).not.toHaveBeenCalled()
  click('隐藏金额')
  await screen.findByText('请先显示金额再管理备份。')
  expect(screen.queryByText('导出备份文件')).toBeNull()
},12000)

it('设置凭证不联网，主动上传排除凭证，下载后先预览，支持清除本机密码',async()=>{
  fireEvent.click(screen.getByText(/坚果云备份（可选）/))
  fireEvent.change(screen.getByLabelText('账号'),{target:{value:'demo@example.org'}})
  fireEvent.change(screen.getByLabelText('应用密码'),{target:{value:'secret'}})
  click('保存连接设置')
  await screen.findByText('上传并覆盖云端备份')
  expect(send).not.toHaveBeenCalled()
  send.mockResolvedValueOnce(new Response('',{status:201}))
  click('上传并覆盖云端备份')
  await screen.findByText(/云端最新备份已更新/)
  const json = send.mock.calls[0]![1].body
  expect(json).not.toContain('secret')
  send.mockResolvedValueOnce(new Response(json))
  click('从云端恢复')
  await screen.findByText('确认要恢复这份备份吗？')
  expect(send).toHaveBeenCalledTimes(2)
  click('取消，保留本机数据')
  click('清除本机应用密码')
  await waitFor(async()=>expect((await db.userSettings.get('default'))?.webdavPassword).toBeUndefined())
},12000)
