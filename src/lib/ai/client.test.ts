import { afterEach, expect, it, vi } from 'vitest'
import { configFor, endpoint, testConnection } from './client'
import { compressScreenshots, parseScreenshots } from './parse-screenshot'

const config = { ...configFor('百炼'), aiApiKey: 'test-only' }
const image = 'data:image/jpeg;base64,YWJj'
const item = { name: '黄金', categoryKey: 'gold', currency: 'CNY', amount: '100.01', confidence: 'high' }
const response = (content: string) => new Response(JSON.stringify({choices:[{message:{content}}]}))
function mockSend(content: string) {
  const send = vi.fn(async (_url: string, _init: RequestInit) => response(content))
  vi.stubGlobal('fetch',send)
  return send
}
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers() })

it('按预设填入模型，切换不会带走旧密钥，拒绝明文、网址凭据和参数', () => {
  expect(configFor('硅基流动').aiApiKey).toBe('')
  expect(configFor('DeepSeek').aiVisionModel).toBe('')
  expect(configFor('OpenRouter').aiBaseUrl).toContain('openrouter.ai')
  expect(endpoint(' https://example.org/v1/ ')).toBe('https://example.org/v1')
  for (const bad of ['http://example.org', 'https://user:secret@example.org/', 'https://example.org/?key=x', 'file:///tmp', '']) {
    expect(() => endpoint(bad)).toThrow()
  }
})

it('测试仅发送固定短消息，不携带设置、持仓或截图', async () => {
  const send = mockSend('OK')
  const local = {...config,monthlyBudgetFen:123456,upcomingExpensesNote:'买房'}
  await testConnection(local)
  const [url,init] = send.mock.calls[0]!
  expect(url).toBe(config.aiBaseUrl+'/chat/completions')
  expect(init.redirect).toBe('error')
  expect(init.headers).toMatchObject({Authorization:'Bearer test-only'})
  expect(init.body).not.toMatch(/123456|买房|image_url|test-only/)
  await testConnection({...configFor('DeepSeek'),aiApiKey:'a'})
  expect(JSON.parse(String(send.mock.calls[1]![1].body)).model).toBeTruthy()
})

it('一次发送 1–3 张截图，解析 Markdown JSON、保留原币并让模糊金额留空', async () => {
  const send = mockSend('```json\n'+JSON.stringify({items:[item,{...item,amount:null,confidence:'low',note:'被遮挡'}]})+'\n```')
  const result = await parseScreenshots(config,[image,image,image])
  expect(result.dataAsof).toBeTruthy()
  expect(result.items[0]).toMatchObject({amount:'100.01',currency:'CNY'})
  expect(result.items[1]).toMatchObject({amount:'',confidence:'low'})
  const body = JSON.parse(String(send.mock.calls[0]![1].body))
  expect(body.model).toBe(config.aiVisionModel)
  expect(body.messages[1].content.filter((p:{type:string})=>p.type==='image_url')).toHaveLength(3)
  expect(send).toHaveBeenCalledTimes(1)
})

it('无密钥、无视觉模型、异常图片在发送前拦截', async () => {
  const send = mockSend('OK')
  for (const urls of [[],[image,image,image,image],['https://example.org/pic']]) {
    await expect(parseScreenshots(config,urls)).rejects.toThrow()
  }
  await expect(parseScreenshots({...config,aiApiKey:''},[image])).rejects.toThrow('密钥')
  await expect(parseScreenshots({...config,aiVisionModel:''},[image])).rejects.toThrow('识图')
  await expect(compressScreenshots([])).rejects.toThrow()
  await expect(compressScreenshots([new File(['x'],'a.svg',{type:'image/svg+xml'})])).rejects.toThrow()
  expect(send).not.toHaveBeenCalled()
})

it('忽略服务端错误详情，不泄露密钥，超时不重复扣费', async () => {
  vi.useFakeTimers()
  const send = vi.fn().mockResolvedValueOnce(new Response('test-only',{status:401})).mockReturnValueOnce(new Promise(()=>{}))
  vi.stubGlobal('fetch',send)
  await expect(testConnection(config)).rejects.toThrow('密钥')
  const done = expect(parseScreenshots(config,[image])).rejects.toThrow('超时')
  await vi.advanceTimersByTimeAsync(45000)
  await done
  expect(send).toHaveBeenCalledTimes(2)
})

it('不接受额外指令、错误枚举、非法精度或损坏 JSON', async () => {
  for (const bad of [{...item,amount:'0.001'},{...item,currency:'EUR'},{...item,amount:-1},{...item,action:'BUY'},{...item,categoryKey:'stock'}]) {
    mockSend(JSON.stringify({items:[bad]}))
    await expect(parseScreenshots(config,[image])).rejects.toThrow('核对')
  }
  mockSend('not json')
  await expect(parseScreenshots(config,[image])).rejects.toThrow('核对')
  mockSend('{"items":[]}')
  await expect(parseScreenshots(config,[image])).rejects.toThrow('持仓')
})
