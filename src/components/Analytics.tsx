import { useContext, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { ChartNoAxesCombined, Download } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db } from '@/lib/db/schema'
import { localDate } from '@/lib/db/months'
import { buildHistory, decimal, historyCsv, type HistoryRow } from '@/lib/finance/history'
import { exportTextFile } from '@/lib/backup/files'
import { Money, Privacy } from './Privacy'
import { categories } from './categories'
import './analytics.css'

function amount(fen:number|null) {
  return fen===null ? '—' : <Money fen={fen}/>
}
function percent(bp:number|null) {
  return bp===null ? '—' : decimal(bp)+'%'
}

function Trend({rows}:{rows:HistoryRow[]}) {
  const [composition,setComposition] = useState(false)
  const last = rows.at(-1)!
  const legend = composition ? categories : [
    {key:'total',label:'总资产',color:'#27765c'},
    {key:'cost',label:'累计本金',color:'#c68224'},
  ]
  // 缺月插入断点，图上不跨缺口推断连续表现。
  const points = rows.flatMap(r=>r.gap ? [{month:''},r] : [r])
  const axes = <>
    <CartesianGrid vertical={false} stroke="#ede9df"/>
    <XAxis dataKey="month" tickLine={false} axisLine={false} minTickGap={10}
      tickFormatter={v=>String(v).slice(2).replace('-','/')}/>
    <YAxis width={51} tickLine={false} axisLine={false}
      domain={composition ? [0,10000] : ['auto','auto']}
      tickFormatter={v=>composition ? v/100+'%' : (v/100).toLocaleString('zh-CN',{notation:'compact'})}/>
    <Tooltip formatter={v=>composition ? percent(Number(v)) : '¥'+decimal(Number(v))}
      wrapperStyle={{fontSize:12}} contentStyle={{borderRadius:12}}/>
  </>
  return <section className="paper panel trend">
    <div className="segments">
      <button aria-pressed={!composition} onClick={()=>setComposition(false)}>资产与本金</button>
      <button aria-pressed={composition} onClick={()=>setComposition(true)}>持仓占比</button>
    </div>
    <div className="trend-key">{legend.map(c=><span key={c.key}><i style={{background:c.color}}/>{c.label}</span>)}</div>
    {rows.length===1 ? <div className="one-month">
      {composition ? categories.map(c=><div key={c.key}><span>{c.label}</span>
        <progress aria-label={c.label} style={{accentColor:c.color}} max={10000} value={last[c.key]}/>
        {percent(last[c.key])}</div>) : <p>已记录首月资产。再记一个月，就能对比资产和本金的变化。</p>}
    </div> :
      <ResponsiveContainer width="100%" height={192} minWidth={0} initialDimension={{width:290,height:192}}>
        {composition ?
          <AreaChart data={points} margin={{top:6,right:12,bottom:0,left:-4}}>
            {axes}
            {categories.map(c=><Area key={c.key} name={c.label} dataKey={c.key} stackId="allocation"
              stroke={c.color} fill={c.color} fillOpacity={0.85} isAnimationActive={false}/>)}
          </AreaChart> :
          <LineChart data={points} margin={{top:6,right:12,bottom:0,left:-4}}>
            {axes}
            {legend.map(c=><Line key={c.key} dataKey={c.key} name={c.label} stroke={c.color} strokeWidth={2.5}
              strokeDasharray={c.key==='cost'?'5 4':undefined} dot={{r:3}} isAnimationActive={false}/>)}
          </LineChart>}
      </ResponsiveContainer>}
    {!composition && <p className="hint">本金从首月市值起算，之后只加实际净流入。漏月或未填净流入时，累计本金停止显示。</p>}
  </section>
}

function History({rows}:{rows:HistoryRow[]}) {
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  async function download() {
    setBusy(true)
    try {
      const action = await exportTextFile('hamster-plan-'+localDate()+'.csv',historyCsv(rows))
      setNotice(action==='share' ? '已调起系统分享。' : '已发起 CSV 下载。')
    } catch (e) { setNotice(e instanceof Error && e.name==='AbortError' ? '已取消分享。' : '导出失败，请重试。') }
    finally { setBusy(false) }
  }
  const last = rows.at(-1)!
  return <>
    <section className="paper panel review-summary">
      <div className="section-head"><h2>{last.month} 总资产（元）</h2><span className="version">共 {rows.length} 个月</span></div>
      <strong>{amount(last.total)}</strong>
      <div className="review-metrics">
        <span>净流入<b>{amount(last.flow)}</b></span>
        <span>市场盈亏<b>{amount(last.profit)}</b></span>
        <span>月收益率<b>{percent(last.rate)}</b></span>
      </div>
      {last.gap ? <p>上月缺少快照，本月无法区分存入和收益。</p> :
        rows.length>1 && last.flow===null && <p>该月净流入未填，暂不计算盈亏。{last.month===localDate().slice(0,7) && <Link to="/record">去补填</Link>}</p>}
    </section>
    <Trend rows={rows}/>
    <section className="paper panel review-detail">
      <div className="section-head"><h2>月度明细</h2>
        <button disabled={busy} className="text-button" onClick={download}><Download size={16}/>导出 CSV</button>
      </div>
      {notice && <p role="status">{notice}</p>}
      <table aria-label="月度明细">
        <thead><tr><th>月份</th><th>净流入<br/>市场盈亏</th><th>收益率<br/>打卡率</th></tr></thead>
        <tbody>{[...rows].reverse().map(r=><tr key={r.month}>
          <th scope="row">{r.month}<small>{r.count ? '已执行 '+r.confirmed+'/'+r.count : '无清单项'}</small></th>
          <td>{amount(r.flow)}<div>{amount(r.profit)}</div></td>
          <td>{percent(r.rate)}<div>{percent(r.completion)}</div></td>
        </tr>)}</tbody>
      </table>
      <p className="hint">金额单位为元。“—”表示缺少数据或不适用。打卡率按已执行项占可执行项计算，跳过不算执行。导出的 CSV 含资产明细，请妥善保管。</p>
      <details><summary>收益是怎么算的？</summary>
        <p className="hint">市场盈亏等于本月市值减上月市值，再减本月实际净流入。收益率用盈亏除以上月市值与一半净流入之和。首月没有对比，分母不为正时也不显示收益率。</p>
      </details>
    </section>
  </>
}

export default function Analytics() {
  const hidden = useContext(Privacy)
  const rows = useLiveQuery(async()=> hidden ? [] : db.transaction('r',db.monthlySnapshots,db.recommendations,async()=>
    buildHistory(await db.monthlySnapshots.where('monthKey').belowOrEqual(localDate().slice(0,7)).toArray(),await db.recommendations.toArray())
  ),[hidden])
  return <div className="plan-stack analytics">
    <h1>复盘</h1>
    {hidden ? <p className="paper panel">金额已隐藏。点击顶部眼睛查看复盘。</p> :
      !rows ? <p>正在读取记录…</p> : rows.length ? <History rows={rows}/> :
        <section className="paper section-intro">
          <ChartNoAxesCombined size={32}/><h2>先记录第一份持仓</h2>
          <p>从本月开始，看看资产变化中有多少是自己存下的，有多少来自市场。</p>
          <Link className="primary-action" to="/record">记一笔</Link>
        </section>}
  </div>
}
