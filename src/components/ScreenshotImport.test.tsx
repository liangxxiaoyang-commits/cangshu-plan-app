// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { HashRouter } from 'react-router-dom'
import { App } from '@/App'
import { db } from '@/lib/db/schema'
import { hashPin } from '@/lib/pin'
import './RecordPage'
import './Settings'

const item = {name:'余额宝',amount: '25.43',categoryKey:'cash',currency:'CNY',confidence:'high'}
const send = vi.fn()
const draw = vi.fn()
const asJpeg = vi.fn(()=> 'data:image/jpeg;base64,YWJj')
const reply = (items:unknown[])=>new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({items})}}]}))

beforeEach(async()=>{
  location.hash = '#/record'
  vi.stubGlobal('crypto',webcrypto)
  vi.stubGlobal('fetch',send)
  send.mockReset()
  vi.stubGlobal('Image',class {
    naturalWidth = 2560
    naturalHeight = 4800
    async decode() {}
  })
  Object.defineProperties(URL,{
    createObjectURL:{configurable:true,value:vi.fn(()=> 'blob:test')},
    revokeObjectURL:{configurable:true,value:vi.fn()},
  })
  Object.assign(HTMLDialogElement.prototype,{
    showModal(this:HTMLDialogElement){this.open=true},
    close(this:HTMLDialogElement){this.open=false},
  })
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({drawImage:draw,fillRect:vi.fn()} as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype,'toDataURL').mockImplementation(asJpeg)
  await db.open()
})
afterEach(async()=>{
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  await db.delete()
})

function start() {render(<HashRouter><App/></HashRouter>)}
function pick(input:HTMLElement) {
  fireEvent.change(input,{target:{files:[new File(['local screenshot'],'holding.png',{type:'image/png'})]}})
}
function enter(label:string,value:string) {fireEvent.change(screen.getByLabelText(label),{target:{value}})}

it('首次配置不离开表单，选图不发请求，先核对再导入且不保存或覆盖手填值',async()=>{
  start()
  await screen.findByLabelText('黄金市值')
  enter('黄金市值','800')
  fireEvent.click(screen.getByText('截图导入'))
  enter('API 密钥','test-only')
  fireEvent.click(screen.getByText('保存并继续选图'))
  await screen.findByText('从相册选择')
  pick(screen.getByLabelText('持仓截图文件'))
  const recognize = await screen.findByText(/发送并识别（1 张）/)
  expect(asJpeg).toHaveBeenCalledWith('image/jpeg',0.8)
  expect(draw).toHaveBeenCalledWith(expect.anything(),0,0,1280,2400)
  expect(send).not.toHaveBeenCalled()
  send.mockResolvedValueOnce(reply([item,{...item,name:'黄金'},{...item,name:'未知持仓',amount:null,confidence:'low'}]))
  fireEvent.click(recognize)
  await screen.findByText('核对持仓')
  expect(send).toHaveBeenCalledTimes(1)
  expect(screen.getByText('可能已录入')).toBeTruthy()
  expect(screen.getByText('请补填金额')).toBeTruthy()
  const modal = within(screen.getByRole('dialog'))
  fireEvent.change(modal.getAllByLabelText('持有金额')[0]!,{target:{value:'10.20'}})
  fireEvent.click(modal.getByText('确认导入 1 项'))
  expect((screen.getByLabelText('余额宝市值') as HTMLInputElement).value).toBe('10.20')
  expect((screen.getByLabelText('黄金市值') as HTMLInputElement).value).toBe('800')
  expect(screen.queryByLabelText('未知持仓市值')).toBeNull()
  expect(await db.monthlySnapshots.count()).toBe(0)
  expect(await db.recommendations.count()).toBe(0)
  fireEvent.click(screen.getByText('保存快照并生成清单'))
  await screen.findByText(/总资产/,{selector:'h1'})
  expect((await db.monthlySnapshots.toArray())[0]?.totalValueFen).toBe(81020)
},15000)

it('设置可换服务商或自定义地址，旧密钥不沿用，测试不自动保存',async()=>{
  location.hash='#/settings'
  await db.userSettings.update('default',{aiApiKey:'original'})
  start()
  fireEvent.click(await screen.findByText('AI 服务'))
  enter('服务商','百炼')
  expect((screen.getByLabelText('API 密钥') as HTMLInputElement).value).toBe('')
  enter('API 密钥','temp')
  enter('服务地址（Base URL）','https://example.org/v1')
  expect((screen.getByLabelText('API 密钥') as HTMLInputElement).value).toBe('')
  enter('API 密钥','second')
  send.mockResolvedValueOnce(reply([]))
  fireEvent.click(screen.getByText('测试连通性'))
  await screen.findByText(/已连通/)
  expect(send.mock.calls[0]![0]).toBe('https://example.org/v1/chat/completions')
  expect((await db.userSettings.get('default'))?.aiApiKey).toBe('original')
  fireEvent.click(screen.getByText('保存 AI 设置'))
  await screen.findByText(/已保存在本机/)
  expect((await db.userSettings.get('default'))?.aiApiKey).toBe('second')
},10000)

it('系统相册触发锁屏后保留手填和选图，解锁前无明细和发送，失败可取消',async()=>{
  await db.userSettings.update('default',{pinHash:await hashPin('0134'),aiApiKey:'test-only'})
  start()
  async function unlock(){
    await screen.findByLabelText('输入 PIN')
    enter('输入 PIN','0134')
    fireEvent.click(screen.getByText('解锁',{selector:'button'}))
    await screen.findByLabelText('黄金市值',{}, {timeout:5000})
  }
  await unlock()
  enter('黄金市值','450')
  fireEvent.click(screen.getByText('截图导入'))
  const input = screen.getByLabelText('持仓截图文件')
  fireEvent(window,new Event('pagehide'))
  await screen.findByLabelText('输入 PIN')
  expect(screen.queryByLabelText('黄金市值')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
  pick(input)
  await unlock()
  expect(send).not.toHaveBeenCalled()
  send.mockRejectedValueOnce(new Error('network'))
  fireEvent.click(await screen.findByText(/发送并识别（1 张）/))
  await waitFor(()=>expect(screen.getByText(/重新发送并识别/)).toBeTruthy())
  fireEvent.click(screen.getByLabelText('关闭截图导入'))
  expect((screen.getByLabelText('黄金市值') as HTMLInputElement).value).toBe('450')
  expect(await db.monthlySnapshots.count()).toBe(0)
},18000)
