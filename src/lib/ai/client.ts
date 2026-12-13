import { z } from 'zod'
import type { UserSettings } from '../db/schema'
import { request } from '../net/http'

export type AIConfig = Pick<UserSettings,'aiBaseUrl' | 'aiApiKey' | 'aiVisionModel' | 'aiAdvisorModel'>
export const providers = ['硅基流动', '百炼', 'DeepSeek', 'OpenRouter', '自定义'] as const
export type Provider = typeof providers[number]
const defaults: Record<Provider, [string, string, string]> = {
  硅基流动: ['https://api.siliconflow.cn/v1', 'Qwen/Qwen2.5-VL-72B-Instruct', 'deepseek-ai/DeepSeek-V3'],
  百炼: ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen-vl-max', 'qwen-plus'],
  DeepSeek: ['https://api.deepseek.com/v1', '', 'deepseek-chat'],
  OpenRouter: ['https://openrouter.ai/api/v1', 'google/gemini-2.5-flash', 'google/gemini-2.5-pro'],
  自定义: ['', '', ''],
}
export function configFor(provider: Provider): AIConfig {
  const [aiBaseUrl,aiVisionModel,aiAdvisorModel] = defaults[provider]
  return {aiBaseUrl,aiVisionModel,aiAdvisorModel,aiApiKey:''}
}
export function providerFor(url: string) {
  return providers.find(p => defaults[p][0] === url.trim().replace(/\/+$/, '')) ?? '自定义'
}
export function endpoint(input: string) {
  let url: URL | undefined
  try { url = new URL(input) } catch { /* 在下方统一提示 */ }
  if (!url || url.protocol !== 'https:' || url.username || url.password || /[?#]/.test(input)) {
    throw new Error('请填写 HTTPS 服务地址，不要包含密钥、参数或锚点。')
  }
  return url.href.replace(/\/+$/, '').replace(/\/chat\/completions$/, '')
}
export function cleanConfig(input: AIConfig): AIConfig {
  const aiBaseUrl = endpoint(input.aiBaseUrl)
  const aiApiKey = input.aiApiKey.trim()
  if (/\s/.test(aiApiKey)) throw new Error('密钥中不能有空格或换行。')
  const aiVisionModel = providerFor(aiBaseUrl) === 'DeepSeek' ? '' : input.aiVisionModel.trim()
  const aiAdvisorModel = input.aiAdvisorModel.trim()
  if (!aiVisionModel && !aiAdvisorModel) throw new Error('请填写一个可用的模型名称。')
  return {aiBaseUrl,aiApiKey,aiVisionModel,aiAdvisorModel}
}
const envelope = z.object({
  choices: z.array(z.object({message:z.object({content:z.string().trim().min(1)})})).min(1),
})
type Message = {role:'system' | 'user'; content:string | ({type:'text';text:string} | {type:'image_url';image_url:{url:string}})[]}

async function chat(input: AIConfig, model: string, messages: Message[]) {
  const config = cleanConfig(input)
  if (!config.aiApiKey) throw new Error('请先填写 API 密钥。')
  if (!model.trim()) throw new Error('请先填写模型名称。')
  let response
  try {
    response = await request({
      url:config.aiBaseUrl + '/chat/completions', method:'POST', timeoutMs:45000, rejectRedirects:true,
      headers:{'Content-Type':'application/json', Authorization:'Bearer ' + config.aiApiKey},
      body: JSON.stringify({model:model.trim(), messages, stream:false}),
    })
  } catch (error) {
    const reason = error instanceof Error ? error.message : ''
    if (reason === '请求超时') throw new Error('等待超过 45 秒，连接超时。请稍后重试。')
    if (/^HTTP (401|403)$/.test(reason)) throw new Error('请检查服务商、密钥和模型权限。')
    if (reason === 'HTTP 429') throw new Error('调用次数或余额受限，请检查服务商账户。')
    if (/^HTTP (400|404|422)$/.test(reason)) throw new Error('请核对服务地址、模型名称和模型能力。')
    throw new Error('暂时连不上 AI 服务，请检查网络和服务地址。仍可手动记账。')
  }
  let data = response.data
  if (typeof data === 'string') {
    try { data = JSON.parse(data) } catch { throw new Error('服务返回格式异常，请检查服务地址。') }
  }
  const parsed = envelope.safeParse(data)
  if (!parsed.success) throw new Error('模型未返回有效内容，请检查模型或重试。')
  return {content:parsed.data.choices[0]!.message.content, dataAsof:response.dataAsof}
}

export async function testConnection(input: AIConfig) {
  const cfg = cleanConfig(input)
  return (await chat(cfg,cfg.aiVisionModel || cfg.aiAdvisorModel,[{ role:'user',content:'仅回复 OK' }])).dataAsof
}

export async function askJson<T>(input:AIConfig, model:string, system:string, content:Message['content'], schema:z.ZodType<T>) {
  const result = await chat(input,model,[
    {role:'system',content:system + '\n只输出合法 JSON，不含代码块、解释或其他文本。'},
    {role:'user',content},
  ])
  const text = result.content.replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i,'$1')
  const invalid = '返回的内容无法核对，请重试或改用手动填写。'
  let value: unknown
  try { value = JSON.parse(text) } catch { throw new Error(invalid) }
  const checked = schema.safeParse(value)
  if (!checked.success) throw new Error(invalid)
  return {dataAsof:result.dataAsof, data:checked.data}
}
