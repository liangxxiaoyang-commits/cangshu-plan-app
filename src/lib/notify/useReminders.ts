import { createContext, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type UserSettings } from '../db/schema'
import { canNotify, cancelReminders, syncReminders } from './reminders'

export function useReminders(settings?: UserSettings | null) {
  const native = canNotify()
  const enabled = !!settings?.notificationsEnabled
  const payday = settings?.paydayOfMonth
  const rows = useLiveQuery(()=>db.insuranceReminders.orderBy('renewalMonthDay').toArray())
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const handled = useRef('')
  const key = JSON.stringify([payday,rows?.map(r=>[r.id,r.renewalMonthDay])])

  // 仅在本机已开启时补排。保费或备注的变化无需重新注册通知。
  useEffect(()=>{
    if (!native || !enabled || !payday || !rows || busy || handled.current==='off' || handled.current===key) return
    handled.current = key
    setBusy(true)
    setError('')
    void syncReminders(payday,rows,false)
      .catch((e:Error)=>setError(e.message))
      .finally(()=>setBusy(false))
  },[native,enabled,payday,rows,busy,key])

  async function change(next:boolean) {
    if (!native || busy || !payday || !rows) return
    setBusy(true)
    setError('')
    try {
      if (next) await syncReminders(payday,rows,true)
      else await cancelReminders()
      // 写入设置后，实时查询可能晚一帧才拿到新开关，避免刚取消又被旧状态补排。
      handled.current = next ? key : 'off'
      if (next!==enabled) {
        try {
          if (!await db.userSettings.update('default',{notificationsEnabled:next})) throw new Error()
        } catch {
          handled.current = key
          if (next) await cancelReminders()
          throw new Error('本机提醒设置保存失败，请重试。')
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '提醒设置失败，请重试。')
    } finally { setBusy(false) }
  }
  return {native,enabled,rows,busy,error,change}
}

export const ReminderContext = createContext<ReturnType<typeof useReminders> | null>(null)
