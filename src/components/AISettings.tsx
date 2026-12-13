import { useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { db } from '@/lib/db/schema'
import { cleanConfig, configFor, providerFor, providers, testConnection, type AIConfig, type Provider } from '@/lib/ai/client'
import './ai.css'

export function AISettings({ settings, onReady }: {settings:AIConfig; onReady?: () => void}) {
  const [config,setConfig] = useState<AIConfig>(() => ({
    aiBaseUrl:settings.aiBaseUrl, aiApiKey:settings.aiApiKey,
    aiVisionModel:settings.aiVisionModel, aiAdvisorModel:settings.aiAdvisorModel,
  }))
  const [provider,setProvider] = useState(providerFor(config.aiBaseUrl))
  const [busy,setBusy] = useState('')
  const [error,setError] = useState('')
  const [message,setMessage] = useState('')
  const textOnly = providerFor(config.aiBaseUrl) === 'DeepSeek'
  const changed = (next: AIConfig) => {
    setConfig(next)
    setMessage('')
    setError('')
  }
  function choose(name:Provider) {
    setProvider(name)
    changed(configFor(name))
  }
  function changeUrl(aiBaseUrl:string) {
    changed({...config,aiBaseUrl,aiApiKey:''})
    setProvider(providerFor(aiBaseUrl))
  }
  async function run(action:'test'|'save') {
    if (busy) return
    setError('')
    setMessage('')
    setBusy(action)
    try {
      const clean = cleanConfig(config)
      if (onReady && (!clean.aiVisionModel || !clean.aiApiKey)) throw new Error('请选择支持识图的服务，并填写密钥和识图模型。')
      if (action === 'test') {
        await testConnection(clean)
        setMessage('已连通，模型已回复测试消息。')
      } else {
        const updated = await db.userSettings.update('default',{...clean,updatedAt:new Date().toISOString()})
        if (!updated) throw new Error()
        setConfig(clean)
        setMessage(clean.aiApiKey ? '已保存在本机。' : '已保存，当前未启用 AI。')
        onReady?.()
      }
    } catch (e) {
      setError(e instanceof Error && e.name === 'Error' && e.message ? e.message : '操作未完成，请重试。')
    } finally { setBusy('') }
  }
  return <section className={onReady ? 'fields ai-settings' : 'paper panel fields ai-settings'}>
    {!onReady && <h2><SlidersHorizontal size={18}/>AI 服务</h2>}
    <p className="hint">{onReady ? '选服务商，粘贴密钥即可。也可以关闭此窗口，直接手填。' : '手动记账无需开启 AI。预设已填好模型，可按需修改。'}</p>
    <fieldset disabled={!!busy} className="fields">
      <label>服务商<select value={provider} onChange={e=>choose(e.target.value as Provider)}>
        {providers.map(name=><option key={name} value={name} disabled={!!onReady && name==='DeepSeek'}>
          {name === '百炼' ? '阿里云百炼' : name === 'DeepSeek' ? 'DeepSeek（仅文字）' : name}
        </option>)}
      </select></label>
      {textOnly && <p className="preview">此预设只用于文字复盘。导入截图请选择硅基流动、百炼或支持识图的其他服务。</p>}
      {provider==='自定义' && <p className="hint">请先填写可信的服务地址和模型，再粘贴密钥。</p>}
      <label>API 密钥<input type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} value={config.aiApiKey}
        disabled={!config.aiBaseUrl} onChange={e=>changed({...config,aiApiKey:e.target.value})} placeholder="从服务商控制台复制 API Key"/></label>
      <p className="hint">密钥保存在本机，不随备份导出。换地址后需重新填写。</p>
      <details className="ai-options" open={provider==='自定义' || undefined}>
        <summary>{onReady ? '模型设置与连接测试（可选）' : '服务地址与模型'}</summary>
        <div className="fields">
          <label>服务地址（Base URL）<input type="url" value={config.aiBaseUrl} autoCapitalize="none" spellCheck={false}
            onChange={e=>changeUrl(e.target.value)} placeholder="https://…/v1"/></label>
          {!textOnly && <label>识图模型<input value={config.aiVisionModel} onChange={e=>changed({...config,aiVisionModel:e.target.value})}/></label>}
          <label>复盘模型<input value={config.aiAdvisorModel} onChange={e=>changed({...config,aiAdvisorModel:e.target.value})}/></label>
          {onReady && testControls()}
        </div>
      </details>
      {!onReady && testControls()}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status" className="ai-success">{message}</p>}
      <button className="primary-action" onClick={()=>void run('save')}>{busy==='save' ? '正在保存…' : onReady ? '保存并继续选图' : '保存 AI 设置'}</button>
    </fieldset>
  </section>

  function testControls() {
    return <>
      <p className="ai-destination">测试只向 <b>{config.aiBaseUrl || '所填地址'}</b> 发送一句测试消息，不含持仓，可能产生费用。</p>
      <button className="ai-secondary" onClick={()=>void run('test')}>{busy==='test' ? '连接中…' : '测试连通性'}</button>
    </>
  }
}
