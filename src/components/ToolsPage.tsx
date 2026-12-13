import { useContext, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarDays, RotateCcw } from 'lucide-react'
import { db, type UserSettings } from '@/lib/db/schema'
import { localDate } from '@/lib/db/months'
import { overview, parseHundredths } from '@/lib/finance/overview'
import { examplePortfolio } from '@/lib/finance/policy'
import { simulateDrop } from '@/lib/finance/stress-test'
import { monthlyPlan } from '@/lib/finance/lump-sum'
import { Privacy, Money } from './Privacy'
import { QuoteList } from './QuoteList'
import './tools.css'

const sliders = [
  ['global_equity','全球权益'], ['gold','黄金'], ['fixed_income','稳健固收'],
] as const
const initialDrop = {global_equity:3000, gold:0, fixed_income:0}

function Stress({settings}:{settings:UserSettings}) {
  const month = localDate().slice(0,7)
  const data = useLiveQuery(async()=>{
    const policy = await db.policyVersions.filter(p=>p.isActive).first()
    const snapshot = await db.monthlySnapshots.where('monthKey').belowOrEqual(month).last()
    return {snapshot,policy}
  },[month])
  const [drop,setDrop] = useState(initialDrop)
  if (!data?.policy) return <p>正在读取组合…</p>
  const {policy,snapshot} = data
  const result = overview(snapshot?.items ?? [],policy.targetsBp,settings)
  const actual = result.totalFen > 0
  const current = actual ? result.amounts : examplePortfolio(policy.targetsBp)
  const scenario = simulateDrop(current,drop)
  return <section className="paper panel stress-tool">
    <div className="section-head">
      <h2>如果市场下跌</h2>
      <button className="tool-reset" onClick={()=>setDrop(initialDrop)}><RotateCcw size={14}/>重置</button>
    </div>
    <p className="hint">{actual ? <>{snapshot?.monthKey} 持仓 · 共 ¥<Money fen={result.totalFen}/></> :
      '示例 · 暂无持仓，按当前目标比例模拟 10 万元'}</p>
    <div className="scenario-result" aria-live="polite">
      <span>组合模拟跌幅</span><strong>{(Math.abs(scenario.totalDrawdownBp)/100).toFixed(2)}%</strong>
      <p>减少 ¥<Money fen={Math.abs(scenario.totalImpactFen)}/> · 剩余 ¥<Money fen={scenario.remainingFen}/></p>
    </div>
    <p className="risk-line" data-over={-scenario.totalDrawdownBp > settings.riskMaxDrawdownBp}>
      {-scenario.totalDrawdownBp > settings.riskMaxDrawdownBp ? '超过' : '未超过'}你设置的回撤上限 {settings.riskMaxDrawdownBp/100}%
    </p>
    {sliders.map(([key,label])=><div className="drop-control" key={key}>
      <div><label htmlFor={key}>{label}</label><strong>下跌 {drop[key]/100}%</strong></div>
      <input type="range" id={key} min="0" max="10000" step="100" value={drop[key]}
        aria-valuetext={'下跌 '+drop[key]/100+'%'} onChange={e=>setDrop({...drop,[key]:e.target.valueAsNumber})}/>
    </div>)}
    <p className="hint">拖动滑块试算，应急现金保持不变。模拟不会改动你的持仓或配置。</p>
  </section>
}

function Installments({budget}:{budget:number}) {
  const [input,setInput] = useState('')
  const [months,setMonths] = useState(3)
  const [next,setNext] = useState(false)
  const today = new Date()
  const first = next ? new Date(today.getFullYear(),today.getMonth()+1,1) : today
  const start = localDate(first).slice(0,7)
  let rows:ReturnType<typeof monthlyPlan> = []
  let error=''
  try {
    if (input.trim()) {
      const fen = parseHundredths(input)
      if (!fen) error = '请填写大于 0 的金额。'
      else rows = monthlyPlan(fen,months,budget,start)
    }
  } catch { error = '金额过大或格式有误，请最多保留两位小数。' }
  return <section className="paper panel fields installment-tool">
    <h2><CalendarDays size={19}/>年终奖怎么分批投</h2>
    <p className="hint">填写这次额外拿到的钱，算一算每月在原计划上加多少。</p>
    <label>额外资金（元）<input value={input} onChange={e=>setInput(e.target.value)} inputMode="decimal" placeholder="例如 50000"/></label>
    {error && <p role="alert">{error}</p>}
    <div className="term-buttons" role="group" aria-label="分批月数">
      {[3,6,12].map(m=><button key={m} aria-pressed={m===months} onClick={()=>setMonths(m)}>{m} 个月</button>)}
    </div>
    <label>开始时间<select value={next?'next':'now'} onChange={e=>setNext(e.target.value==='next')}>
      <option value="now">从本月开始</option><option value="next">从下月开始</option></select></label>
    {rows.length>0 && <>
      <div className="scenario-result" aria-live="polite">
        <span>首月额外投入</span><strong>¥<Money fen={rows[0]!.extraFen}/></strong>
        <p>原计划每月 ¥<Money fen={budget}/>，首月合计 ¥<Money fen={rows[0]!.combinedFen}/></p>
      </div>
      <table aria-label="分批投入计划">
        <thead><tr><th>月份</th><th>额外（元）</th><th>合计（元）</th></tr></thead>
        <tbody>{rows.map(row=><tr key={row.month}>
          <td>{row.month}</td><td><Money fen={row.extraFen}/></td><td><Money fen={row.combinedFen}/></td>
        </tr>)}</tbody>
      </table>
    </>}
    <p className="hint">不能均分的零头放在首月。仅供试算，不会改动每月计划。</p>
  </section>
}

const tabs = ['溢价限购','模拟下跌','分批投入'] as const
export default function ToolsPage({settings}:{settings:UserSettings}) {
  const [tab,setTab] = useState<typeof tabs[number]>(tabs[0])
  const hidden = useContext(Privacy)
  return <div className="tools-page plan-stack">
    <h1>工具</h1>
    <div className="segments">{tabs.map(t=><button key={t} aria-pressed={t===tab} onClick={()=>setTab(t)}>{t}</button>)}</div>
    <div hidden={tab!==tabs[0]}><QuoteList/></div>
    {hidden ? tab!==tabs[0] && <p className="paper panel">已隐藏金额，点击顶部眼睛后即可试算。</p> :
      <>
        <div hidden={tab!==tabs[1]}><Stress settings={settings}/></div>
        <div hidden={tab!==tabs[2]}><Installments budget={settings.monthlyBudgetFen}/></div>
      </>}
  </div>
}
