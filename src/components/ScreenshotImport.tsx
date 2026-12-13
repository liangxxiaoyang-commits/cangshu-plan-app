import { useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Check, ImagePlus, ScanLine, X } from 'lucide-react'
import { providerFor, type AIConfig } from '@/lib/ai/client'
import { compressScreenshots, parseScreenshots } from '@/lib/ai/parse-screenshot'
import type { Entry } from '@/lib/finance/entry'
import { parseHundredths } from '@/lib/finance/overview'
import { AISettings } from './AISettings'
import { categories, currencyNames } from './categories'

interface Row extends Entry {
  selected:boolean
  notice:string
}
interface Props {
  hidden:boolean
  settings:AIConfig
  entries:Entry[]
  onImport:(rows:Entry[])=>void
}
const keyOf = (entry: Pick<Entry,'name'|'currency'>) => entry.name.trim().replace(/\s/g,'').toLowerCase() + ':' + entry.currency

function valid(row:Row) {
  try { parseHundredths(row.amount); return !!row.name.trim() }
  catch { return false }
}

export function ScreenshotImport({hidden,settings,entries,onImport}: Props) {
  const {state} = useLocation()
  const [open,setOpen] = useState(state?.openImport === true)
  const [configure,setConfigure] = useState(false)
  const [images,setImages] = useState<string[]>([])
  const [rows,setRows] = useState<Row[]>([])
  const [busy,setBusy] = useState('')
  const [error,setError] = useState('')
  const [imported,setImported] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const requestId = useRef(0)
  const setup = configure || !settings.aiApiKey || !settings.aiVisionModel
  const review = rows.length > 0
  const selected = rows.filter(r=>r.selected)
  const provider = providerFor(settings.aiBaseUrl)
  useLayoutEffect(()=>{
    const sheet = dialog.current
    if (!sheet || !open || hidden) return
    sheet.showModal()
    return () => sheet.close()
  },[open,hidden])
  useLayoutEffect(()=>{
    if (dialog.current) dialog.current.scrollTop = 0
  },[review,setup])
  function close() {
    requestId.current++
    setOpen(false)
    setConfigure(false)
    setRows([])
    setImages([])
    setError('')
    setBusy('')
  }
  async function prepare(files: File[]) {
    if (!files.length) return
    const id = ++requestId.current
    setBusy('正在本机处理…')
    setImages([])
    setError('')
    try {
      const data = await compressScreenshots(files)
      if (id === requestId.current) setImages(data)
    } catch (e) {
      if (id === requestId.current) setError(e instanceof Error ? e.message : '请重新选择截图。')
    } finally { if (id === requestId.current) setBusy('') }
  }
  async function send() {
    if (busy || hidden) return
    const id = ++requestId.current
    setBusy('正在识别，请稍候…')
    setError('')
    try {
      const result = await parseScreenshots(settings,images)
      if (id !== requestId.current) return
      const seen = new Set(entries.filter(e=>e.amount.trim()).map(keyOf))
      setRows(result.items.map(item=>{
        const duplicate = seen.has(keyOf(item))
        seen.add(keyOf(item))
        const uncertain = item.confidence !== 'high'
        const notice = [duplicate && '可能已录入', uncertain && (item.amount ? '请核对金额和类别' : '请补填金额')].filter(Boolean).join(' · ')
        return {id:crypto.randomUUID(),name:item.name,categoryKey:item.categoryKey,currency:item.currency,
          amount:item.amount,selected:!notice,notice}
      }))
    } catch (e) {
      if (id === requestId.current) setError(e instanceof Error ? e.message : '识别失败，请重试。')
    } finally { if (id === requestId.current) setBusy('') }
  }
  function update(row:Row, patch:Partial<Row>) {
    setRows(current=>current.map(r=> r.id===row.id ? {...r,...patch} : r))
    setError('')
  }
  function confirm() {
    if (!selected.length) return setError('请勾选要导入的持仓。')
    if (!selected.every(valid)) return setError('请补齐已勾选的名称和金额，金额最多两位小数。')
    onImport(selected.map(({id,name,categoryKey,currency,amount})=>({id,name:name.trim(),categoryKey,currency,amount})))
    setImported(selected.length)
    close()
  }
  return <>
    <input hidden type="file" ref={picker} multiple accept="image/jpeg,image/png,image/webp" aria-label="持仓截图文件"
      onChange={e=>{
        const files = Array.from(e.target.files ?? [])
        e.target.value = ''
        void prepare(files)
      }}/>
    {!hidden && <>
      <button className="ai-launch" onClick={()=>{setImported(0);setOpen(true)}}>
        <ScanLine size={21}/><span>截图导入<small>自动填写持仓，核对后再保存</small></span><span aria-hidden="true">›</span>
      </button>
      {imported>0 && <p className="ai-success" role="status">已填入 {imported} 项，请核对合计后保存快照。</p>}
      {open && <dialog ref={dialog} className="ai-sheet" aria-labelledby="import-title"
        onCancel={e=>{e.preventDefault();close()}}>
        <div className="ai-head"><h2 id="import-title">{setup?'连接识图服务':review?'核对持仓':'选择持仓截图'}</h2>
          <button className="icon-button" aria-label="关闭截图导入" onClick={close}><X size={20}/></button></div>
        {setup ? <AISettings settings={settings} onReady={()=>setConfigure(false)}/> : review ?
          <div className="fields">
            <p className="hint">勾选要添加的持仓。橙色项需核对后手动勾选，原有记录会保留。</p>
            <details className="ai-options"><summary>对照原图</summary>{images.map((src,i)=><img src={src} key={i} alt={'持仓截图 '+(i+1)}/>)}</details>
            {rows.map((row,i)=><div key={row.id} className={'ai-row'+(row.notice?' check-again':'')}>
              <label className="ai-include"><input type="checkbox" checked={row.selected} onChange={e=>update(row,{selected:e.target.checked})}/>
                添加第 {i+1} 项 {row.notice && <span>{row.notice}</span>}</label>
              <label>资产名称<input value={row.name} onChange={e=>update(row,{name:e.target.value})}/></label>
              <label>资产类别<select value={row.categoryKey} onChange={e=>update(row,{categoryKey:e.target.value as Entry['categoryKey']})}>
                {categories.map(c=><option value={c.key} key={c.key}>{c.label}</option>)}</select></label>
              <div className="holding-value"><label>币种<select value={row.currency} onChange={e=>update(row,{currency:e.target.value as Entry['currency']})}>
                {Object.entries(currencyNames).map(([code,label])=><option key={code} value={code}>{label}</option>)}</select></label>
                <label>持有金额<input inputMode="decimal" value={row.amount} placeholder="请填写" onChange={e=>update(row,{amount:e.target.value})}/></label>
              </div>
              {row.selected && !valid(row) && <p role="alert">请检查名称和金额。</p>}
            </div>)}
            <div className="ai-foot">
              {error && <p role="alert">{error}</p>}
              <button className="primary-action" onClick={confirm}><Check size={19}/>确认导入 {selected.length} 项</button>
              <p className="hint">只填入表单，暂不保存。</p>
            </div>
          </div> :
          <div className="fields">
            <p className="hint">选 1–3 张带有名称和持有金额的截图。请先遮住姓名、账号等个人信息。</p>
            {images.length>0 && <div className="ai-thumbs">{images.map((src,i)=><figure key={i}>
              <img src={src} alt={'已选截图 '+(i+1)}/>
              <button aria-label={'移除截图 '+(i+1)} disabled={!!busy} onClick={()=>{setImages(images.filter((_,j)=>j!==i));setError('')}}><X size={15}/></button>
            </figure>)}</div>}
            <button className={images.length?'ai-secondary':'primary-action'} disabled={!!busy} onClick={()=>picker.current?.click()}>
              <ImagePlus size={18}/>{images.length?'重新选图':'从相册选择'}</button>
            <div className="ai-destination">
              <p>点“发送并识别”后，将把所选截图发送至 <b>{provider}</b>，可能产生费用。</p>
              <p>{settings.aiBaseUrl}</p>
              <button className="text-button" disabled={!!busy} onClick={()=>{setConfigure(true);setError('')}}>更换识图服务</button>
            </div>
            {error && <p role="alert">{error}</p>}
            {busy && <p role="status">{busy}</p>}
            {images.length>0 && <button disabled={!!busy} className="primary-action" onClick={()=>void send()}>
              {error?'重新发送并识别':'发送并识别'}（{images.length} 张）</button>}
          </div>}
      </dialog>}
    </>}
  </>
}
