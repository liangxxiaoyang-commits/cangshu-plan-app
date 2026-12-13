import { useContext, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Cloud, Download, FolderOpen, Smartphone } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type UserSettings } from '@/lib/db/schema'
import { localDate } from '@/lib/db/months'
import { exportBackup, previewBackup, restoreBackup } from '@/lib/backup/local'
import { exportTextFile } from '@/lib/backup/files'
import { downloadDav, normalizeDav, uploadDav, type DavConfig } from '@/lib/backup/webdav'
import { Privacy } from './Privacy'
import './backup.css'

const defaultUrl = 'https://dav.jianguoyun.com/dav/hamster-plan/'
function credentials(s:UserSettings):DavConfig {
  return {webdavUrl:s.webdavUrl || defaultUrl,webdavUsername:s.webdavUsername ?? '',webdavPassword:s.webdavPassword ?? ''}
}

type Pending = {json:string; source:string; info:ReturnType<typeof previewBackup>}
type Job = 'local'|'read'|'restore'|'save'|'upload'|'download'|'forget'

export default function BackupPage({settings}:{settings:UserSettings}) {
  const hidden = useContext(Privacy)
  const picker = useRef<HTMLInputElement>(null)
  const [job,setJob] = useState<Job>()
  const [error,setError] = useState('')
  const [message,setMessage] = useState('')
  const [pending,setPending] = useState<Pending>()
  const [draft,setDraft] = useState(()=>credentials(settings))
  const [edit,setEdit] = useState(!settings.webdavPassword)
  const localCount = useLiveQuery(()=>db.monthlySnapshots.count())
  const configured = !!(settings.webdavUrl && settings.webdavUsername && settings.webdavPassword)

  function preview(json:string,source:string) {
    const info = previewBackup(json)
    setPending({json,source,info})
    document.documentElement.scrollTop = 0
  }
  async function perform(action:Job,file?:File) {
    if (job) return
    setJob(action)
    setMessage('')
    setError('')
    try {
      if (action==='local') {
        const name = 'hamster-plan-backup-'+localDate().replaceAll('-','')+'.json'
        const result = await exportTextFile(name,await exportBackup(db))
        setMessage(result==='share'?'已打开分享，请在目标应用中确认文件已保存。':'已开始下载，请在下载目录查看备份文件。')
      } else if (action==='read' && file) {
        preview(await file.text(),file.name)
      } else if (action==='restore' && pending) {
        await restoreBackup(db,pending.json)
        setPending(undefined)
        const restored = (await db.userSettings.get('default'))!
        setDraft(credentials(restored))
        setEdit(!restored.webdavPassword)
        setMessage('已恢复本机记录。换机后请重新填写服务密钥和应用密码。')
      } else if (action==='save') {
        const config = normalizeDav(draft)
        const sameTarget = config.webdavUrl===settings.webdavUrl && config.webdavUsername===settings.webdavUsername
        await db.userSettings.update('default',{...config,lastBackupAt:sameTarget ? settings.lastBackupAt : undefined,updatedAt:new Date().toISOString()})
        setDraft(config)
        setEdit(false)
        setMessage('设置已保存在本机，尚未上传。')
      } else if (action==='forget') {
        await db.userSettings.update('default',{webdavPassword:undefined,updatedAt:new Date().toISOString()})
        setDraft({...credentials(settings),webdavPassword:''})
        setEdit(true)
        setMessage('已清除本机应用密码，云端文件保留。')
      } else if (action==='upload') {
        const result = await uploadDav(credentials(settings),await exportBackup(db))
        await db.userSettings.where('id').equals('default')
          .filter(s=>s.webdavUrl===settings.webdavUrl && s.webdavUsername===settings.webdavUsername)
          .modify({lastBackupAt:result.dataAsof})
        setMessage('已上传，云端最新备份已更新。')
      } else if (action==='download') {
        const result = await downloadDav(credentials(settings))
        preview(result.json,'云端 hamster-plan-latest.json')
      }
    } catch (e) {
      if (e instanceof Error && e.name==='AbortError') setMessage('已取消分享。')
      else if (action==='restore') setError('恢复失败，本机原记录已保留。请检查文件后重试。')
      else if (action==='read' || e instanceof SyntaxError || (e instanceof Error && e.name==='ZodError')) {
        setError('数据校验失败。请选择完整的仓鼠计划 JSON 备份，本机记录未变。')
      } else if (e instanceof Error && e.name==='Error' && /^(WebDAV|请填写|无法分享|无法写入)/.test(e.message)) setError(e.message)
      else setError('操作未完成，请检查网络、备份文件或设备空间。')
    } finally {
      setJob(undefined)
      document.documentElement.scrollTop = 0
    }
  }

  return <div className="plan-stack backup-page">
    <input ref={picker} hidden type="file" accept=".json,application/json" aria-label="选择 JSON 备份" onChange={e=>{
      const file = e.target.files?.[0]
      e.target.value=''
      if (file) void perform('read',file)
    }}/>
    <div className="settings-heading"><Link to="/settings" aria-label="返回设置"><ArrowLeft size={21}/></Link><h1>备份与恢复</h1></div>
    {hidden ? <p>请先显示金额再管理备份。</p> : <>
      {error && <p className="paper panel" role="alert">{error}</p>}
      {(job || message) && <p className="backup-status" role="status">{job ? '正在处理，请稍候…' : message}</p>}
      {pending ? <section className="paper panel fields">
        <h2>确认要恢复这份备份吗？</h2>
        <p>{pending.source}</p>
        <p>备份含 {pending.info.months} 个月的记录{pending.info.latest && '，最近为 '+pending.info.latest}，另有 {pending.info.policies} 个配置版本、{pending.info.reminders} 条续保提醒。</p>
        <div className="backup-danger">本机现有 {localCount ?? '—'} 个月的记录、配置和打卡将被替换，不能撤销。建议先导出本机备份。当前 PIN 会保留。</div>
        <button className="backup-outline" disabled={!!job} onClick={()=>{setPending(undefined);setError('')}}>取消，保留本机数据</button>
        <button className="replace-data" disabled={!!job} onClick={()=>void perform('restore')}>确认覆盖并恢复</button>
      </section> : <>
        <section className="paper panel fields">
          <h2><Smartphone size={19}/>本地备份</h2>
          <p className="hint">备份包含持仓、配置、打卡等全部记录。文件未加密，请妥善保管。不会导出 PIN、AI 密钥或应用密码。</p>
          <button className="primary-action" disabled={!!job} onClick={()=>void perform('local')}><Download size={18}/>导出备份文件</button>
          <button className="backup-outline" disabled={!!job} onClick={()=>picker.current?.click()}><FolderOpen size={18}/>从文件恢复</button>
          <p className="hint">选择 JSON 文件后会先检查内容，确认后才会覆盖。</p>
        </section>
        <details className="paper panel backup-cloud" open={configured || undefined}>
          <summary><Cloud size={19}/>坚果云备份（可选）</summary>
          <div className="fields">
            <p className="hint">仅在点击上传时发送备份。每次会替换目录中的 hamster-plan-latest.json。</p>
            {edit || !configured ? <fieldset className="fields" disabled={!!job}>
              <label>WebDAV 目录地址<input type="url" spellCheck={false} autoCapitalize="none" value={draft.webdavUrl}
                onChange={e=>setDraft({...draft,webdavUrl:e.target.value,webdavPassword:''})}/></label>
              <label>账号<input autoCapitalize="none" spellCheck={false} value={draft.webdavUsername}
                onChange={e=>setDraft({...draft,webdavUsername:e.target.value,webdavPassword:''})}/></label>
              <label>应用密码<input type="password" autoComplete="off" value={draft.webdavPassword}
                onChange={e=>setDraft({...draft,webdavPassword:e.target.value})}/></label>
              <p className="hint">请在坚果云生成应用密码，勿填写登录密码。更换账号或目录后需重新填写。</p>
              <button className="primary-action" onClick={()=>void perform('save')}>保存连接设置</button>
              {configured && <button className="text-button" onClick={()=>{setDraft(credentials(settings));setEdit(false)}}>取消修改</button>}
            </fieldset> : <>
              <p>{settings.webdavUsername}<br/>{settings.webdavUrl}</p>
              {settings.lastBackupAt && <p className="hint">最近上传记录 · {new Date(settings.lastBackupAt).toLocaleString('zh-CN')}</p>}
              <button className="primary-action" disabled={!!job} onClick={()=>void perform('upload')}>上传并覆盖云端备份</button>
              <button className="backup-outline" disabled={!!job} onClick={()=>void perform('download')}>从云端恢复</button>
              <div className="field-pair"><button className="text-button" disabled={!!job} onClick={()=>setEdit(true)}>修改连接</button>
                <button className="text-button" disabled={!!job} onClick={()=>void perform('forget')}>清除本机应用密码</button></div>
            </>}
          </div>
        </details>
      </>}
    </>}
  </div>
}
