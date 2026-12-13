import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { InsuranceReminder } from '../db/schema'
import { occurrences } from './dates'

// 在 Android 的有符号 32 位 ID 中预留这段范围，其他功能的通知不参与同步。
const base = 1_500_000_000
const range = 100_000_000

export function canNotify(): boolean {
  return Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('LocalNotifications')
}

class ReminderError extends Error {}

// 冷启动补排可能与用户修改设置重叠，按调用顺序执行，失败不阻塞下一次操作。
let queue = Promise.resolve()
function enqueue<T>(operation: () => Promise<T>, failure: string): Promise<T> {
  const result = queue.then(async () => {
    if (!canNotify()) throw new ReminderError('当前环境不支持安卓通知，请导出日历提醒。')
    try {
      return await operation()
    } catch (error) {
      if (error instanceof ReminderError) throw error
      throw new ReminderError(failure)
    }
  })
  queue = result.then(() => {}, () => {})
  return result
}

async function pendingIds() {
  const { notifications } = await LocalNotifications.getPending()
  return notifications.map(n => n.id).filter(id => id >= base && id < base + range)
}

async function cancel(ids: number[]) {
  if (ids.length) await LocalNotifications.cancel({ notifications: ids.map(id => ({ id })) })
}

export function cancelReminders(): Promise<void> {
  return enqueue(async () => cancel(await pendingIds()), '未能关闭全部提醒，请重试。')
}

export function syncReminders(payday: number, insurance: InsuranceReminder[], askPermission: boolean): Promise<number> {
  return enqueue(async () => {
    let { display } = await LocalNotifications.checkPermissions()
    if (askPermission && display !== 'granted') {
      display = (await LocalNotifications.requestPermissions()).display
    }
    if (display !== 'granted') {
      throw new ReminderError('未获得通知权限，请在系统设置中允许通知或导出日历提醒。')
    }

    const previous = await pendingIds()
    const next = new Set<number>()
    const notifications = occurrences(payday, insurance, new Date(), 24).map(({ at, kind }) => {
      // 以触发分钟分配稳定 ID，同一时刻的保单依次占用后续空位。
      let id = base + Math.floor(at.getTime() / 60_000) % range
      while (next.has(id)) id = base + (id - base + 1) % range
      next.add(id)
      return {
        id, title: '仓鼠计划', schedule: { at },
        body: kind === 'pay' ? '今天是发薪日，记得记录本月资产快照。' : '保险将在 15 天后到期，请及时核对续保安排。',
      }
    })

    // 先用相同 ID 重新登记以补排系统丢失的闹钟，成功后再移除废弃项目。
    if (notifications.length) {
      try {
        const result = await LocalNotifications.schedule({ notifications })
        const scheduled = new Set(result.notifications.map(n => n.id))
        if (notifications.some(n => !scheduled.has(n.id))) throw new Error()
      } catch {
        await cancel([...next].filter(id => !previous.includes(id)))
        throw new ReminderError('未能排好全部提醒，请重试或导出日历。')
      }
    }
    await cancel(previous.filter(id => !next.has(id)))
    return next.size
  }, '提醒同步未完成，请重试或导出日历。')
}
