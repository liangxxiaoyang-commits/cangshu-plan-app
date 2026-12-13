import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { TriangleAlert } from 'lucide-react'
import { db } from '@/lib/db/schema'
import { premiumStatus } from '@/lib/finance/premium'

export function stamp(value: string) {
  return new Date(value).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
}

export function useQuotes() {
  const quotes = useLiveQuery(()=>db.qdiiWatchItems.toArray())
  const [,setTick] = useState(0)
  const now = Date.now()
  const rows = (quotes ?? []).map(item=>({...item,status:premiumStatus(item,now)}))
  const expires = Math.min(...rows.filter(r=>r.status==='high' || r.status==='normal')
    .map(r=>Date.parse(r.dataAsof!) + 72*3600000 + 1))
  useEffect(()=>{
    const refresh = ()=>setTick(t=>t+1)
    const timer = Number.isFinite(expires) ? window.setTimeout(refresh,Math.max(0,expires-Date.now())) : undefined
    document.addEventListener('visibilitychange',refresh)
    return ()=>{ clearTimeout(timer); document.removeEventListener('visibilitychange',refresh) }
  },[expires])
  return quotes ? rows : undefined
}

export function QuoteAlerts() {
  const rows = useQuotes()
  if (!rows) return null
  const high = rows.filter(q=>q.status==='high')
  const stale = rows.filter(q=>q.status==='stale')
  return <>
    {high.length>0 && <aside className="premium-alert" role="alert">
      <h2><TriangleAlert size={18}/>场内溢价达到 3% 或以上</h2>
      {high.map(q=><p key={q.code}>{q.name} · 溢价 {(q.premiumBp! / 100).toFixed(2)}%
        <small>行情时间 {stamp(q.dataAsof!)}</small></p>)}
      <p>交易价高于参考净值。先核对最新价格，也可比较场外联接 A 类的费用和限购，再考虑是否分批投入。</p>
      <Link to="/tools">查看行情与限购 ›</Link>
    </aside>}
    {stale.length>0 && <div role="status" className="quote-stale"><Link to="/tools">
      {stale.length===1 ? stale[0]!.name : stale.length+' 只基金'} · QDII 行情已过期或不可用，相关提醒已暂停。去刷新 ›
    </Link></div>}
  </>
}
