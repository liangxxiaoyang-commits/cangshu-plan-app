import { useContext, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Sparkles } from 'lucide-react'
import { db, type AiAdviceLog } from '@/lib/db/schema'
import { localDate } from '@/lib/db/months'
import { advise, parseReport, readReview } from '@/lib/ai/advise'
import { Privacy } from './Privacy'

const priorities = {high:'优先核对',medium:'留意',low:'可稍后看'}
const stamp = (date:string)=>new Date(date).toLocaleString('zh-CN',{hour12:false})

function Report({log}:{log:AiAdviceLog}) {
  const result = parseReport(log.payloadJson)
  if (!result) return <p>这份记录格式异常，请选择其他复盘。</p>
  return <>
    <div>
      <p className="hint">{log.monthKey} · AI 健康分 {result.healthScore} / 100</p>
      <h2>{result.headline}</h2>
    </div>
    <p>{result.defaultStance}</p>
    {result.riskAlerts.length>0 && <div className="rounded-xl bg-amber-50 p-3">
      <b>需要留意</b>
      {result.riskAlerts.map((text,i)=><p key={i}>{text}</p>)}
    </div>}
    {result.actionChecklist.map((item,i)=><article key={i} className="grid gap-2 border-t border-stone-200 pt-3">
      <div><span className="version">{priorities[item.priority]}</span> <b>{item.title}</b></div>
      <p>{item.rationale}</p>
      <p><b>反方观点</b>　{item.counterArgument}</p>
      <p><b>失效条件</b>　{item.invalidationCondition}</p>
    </article>)}
    <p>{result.mindsetNote}</p>
    <p className="hint">{log.model} · 持仓记录于 {stamp(log.dataAsof)}<br/>{result.disclaimer}</p>
  </>
}

export default function Advisor() {
  const hidden = useContext(Privacy)
  const month = localDate().slice(0,7)
  const data = useLiveQuery(()=>readReview(db,month),[month])
  const logs = useLiveQuery(()=>db.aiAdviceLogs.orderBy('createdAt').reverse().toArray())
  const [selected,setSelected] = useState('')
  const [consent,setConsent] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const log = logs?.find(l=>l.id===selected) ?? logs?.[0]
  const ready = data?.config.aiApiKey && data.config.aiAdvisorModel
  async function generate() {
    if (busy || !data || hidden) return
    setError('')
    setBusy(true)
    try {
      const result = await advise(db,data,!!consent && consent===data.expenses)
      setSelected(result.id)
    } catch (e) {
      const reason = e instanceof Error ? e.message : ''
      setError(reason.includes('手动填写') ? '复盘内容不完整或格式有误，未保存。可稍后重试。'
        : reason || '本次复盘未完成，请稍后重试。')
    } finally {
      setConsent('')
      setBusy(false)
    }
  }
  if (hidden) return <p className="paper panel">点击顶部眼睛显示金额后，即可查看 AI 复盘。</p>
  return <div className="plan-stack wrap-anywhere">
    <div className="settings-heading"><h1>AI 顾问</h1><Link className="backup-link" to="/settings?tab=ai">管理 AI 服务</Link></div>
    <section className="paper panel fields">
      <h2><Sparkles size={19}/>本月配置复盘</h2>
      {data===undefined ? <p>正在读取本月记录…</p> : !data ? <>
        <p>先记下本月持仓，就能查看哪些地方值得留意。</p>
        <Link className="primary-action" to="/record">记录本月持仓</Link>
      </> : !ready ? <>
        <p>本月持仓已记录。填好 API 密钥和复盘模型，就可以生成报告。</p>
        <Link className="primary-action" to="/settings?tab=ai">设置 AI 服务</Link>
      </> : <>
        <div>
          <p>将发送资产分类金额与占比、目标与偏离、应急金、本月清单和执行情况、最近三期收益及监控行情。</p>
          <p className="hint">接收方为 {data.config.aiBaseUrl} · {data.config.aiAdvisorModel}。不含持仓名称和平台。复盘不会改动持仓或配置。</p>
        </div>
        {data.expenses && <div>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" className="!size-5 !mt-0" disabled={busy} checked={consent===data.expenses}
              onChange={e=>setConsent(e.target.checked ? data.expenses : '')}/>本次附上大额支出备注
          </label>
          {consent===data.expenses && <p className="hint">{data.expenses}</p>}
        </div>}
        <button className="primary-action" disabled={busy} onClick={generate}>{busy?'正在复盘，最多等待 45 秒…':'发送摘要并生成复盘'}</button>
        {error && <p role="alert">{error}</p>}
      </>}
      <Link className="text-button flex items-center justify-center" to="/record" state={{openImport:true}}>截图导入</Link>
    </section>
    {log && <section className="paper panel fields leading-relaxed" aria-live="polite">
      <label>本机复盘记录
        <select value={log.id} onChange={e=>setSelected(e.target.value)}>
          {logs?.map(l=><option key={l.id} value={l.id}>{stamp(l.createdAt)} · {l.headline}</option>)}
        </select>
      </label>
      {log.monthKey===month && data && log.dataAsof!==data.payload.dataAsof &&
        <p className="hint">持仓已更新，这份复盘使用的是之前的记录。</p>}
      <Report log={log}/>
    </section>}
  </div>
}
