import { useContext, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { db, type QdiiWatchItem } from '@/lib/db/schema'
import { toDecimal } from '@/lib/finance/overview'
import { refreshQuotes, updateLimit } from '@/lib/market/qdii-fetcher'
import { stamp, useQuotes } from './QuoteAlerts'
import { Money, Privacy } from './Privacy'

function Limit({item}:{item:QdiiWatchItem}) {
  const hidden = useContext(Privacy)
  const [editing,setEditing] = useState(false)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  if (hidden) return <p className="hint">场外限购已隐藏</p>
  const fen = item.purchaseLimitFen
  async function save(value:string) {
    setError('')
    setBusy(true)
    try {
      await updateLimit(db,item.code,value)
      setEditing(false)
    } catch {
      setError('未保存。请填写非负金额，最多两位小数。')
    } finally { setBusy(false) }
  }
  if (editing) return <form className="fields limit-form" onSubmit={e=>{
    e.preventDefault()
    void save(String(new FormData(e.currentTarget).get('limit') ?? ''))
  }}>
    <label>场外联接每日限购（元）
      <input name="limit" inputMode="decimal" autoFocus defaultValue={fen == null ? '' : toDecimal(fen)} placeholder="例如 100"/>
    </label>
    <p className="hint">按销售平台的公告填写。填 0 表示暂停申购，留空可清除。</p>
    {error && <p role="alert">{error}</p>}
    <div className="field-pair"><button type="button" className="text-button" disabled={busy} onClick={()=>setEditing(false)}>取消</button>
      <button className="save-small" disabled={busy}>保存限购</button></div>
  </form>
  return <div className="limit-row">
    <span>场外限购 · {fen == null ? item.purchaseLimit || '未记录' : fen===0 ? '暂停申购' : <>¥<Money fen={fen}/> / 天</>}
      {item.limitUpdatedAt && <small>手记于 {stamp(item.limitUpdatedAt)}</small>}
    </span>
    <button className="text-button" aria-label={item.name+'编辑限购'} onClick={()=>{setEditing(true);setError('')}}>
      {fen==null && !item.purchaseLimit ? '记限购' : '修改'}</button>
  </div>
}

export function QuoteList() {
  const rows = useQuotes()
  const [loading,setLoading] = useState(false)
  const [feedback,setFeedback] = useState('')
  async function refresh() {
    setLoading(true)
    setFeedback('')
    try {
      const {total,updated} = await refreshQuotes(db)
      setFeedback(updated===0 ? '未取得有效行情，已保留原记录。请稍后再刷新。'
        : updated===total ? '已核对全部行情。' : '已核对 '+updated+' 只，其余未取得有效行情，保留原记录。')
    } catch { setFeedback('无法读取本机记录，请稍后重试。') }
    finally { setLoading(false) }
  }
  return <section className="paper panel quote-list">
    <div className="section-head">
      <h2>场内溢价</h2><button className="refresh-quotes" disabled={!rows?.length || loading} onClick={refresh}>
        <RefreshCw size={15}/>{loading?'更新中…':'刷新行情'}</button>
    </div>
    <p className="hint">溢价表示交易价比参考净值高。达到 3% 时，总览会提醒你核对价格。</p>
    {feedback && <p className="quote-feedback" role="status">{feedback}</p>}
    {!rows ? <p>正在读取行情…</p> : !rows.length ? <p className="hint">暂无监控记录。</p> : rows.map(item=>{
      const bp = item.premiumBp
      return <article key={item.code} className="quote-item">
        <div className="quote-top">
          <h3>{item.name}</h3>
          <strong data-state={item.status}>{bp == null ? '待刷新' :
            bp === 0 ? '平价' : (bp>0?'溢价 ':'折价 ')+(Math.abs(bp)/100).toFixed(2)+'%'}</strong>
        </div>
        <p className="quote-time">{item.code}{item.dataAsof && ' · '+stamp(item.dataAsof)}
          {item.status==='stale' && <span> · 已失效，暂停提醒</span>}</p>
        <Limit item={item}/>
      </article>
    })}
    <p className="hint">来源为东方财富。仅在点刷新时查询公开代码，行情超过 72 小时失效。场外限购由你手动记录。</p>
  </section>
}
