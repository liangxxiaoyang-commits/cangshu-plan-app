import { useContext, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Copy, Plus, RefreshCw, Wallet, Trash2 } from 'lucide-react'
import { db, type MonthlySnapshot, type UserSettings } from '@/lib/db/schema'
import { localDate, readMonth, saveMonth } from '@/lib/db/months'
import { loadFx, manualFx, refreshFx, unknownDate, type Fx } from '@/lib/market/fx'
import { rateText } from '@/lib/finance/rates'
import { marketFreshness } from '@/lib/finance/freshness'
import { valueEntry, type Entry } from '@/lib/finance/entry'
import { sum } from '@/lib/finance/integer'
import { toDecimal } from '@/lib/finance/overview'
import { categories, currencyNames } from './categories'
import { Money, Privacy } from './Privacy'
import { ScreenshotImport } from './ScreenshotImport'
import './record.css'

function entriesOf(snapshot?: MonthlySnapshot): Entry[] {
  if (!snapshot) return categories.map(c => ({
    id: crypto.randomUUID(), name: c.label, currency: 'CNY', categoryKey: c.key, amount: '',
  }))
  return snapshot.items.map(({originalAmountFen, amountCNYFen: _, ...entry}) =>
    ({...entry, amount: toDecimal(originalAmountFen)}))
}

async function initial(monthKey: string) {
  const {existing,previous} = await readMonth(db,monthKey)
  const fx: Fx = existing ? {
    rates: existing.fxRates, dataAsof: existing.fxAsof,
    source: existing.fxSource ?? 'AUTO', stale: marketFreshness(Date.now(),existing.fxAsof,[]).fxStale,
  } : await loadFx(db)
  return { existing,previous,fx,monthKey }
}

type Initial = Awaited<ReturnType<typeof initial>>

export default function RecordPage({settings}: {settings:UserSettings}) {
  const hidden = useContext(Privacy)
  const [data,setData] = useState<Initial>()
  const [failed,setFailed] = useState(false)
  useEffect(() => {
    let active = true
    initial(localDate().slice(0,7)).then(value => { if (active) setData(value) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  },[])
  if (failed) return <p role="alert">无法读取持仓，请重新打开记一笔。</p>
  if (!data) return <p>正在读取持仓…</p>
  return <Editor data={data} settings={settings} hidden={hidden} />
}

function Editor({data, settings, hidden}: {data:Initial; settings:UserSettings; hidden:boolean}) {
  const {monthKey,existing,previous} = data
  const navigate = useNavigate()
  const [entries,setEntries] = useState(() => entriesOf(existing))
  const [dirty,setDirty] = useState(!!existing)
  const [fx,setFx] = useState(data.fx)
  const [refreshing,setRefreshing] = useState(false)
  const [saving,setSaving] = useState(false)
  const [error,setError] = useState('')
  const [ratesEdited,setRatesEdited] = useState(false)
  const [fxError,setFxError] = useState('')
  const [plan,setPlan] = useState(toDecimal(existing?.newContributionFen ?? settings.monthlyBudgetFen))
  const flowFen = existing?.netFlowFen
  const [flow,setFlow] = useState(flowFen == null ? '' : (flowFen < 0 ? '-' : '') + toDecimal(Math.abs(flowFen)))
  const foreign = entries.some(e => e.currency !== 'CNY')
  const [attempted,setAttempted] = useState(false)
  async function changeRates(manual?: FormData) {
    setError('')
    setRefreshing(true)
    setFxError('')
    try {
      const next = manual ? await manualFx(db,String(manual.get('USD')),String(manual.get('HKD'))) : await refreshFx(db)
      if (next.warning) {
        // 编辑已有快照时，缓存可能与快照不同。刷新失败不能重估原持仓。
        setFx(current => ({ ...current, warning: next.warning }))
        return
      }
      setRatesEdited(false)
      setFx(next)
    } catch { setFxError('未更新。请输入正数，最多四位小数。') }
    finally { setRefreshing(false) }
  }
  useEffect(() => {
    if (foreign && !hidden && !existing && !attempted && fx.stale && fx.source !== 'MANUAL') {
      setAttempted(true)
      void changeRates()
    }
  },[foreign, hidden, existing, attempted, fx])
  useEffect(() => {
    if (!foreign || hidden) setRatesEdited(false)
  }, [foreign, hidden])
  function edit(id:string, patch:Partial<Entry>) {
    setDirty(true)
    setEntries(rows => rows.map(row => row.id === id ? {...row,...patch} : row))
  }
  const filled = entries.filter(e => e.amount.trim())
  const amounts = entries.map(e => {
    try { return e.amount.trim() ? valueEntry(e, fx.rates).amountCNYFen : 0 }
    catch { return null }
  })
  let total: number | null = null
  try { if (!amounts.includes(null)) total = sum(amounts.map(x => x ?? 0)) }
  catch { total = null }
  async function submit() {
    setError('')
    if (foreign && ratesEdited) return setError('请先应用手动汇率，再保存快照。')
    if (localDate().slice(0,7) !== monthKey) return setError('月份已切换，请重新打开记一笔。')
    if (!filled.length || total == null) return setError('请至少填写一项有效持仓，空仓可填 0。')
    if (entries.some(e => !e.amount.trim() && existing?.items.some(i => i.id === e.id))) {
      return setError('原持仓金额不能为空。清仓请填 0 或删除该项。')
    }
    setSaving(true)
    try {
      await saveMonth(db,{monthKey,existing,entries:filled,fx,settings,contribution:plan,flow})
      navigate('/')
    } catch (err) {
      setError(err instanceof Error && err.name === 'Error' ? err.message : '未保存。请检查金额、汇率与配置方案。')
    } finally { setSaving(false) }
  }
  return <div className="record-page">
    <div className="section-head"><h1>记一笔</h1>{!hidden && <span className="version">{monthKey} · {existing ? '修改快照' : '新快照'}</span>}</div>
    <ScreenshotImport settings={settings} entries={entries} hidden={hidden} onImport={rows=>{
      setDirty(true)
      setError('')
      setEntries(current=>dirty ? [...rows,...current] : rows)
    }}/>
    {hidden ? <p>请先显示金额再编辑持仓。</p> : <>
    <section className="paper panel fields">
      <div className="section-head"><h2><Wallet size={19}/>当前持仓</h2>
        {previous && <button className="copy-last" onClick={() => {
          if (dirty && !window.confirm('用上月持仓替换当前输入？保存前不会改动本月快照。')) return
          setEntries(entriesOf(previous))
          setDirty(true)
        }}><Copy size={15}/>复制上月</button>}
      </div>
      <p className="hint">按原币填金额，空白项可跳过。点资产名称修改类别或平台。</p>
      {entries.map((entry,index) => {
        const cat = categories.find(c => c.key === entry.categoryKey)!
        return <div className="holding" key={entry.id}>
          <details>
            <summary><i style={{background:cat.color}}/>{entry.name || '未命名资产'}{entry.platform && ' · ' + entry.platform} ▾</summary>
            <label>资产名称<input value={entry.name} onChange={e => edit(entry.id,{name:e.target.value})}/></label>
            <div className="field-pair"><label>类别<select value={entry.categoryKey} onChange={e => edit(entry.id,{categoryKey:e.target.value as Entry['categoryKey']})}>
              {categories.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
              <label>平台（可选）<input value={entry.platform ?? ''} onChange={e => edit(entry.id,{platform:e.target.value})}/></label></div>
            <button className="copy-last" onClick={() => {
              setDirty(true)
              setEntries(entries.filter(row => row.id !== entry.id))
            }}><Trash2 size={14}/>移除此项</button>
          </details>
          <div className="holding-value">
            <select aria-label={entry.name+'币种'} value={entry.currency} onChange={e=> edit(entry.id,{currency:e.target.value as Entry['currency']})}>
              {Object.entries(currencyNames).map(([code,label]) => <option key={code} value={code}>{label}</option>)}</select>
            <input aria-label={entry.name+'市值'} inputMode="decimal" placeholder="0.00" value={entry.amount} onChange={e=> edit(entry.id,{amount:e.target.value})}/>
          </div>
          {amounts[index] === null ? <p role="alert">请检查名称和市值，金额最多两位小数。</p> :
            entry.currency !== 'CNY' && <p className="hint">折合 ¥<Money fen={amounts[index]!}/></p>}
        </div>
      })}
      <button className="copy-last" onClick={() => {
        setDirty(true)
        setEntries([...entries,{id:crypto.randomUUID(),categoryKey:'fixed_income',amount:'',currency:'CNY',name:'新增固收'}])
      }}><Plus size={16}/>添加资产</button>
      <div className="section-head record-total">人民币合计<strong>{total == null ? '待核对' : <>¥<Money fen={total}/></>}</strong></div>
    </section>
    {foreign && <section className="paper panel fields">
      <div className="section-head"><h2>折算汇率</h2><button className="copy-last" disabled={refreshing || saving} onClick={() => void changeRates()}>
        <RefreshCw size={14}/>{refreshing ? '更新中…' : '刷新中行牌价'}</button></div>
      <p className="hint">{fx.source === 'DEFAULT' ? '离线默认值' : fx.source === 'MANUAL' ? '手动汇率' : '中行折算价'}
        {fx.dataAsof !== unknownDate && ' · ' + new Date(fx.dataAsof).toLocaleString('zh-CN')}</p>
      {(fx.stale || fx.warning) && <div className="preview" role="status">{fx.warning ?? '汇率已过期或为默认值，请在保存前核对。'}</div>}
      <form className="fields" key={fx.dataAsof} onChange={() => setRatesEdited(true)} onSubmit={e => {e.preventDefault(); void changeRates(new FormData(e.currentTarget))}}>
        <div className="field-pair">{(['USD','HKD'] as const).map(c =>
          <label key={c}>1 {currencyNames[c]}折合（元）<input disabled={refreshing || saving} name={c} inputMode="decimal" required defaultValue={rateText(fx.rates[c])}/></label>)}</div>
        <button className="copy-last" disabled={refreshing || saving}>应用手动汇率</button>
        <p className="hint">当前使用美元 {rateText(fx.rates.USD)} · 港币 {rateText(fx.rates.HKD)}。修改后点应用，保留至主动刷新。</p>
        {fxError && <p role="alert">{fxError}</p>}
      </form>
    </section>}
    <section className="paper panel fields">
      <label>本月计划新增投入（元）<input inputMode="decimal" value={plan} onChange={e=>setPlan(e.target.value)}/></label>
      <p className="hint">只填尚未计入持仓的金额，用于生成清单。不追加可填 0。</p>
      <details className="ai-options" open={flowFen != null || undefined}>
        <summary>补充本月资金进出（可选）</summary>
        <label>已计入持仓的净流入（元）<input placeholder="净流出填负数" value={flow} onChange={e=>setFlow(e.target.value)}/></label>
        <p className="hint">例如已转入 500 元、取出 100 元，填 400。仅用于复盘，不会重复计入市值。</p>
      </details>
      {existing && <p className="hint">保存会更新本月快照，其他月份不变。</p>}
      {error && <p role="alert">{error}</p>}
      <button className="primary-action" disabled={saving || refreshing} onClick={submit}>
        {saving ? '保存中…' : '保存快照并生成清单'}</button>
    </section>
    </>}
  </div>
}
