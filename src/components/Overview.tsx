import { lazy, Suspense, useContext, useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarDays, ChevronDown, ShieldCheck } from 'lucide-react'
import { db, type UserSettings } from '@/lib/db/schema'
import { overview } from '@/lib/finance/overview'
import { Privacy, Money } from './Privacy'
import { HamsterArt } from './Hamster'
import { Checklist } from './Checklist'
import { QuoteAlerts } from './QuoteAlerts'
import { categories } from './categories'

const Ring = lazy(() => import('./AllocationRing'))

function monthKey() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
}

export function Overview({ settings }: { settings: UserSettings }) {
  const hidden = useContext(Privacy)
  const [month, setMonth] = useState(monthKey)
  useEffect(() => {
    const refresh = () => setMonth(monthKey())
    const timer = setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [])
  const data = useLiveQuery(async () => {
    const policy = await db.policyVersions.filter(p => p.isActive).first()
    const snapshot = await db.monthlySnapshots.where('monthKey').belowOrEqual(month).last()
    const record = snapshot?.monthKey === month && snapshot.recommendationId
      ? await db.recommendations.get(snapshot.recommendationId)
      : (await db.recommendations.where('monthKey').equals(month).sortBy('createdAt')).at(-1)
    const version = record && await db.policyVersions.get(record.policyVersionId)
    return { policy, snapshot, record, version }
  }, [month])
  if (!data?.policy) return null
  const { policy, snapshot, record, version } = data
  const result = overview(snapshot?.items ?? [], policy.targetsBp, settings)
  const actual = result.totalFen > 0
  const values = actual ? result.actualBp : policy.targetsBp
  return <>
    <section className="budget" aria-label="资产总览">
      <div className="budget-copy">
        <h1>{snapshot ? '总资产' : '本月计划投入'} <span>（元）</span></h1>
        <div className="amount"><Money fen={snapshot ? result.totalFen : settings.monthlyBudgetFen} /></div>
        <div className="payday"><CalendarDays size={15} />{snapshot ? snapshot.monthKey + ' 快照' : `每月 ${settings.paydayOfMonth} 日发薪`}</div>
      </div>
      <HamsterArt />
    </section>
    <section className="paper panel reserve">
      <div className="section-head">
        <h2><ShieldCheck size={19} />应急金</h2>
        <span>{snapshot ? result.months ?? '—' : '—'} / {settings.emergencyTargetMonth.toFixed(1)} 个月</span>
      </div>
      <progress value={result.fillBp} max={10000} aria-label="应急金水位" />
      <p className="hint">{!result.capFen ? '请先设置每月必要开支。' : snapshot
        ? <>已存 ¥<Money fen={result.amounts.cash} /> · 目标 ¥<Money fen={result.capFen} /></>
        : '记录首份持仓后，可查看应急金能支撑几个月。'}</p>
    </section>
    <QuoteAlerts />
    <Checklist record={record} version={version?.versionNumber} outdated={!!version && policy.id !== version.id} />
    <section className="paper targets" aria-label="资产配置">
      <div className="section-head"><h2>{actual ? '资产配置' : '目标配置'}</h2>
        <span className="version">方案 V{policy.versionNumber}</span>
      </div>
      <div className="allocation">
        <div className="allocation-ring" aria-hidden="true">
          <Suspense fallback={null}><Ring values={values} /></Suspense>
          <span>{actual ? '实际占比' : '目标占比'}</span>
        </div>
        <ul>{categories.map(({ key, color, label }) =>
          <li key={key}><i style={{ background: color }} />{label}<strong>{values[key] / 100}%</strong></li>)}</ul>
      </div>
      {!snapshot && <p className="hint">总资产待记录，图中为目标比例。</p>}
      {actual && <table className="breakdown">
        <thead><tr><th>类别</th><th>市值（元）</th><th>目标</th><th>偏离</th></tr></thead>
        <tbody>{categories.map(({ key, label }) => <tr key={key}>
          <td>{label}</td><td><Money fen={result.amounts[key]} /></td><td>{policy.targetsBp[key] / 100}%</td>
          <td>{result.driftBp[key] > 0 ? '+' : ''}{result.driftBp[key] / 100}%</td>
        </tr>)}</tbody>
      </table>}
      <details>
        <summary>查看配置说明 <ChevronDown size={15} /></summary>
        <p>{hidden ? '配置备注已隐藏' : policy.reason}</p>
        <p>表中偏离按总资产计算。加仓时先考虑应急金上限，再按非现金资产计算偏离。</p>
      </details>
    </section>
  </>
}
