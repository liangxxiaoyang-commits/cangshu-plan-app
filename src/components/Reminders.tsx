import { useContext, useState } from 'react'
import { Bell } from 'lucide-react'
import { exportTextFile } from '@/lib/backup/files'
import { makeCalendar, occurrences } from '@/lib/notify/dates'
import { ReminderContext } from '@/lib/notify/useReminders'

export function Reminders({payday,editPayday}:{payday:number; editPayday:()=>void}) {
  const {native,enabled,rows,busy,error,change} = useContext(ReminderContext)!
  const [exporting,setExporting] = useState(false)
  const [feedback,setFeedback] = useState('')
  const upcoming = rows && occurrences(payday,rows,new Date(),12)[0]
  async function download() {
    if (!rows || exporting) return
    setExporting(true)
    setFeedback('')
    try {
      const result = await exportTextFile('hamster-plan.ics',makeCalendar(payday,rows,new Date()))
      setFeedback(result==='download' ? '已下载日历文件，请用系统日历打开并确认导入。' : '请在系统日历中确认已导入日程并开启提醒。')
    } catch (e) {
      setFeedback(e instanceof Error && e.name==='AbortError' ? '已取消导出。' : '未能导出日历，请重试。')
    } finally { setExporting(false) }
  }
  return <section className="paper panel fields">
    <div className="section-head">
      <h2><Bell size={18}/>发薪与续保提醒</h2>
      <button className="text-button" onClick={editPayday}>改发薪日</button>
    </div>
    <div>
      <p>每月 {payday} 日记账{payday>28?'（短月取月末）':''}，保险到期前 15 天提醒。时间均为上午 9 点。</p>
      {upcoming && <p className="hint wrap-anywhere">下次计划为 {upcoming.at.getMonth()+1} 月 {upcoming.at.getDate()} 日 · {upcoming.kind==='pay'?'发薪日记账':upcoming.name+' 续保'}</p>}
    </div>
    {native && <>
      <button className={enabled?'text-button':'primary-action'} disabled={busy || !rows} onClick={()=>change(!enabled)}>
        {busy?'正在更新提醒…':enabled?'关闭本机通知':'开启本机通知'}
      </button>
      {enabled && <p className="hint">每次启动会更新未来两年的提醒。系统省电设置可能影响送达。</p>}
      {error && <div role="alert">{error} {enabled && <button className="text-button" disabled={busy} onClick={()=>change(true)}>重新同步</button>}</div>}
    </>}
    <div>
      <button className={native?'text-button':'primary-action w-full'} disabled={exporting || !rows} onClick={download}>导出日历提醒</button>
      <p className="hint">{!native && '安卓 App 还支持本机通知。'}用系统日历打开 .ics 文件并确认导入。文件含保险名称，修改日期后请移除旧日程再导入。</p>
      {feedback && <p role="status">{feedback}</p>}
    </div>
  </section>
}
