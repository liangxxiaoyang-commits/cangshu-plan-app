import { useContext, useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import { db, type Recommendation, type RecommendationItem } from '@/lib/db/schema'
import { recordExecution } from '@/lib/db/recommendations'
import { parseHundredths, toDecimal } from '@/lib/finance/overview'
import { Money, Privacy } from './Privacy'
import { categories } from './categories'

const actions = { BUY: '买入', REBALANCE_SELL: '考虑减持', HOLD: '暂缓', FILL_EMERGENCY: '补足' }

function CheckItem({ row, recordId }: { row: RecommendationItem; recordId: string }) {
  const hidden = useContext(Privacy)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const label = categories.find(c => c.key === row.categoryKey)!.label
  const confirmed = row.status === 'CONFIRMED'
  const skipped = row.status === 'SKIPPED'
  const hold = row.action === 'HOLD'
  async function save(status: RecommendationItem['status'], value?: string) {
    setError('')
    setBusy(true)
    try {
      const amount = value === undefined ? undefined : parseHundredths(value)
      if (amount === 0) throw new Error()
      await recordExecution(db, recordId, row.id, status, amount)
      setEditing(false)
    } catch {
      setError('未保存。请检查金额是否大于零且最多两位小数，再重试。')
    } finally {
      setBusy(false)
    }
  }
  return <li className="check-item">
    <div className="check-line">
      <label>
        {!hold && <input type="checkbox" aria-label={label + '打卡'} disabled={hidden || busy || skipped}
          checked={confirmed || editing} onChange={() => {
            if (editing) setEditing(false)
            else if (confirmed) void save('PENDING')
            else setEditing(true)
          }} />}
        <span>{actions[row.action]}{label}</span>
      </label>
      <span className="money">¥<Money fen={row.suggestedFen} /></span>
    </div>
    {hold || row.action === 'REBALANCE_SELL' ? <p className="hint">{hidden ? actions[row.action] : row.reason}</p> : null}
    {editing && !hidden ? <form className="check-form" onSubmit={event => {
      event.preventDefault()
      void save('CONFIRMED', String(new FormData(event.currentTarget).get('actual')))
    }}>
      <label>实际金额（元）
        <input autoFocus inputMode="decimal" name="actual" defaultValue={toDecimal(row.actualFen ?? row.suggestedFen)} />
      </label>
      <button type="button" className="text-button" disabled={busy} onClick={() => setEditing(false)}>取消</button>
      <button className="save-small" disabled={busy}>确认打卡</button>
    </form> : !hold && <div className="check-state">
      {confirmed ? <span className="done">已执行 ¥<Money fen={row.actualFen ?? row.suggestedFen} /></span> : skipped ? '已跳过' : '待执行'}
      {!hidden && (confirmed ? <button className="text-button" onClick={() => setEditing(true)}>修改金额</button>
        : <button className="text-button" disabled={busy} onClick={() => void save(skipped ? 'PENDING' : 'SKIPPED')}>
          {skipped ? '撤销跳过' : '跳过'}</button>)}
    </div>}
    {error && <p role="alert">{error}</p>}
  </li>
}

export function Checklist({ record, version, outdated }: {
  record?: Recommendation; version?: number; outdated: boolean
}) {
  const hidden = useContext(Privacy)
  const items = record?.items.filter(i => i.action !== 'HOLD') ?? []
  const done = items.filter(i => i.status === 'CONFIRMED').length
  return <section className="paper panel checklist">
    <div className="section-head"><h2><ClipboardCheck size={19} />本月该买啥</h2>
      <span className="version">{record ? `已执行 ${done}/${items.length}` : '待生成'}</span>
    </div>
    {record ? <>
      <p className="hint">方案 V{version} · {record.status === 'PROPOSED' ? '执行中' : record.status === 'SKIPPED' ? '全部跳过' : '已处理'}
        {outdated && ' · 当前方案已变更，此处保留原建议'}</p>
      {!record.items.length && <p className="hint">本月没有新增投入。</p>}
      {hidden && <p className="hint">请先显示金额再打卡。</p>}
      <ul>{record.items.map(item => <CheckItem key={record.id + item.id + hidden} row={item} recordId={record.id} />)}</ul>
    </> : <p className="hint">尚无本月清单。记录本月持仓和新增投入后，这里会列出建议金额。</p>}
  </section>
}
