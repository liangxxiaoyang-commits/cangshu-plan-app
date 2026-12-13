import { useContext, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, ArrowRight, CalendarDays, ChevronDown, EyeOff, Plus, SlidersHorizontal, ShieldCheck } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { db, type InsuranceReminder, type PolicyVersion, type UserSettings } from '@/lib/db/schema'
import { saveBasics, saveInsurance, savePolicy } from '@/lib/db/settings'
import { Reminders } from './Reminders'
import { ReminderContext } from '@/lib/notify/useReminders'
import { parseHundredths, toDecimal } from '@/lib/finance/overview'
import { policyShockBp } from '@/lib/finance/policy'
import { BP, sum } from '@/lib/finance/integer'
import { categories } from './categories'
import { Money, Privacy } from './Privacy'
import { AISettings } from './AISettings'

const value = (form: FormData, key: string) => String(form.get(key) ?? '').trim()

function Basics({ settings }: { settings: UserSettings }) {
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await saveBasics(db, {
        monthlyBudgetFen: parseHundredths(value(form, 'budget')),
        monthlyExpenseFen: parseHundredths(value(form, 'expense')),
        emergencyTargetMonth: Number(value(form, 'months')),
        paydayOfMonth: Number(value(form, 'payday')),
        emergencyMode: value(form, 'mode'),
        cashOverflowStrategy: value(form, 'overflow'),
        minTradeFen: parseHundredths(value(form, 'trade')),
        riskMaxDrawdownBp: parseHundredths(value(form, 'drawdown')),
        upcomingExpensesNote: value(form, 'note'),
      })
      setSaved(true)
    } catch {
      setError('未保存。请核对金额、月份和日期，金额与百分比最多两位小数，回撤范围为 0–100%。')
    } finally { setBusy(false) }
  }
  return <form className="paper panel fields" onSubmit={submit} onChange={() => setSaved(false)}>
    <h2><SlidersHorizontal size={18} />每月计划</h2>
    <div className="field-pair">
      <label>计划投入（元）<input required name="budget" inputMode="decimal" defaultValue={toDecimal(settings.monthlyBudgetFen)} /></label>
      <label>必要开支（元）<input required name="expense" inputMode="decimal" defaultValue={toDecimal(settings.monthlyExpenseFen)} /></label>
      <label>每月发薪日<input required name="payday" type="number" min={1} max={31} defaultValue={settings.paydayOfMonth} /></label>
      <label>应急金月数<input required name="months" type="number" min={1} defaultValue={settings.emergencyTargetMonth} /></label>
    </div>
    <label>补充应急金<select name="mode" defaultValue={settings.emergencyMode}>
      <option value="PROPORTIONAL">按比例补充，同时定投</option>
      <option value="STRICT">优先补足，再定投</option>
    </select></label>
    <label>应急金封顶后的分配<select name="overflow" defaultValue={settings.cashOverflowStrategy}>
      <option value="PROPORTIONAL">按非现金资产缺口分配</option>
      <option value="FIXED_INCOME">溢出份额优先补固收</option>
    </select></label>
    <div className="field-pair">
      <label>最低交易额（元）<input required name="trade" inputMode="decimal" defaultValue={toDecimal(settings.minTradeFen)} /></label>
      <label>回撤上限（%）<input required name="drawdown" inputMode="decimal" defaultValue={toDecimal(settings.riskMaxDrawdownBp)} /></label>
    </div>
    <label>未来 3–5 年大额支出<textarea name="note" rows={2} defaultValue={settings.upcomingExpensesNote} placeholder="例如，装修或教育支出" /></label>
    {error && <p role="alert">{error}</p>}
    <button className="primary-action" disabled={busy}>{saved ? '已保存到本机' : '保存基础参数'}</button>
  </form>
}

function readTargets(fields: Record<keyof PolicyVersion['targetsBp'], string>) {
  try {
    const targetsBp = {
      cash: parseHundredths(fields.cash), fixed_income: parseHundredths(fields.fixed_income),
      global_equity: parseHundredths(fields.global_equity), gold: parseHundredths(fields.gold),
    }
    const total = sum(Object.values(targetsBp))
    if (total !== BP) return { error: `当前合计 ${toDecimal(total)}%，需等于 100.00%` }
    return { targetsBp, shock: policyShockBp(targetsBp) }
  } catch {
    return { error: '比例须为非负数字，最多两位小数' }
  }
}

function PolicyEditor({ active, onSave }: { active: PolicyVersion; onSave: (version: number) => void }) {
  const t = active.targetsBp
  const [fields, setFields] = useState({
    cash: toDecimal(t.cash), fixed_income: toDecimal(t.fixed_income),
    global_equity: toDecimal(t.global_equity), gold: toDecimal(t.gold),
  })
  const preview = readTargets(fields)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!preview.targetsBp || busy) return
    const form = new FormData(event.currentTarget)
    const reason = value(form, 'reason')
    if (!reason) return setError('请填写修改原因')
    setBusy(true)
    try {
      const warnBandBp = parseHundredths(value(form, 'warn'))
      const rebalanceBandBp = parseHundredths(value(form, 'rebalance'))
      if (!warnBandBp || warnBandBp >= rebalanceBandBp || rebalanceBandBp > BP) {
        return setError('预警阈值须大于 0，且低于再平衡阈值，两者均不能超过 100%。')
      }
      const targetsBp = preview.targetsBp
      if (categories.every(({ key }) => t[key] === targetsBp[key])
        && active.warnBandBp === warnBandBp && active.rebalanceBandBp === rebalanceBandBp) {
        return setError('比例和阈值未变，无需创建新版本。')
      }
      const next = await savePolicy(db, active.id, { reason, targetsBp, warnBandBp, rebalanceBandBp })
      onSave(next.versionNumber)
    } catch {
      setError('保存失败，请核对阈值和当前方案版本后重试。')
    } finally { setBusy(false) }
  }
  return <form className="paper panel fields" onSubmit={submit} onChange={() => setError('')}>
    <div className="section-head"><h2>目标配置</h2><span className="version">当前 V{active.versionNumber}</span></div>
    <div className="field-pair">
      {categories.map(({ key, label, color }) => <label key={key}>
        <i style={{ background: color }} />{label}（%）
        <input inputMode="decimal" value={fields[key]} onChange={e => setFields({ ...fields, [key]: e.target.value })} />
      </label>)}
    </div>
    {preview.error ? <p role="alert">{preview.error}</p> : <div className="preview">
      <strong>压力测试 · 目标合计 100%</strong>
      <p>假设全球权益下跌 30%，其他资产不变。</p>
      <div><span>修改前<b>{policyShockBp(t) / 100}%</b></span><ArrowRight size={18} />
        <span>修改后<b>{preview.shock! / 100}%</b></span></div>
    </div>}
    <div className="field-pair">
      <label>预警阈值（%）<input name="warn" inputMode="decimal" defaultValue={toDecimal(active.warnBandBp)} /></label>
      <label>再平衡阈值（%）<input name="rebalance" inputMode="decimal" defaultValue={toDecimal(active.rebalanceBandBp)} /></label>
    </div>
    <label>修改原因（必填）<textarea name="reason" rows={2} placeholder="记录这次调整的原因" /></label>
    <p className="hint">保存后启用新版本，已生成的月度建议和打卡记录保留原方案。</p>
    {error && <p role="alert">{error}</p>}
    <button className="primary-action" disabled={busy || !preview.targetsBp}>保存为新版本</button>
  </form>
}

function Policies() {
  const versions = useLiveQuery(() => db.policyVersions.orderBy('versionNumber').reverse().toArray())
  const [saved, setSaved] = useState<number>()
  const active = versions?.find(p => p.isActive)
  if (!versions || !active) return null
  return <>
    {saved && <p role="status" className="done">已保存方案 V{saved}</p>}
    <PolicyEditor active={active} key={active.id} onSave={setSaved} />
    <section className="paper panel history">
      <h2>版本记录</h2>
      {versions.map(p => <details key={p.id}>
        <summary>V{p.versionNumber} · {new Date(p.createdAt).toLocaleDateString('zh-CN')}{p.isActive && ' · 生效中'}<ChevronDown size={16} /></summary>
        <p>{p.reason}</p>
        <p>{categories.map(({ key, label }) => label + ' ' + p.targetsBp[key] / 100 + '%').join(' · ')}</p>
        <p>预警 {p.warnBandBp / 100}% · 再平衡 {p.rebalanceBandBp / 100}%</p>
      </details>)}
    </section>
  </>
}

function Insurance() {
  const {rows} = useContext(ReminderContext)!
  const [editing, setEditing] = useState<InsuranceReminder>()
  const [removing, setRemoving] = useState<string>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing || busy) return
    setBusy(true)
    const form = new FormData(event.currentTarget)
    const premium = value(form, 'premium')
    try {
      await saveInsurance(db, {
        id: editing.id, name: value(form, 'name'), renewalMonthDay: value(form, 'day'),
        annualPremiumFen: premium ? parseHundredths(premium) : undefined,
        note: value(form, 'note'),
      })
      setEditing(undefined)
      setError('')
    } catch {
      setError('请填写名称、有效月日（如 09-08）和正确保费。')
    } finally { setBusy(false) }
  }
  function edit(row?: InsuranceReminder) {
    setRemoving(undefined)
    setError('')
    setEditing(row)
  }
  return <section className="paper panel fields">
    <h2><CalendarDays size={19} />年度续保</h2>
    <p className="hint">添加保险后，已开启的本机通知会自动更新。提醒和日历文件均不含保费和备注。</p>
    {editing ? <form className="fields" onSubmit={submit}>
      <label>保险名称<input required name="name" defaultValue={editing.name} placeholder="例如，医疗险" /></label>
      <div className="field-pair">
        <label>到期月日<input required name="day" defaultValue={editing.renewalMonthDay} placeholder="MM-DD" /></label>
        <label>年保费（元）<input name="premium" defaultValue={editing.annualPremiumFen == null ? '' : toDecimal(editing.annualPremiumFen)} inputMode="decimal" placeholder="选填" /></label>
      </div>
      <label>备注<textarea name="note" rows={2} defaultValue={editing.note} /></label>
      <button className="primary-action" disabled={busy}>保存续保提醒</button>
      <button type="button" className="text-button" disabled={busy} onClick={() => edit()}>取消</button>
    </form> : <>
      {rows?.length === 0 && <p>暂无续保记录</p>}
      {rows?.map(row => <article className="insurance-item" key={row.id}>
        <div className="section-head"><b>{row.name}</b><span>每年 {row.renewalMonthDay}</span></div>
        {row.annualPremiumFen != null && <p>年保费 ¥<Money fen={row.annualPremiumFen} /></p>}
        {row.note && <p>{row.note}</p>}
        {removing === row.id ? <>
          <button className="text-button" onClick={() => setRemoving(undefined)}>取消</button>
          <button className="text-button" onClick={async () => {
            try { await db.insuranceReminders.delete(row.id); edit() }
            catch { setError('删除失败，请重试。') }
          }}>确认删除</button>
        </> : <>
          <button className="text-button" onClick={() => edit(row)}>编辑</button>
          <button className="text-button" onClick={() => setRemoving(row.id)}>删除</button>
        </>}
      </article>)}
      <button className="primary-action" onClick={() => edit({ id: crypto.randomUUID(), name: '', renewalMonthDay: '' })}>
        <Plus size={18} />添加续保提醒
      </button>
    </>}
    {error && <p role="alert">{error}</p>}
  </section>
}

export default function Settings({ settings }: { settings: UserSettings }) {
  const hidden = useContext(Privacy)
  const [params] = useSearchParams()
  const [section, setSection] = useState(params.get('tab') === 'ai' ? 'AI 服务' : params.get('tab') === 'reminders' ? '提醒续保' : '基础参数')
  return <div className="plan-stack settings">
    <div className="settings-heading"><Link aria-label="返回总览" to="/"><ArrowLeft size={21} /></Link><h1>设置</h1>
      <Link className="backup-link" to="/backup">备份与恢复</Link></div>
    {hidden ? <div className="paper panel fields"><h2><EyeOff size={19} />防窥模式已开启</h2>
      <p>点击顶部眼睛显示金额后，即可查看并编辑设置。</p></div> : <>
      <div className="segments">{['基础参数','配置方案','提醒续保','AI 服务'].map(name =>
        <button key={name} aria-pressed={section === name} onClick={() => setSection(name)}>{name}</button>)}</div>
      {section === '基础参数' && <Basics settings={settings} />}
      {section === '配置方案' && <Policies />}
      {section === '提醒续保' && <>
        <Reminders payday={settings.paydayOfMonth} editPayday={()=>setSection('基础参数')}/>
        <Insurance />
      </>}
      {section === 'AI 服务' && <AISettings settings={settings} />}
      <p className="device-note"><ShieldCheck size={15} />设置保存在本机</p>
    </>}
  </div>
}
