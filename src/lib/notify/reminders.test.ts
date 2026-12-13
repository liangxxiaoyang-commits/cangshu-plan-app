import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications as plugin } from '@capacitor/local-notifications'
import { occurrences } from './dates'
import { cancelReminders, canNotify, syncReminders } from './reminders'

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: vi.fn(), isPluginAvailable: vi.fn() },
}))
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: vi.fn(), requestPermissions: vi.fn(),
    getPending: vi.fn(), schedule: vi.fn(), cancel: vi.fn(),
  },
}))
vi.mock('./dates', () => ({ occurrences: vi.fn() }))

const at = new Date(2030, 2, 1, 9)
const pay = { id: 'pay', kind: 'pay' as const, at, name: '发薪日' }
const insurance = { id: 'private-id', kind: 'insurance' as const, at, name: '私人保险名称' }
const unrelated = { id: 42, title: '', body: '' }

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(Capacitor.getPlatform).mockReturnValue('android')
  vi.mocked(Capacitor.isPluginAvailable).mockReturnValue(true)
  vi.mocked(occurrences).mockReturnValue([pay, insurance])
  vi.mocked(plugin.checkPermissions).mockResolvedValue({ display: 'granted' })
  vi.mocked(plugin.getPending).mockResolvedValue({ notifications: [unrelated] })
  vi.mocked(plugin.schedule).mockImplementation(async ({ notifications }) => ({ notifications }))
})

describe('安卓本地提醒', () => {
  it('浏览器或缺少插件时不调用原生接口', async () => {
    vi.mocked(Capacitor.getPlatform).mockReturnValue('web')
    expect(canNotify()).toBe(false)
    await expect(syncReminders(1, [], true)).rejects.toThrow('日历')
    vi.mocked(Capacitor.getPlatform).mockReturnValue('android')
    vi.mocked(Capacitor.isPluginAvailable).mockReturnValue(false)
    expect(canNotify()).toBe(false)
    expect(plugin.checkPermissions).not.toHaveBeenCalled()
  })

  it('仅手动开启可申请权限，拒绝时保留原排期', async () => {
    vi.mocked(plugin.checkPermissions).mockResolvedValue({ display: 'prompt' })
    vi.mocked(plugin.requestPermissions).mockResolvedValue({ display: 'denied' })
    await expect(syncReminders(1, [], false)).rejects.toThrow('权限')
    expect(plugin.requestPermissions).not.toHaveBeenCalled()
    await expect(syncReminders(1, [], true)).rejects.toThrow('权限')
    expect(plugin.requestPermissions).toHaveBeenCalledOnce()
    expect(plugin.schedule).not.toHaveBeenCalled()
    expect(plugin.cancel).not.toHaveBeenCalled()
  })

  it('授权后登记 24 个月的一次性通知，同一时刻不覆盖，不含用户资料', async () => {
    vi.mocked(plugin.checkPermissions).mockResolvedValue({ display: 'prompt-with-rationale' })
    vi.mocked(plugin.requestPermissions).mockResolvedValue({ display: 'granted' })
    expect(await syncReminders(1, [], true)).toBe(2)
    expect(occurrences).toHaveBeenCalledWith(1, [], expect.any(Date), 24)
    const { notifications } = vi.mocked(plugin.schedule).mock.calls[0]![0]
    expect(new Set(notifications.map(n => n.id)).size).toBe(2)
    for (const n of notifications) {
      expect(n.schedule?.at).toEqual(at)
      expect(n.schedule?.repeats).toBeFalsy()
    }
    expect(JSON.stringify(notifications)).not.toMatch(/private-id|私人保险名称/)
  })

  it('启动补排复用 ID，只清理过期项目，关闭无需申请权限', async () => {
    await syncReminders(1, [], false)
    const [first, second] = vi.mocked(plugin.schedule).mock.calls[0]![0].notifications
    vi.mocked(plugin.getPending).mockResolvedValue({ notifications: [unrelated, first!, second!] })
    vi.mocked(occurrences).mockReturnValue([pay])
    expect(await syncReminders(1, [], false)).toBe(1)
    expect(vi.mocked(plugin.schedule).mock.calls[1]![0].notifications[0]?.id).toBe(first!.id)
    expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: second!.id }] })
    vi.mocked(plugin.getPending).mockResolvedValue({ notifications: [unrelated, first!] })
    await cancelReminders()
    expect(plugin.cancel).toHaveBeenLastCalledWith({ notifications: [{ id: first!.id }] })
    expect(plugin.requestPermissions).not.toHaveBeenCalled()
  })

  it('部分登记失败时回退新 ID，保留已有提醒，后续仍可重试', async () => {
    await syncReminders(1, [], false)
    const [first, second] = vi.mocked(plugin.schedule).mock.calls[0]![0].notifications
    vi.mocked(plugin.getPending).mockResolvedValue({ notifications: [unrelated, first!] })
    vi.mocked(plugin.schedule).mockResolvedValueOnce({ notifications: [first!] })
    await expect(syncReminders(1, [], false)).rejects.toThrow('提醒')
    expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: second!.id }] })
    expect(await syncReminders(1, [], false)).toBe(2)
  })

  it('冷启动补排期间关闭提醒，先完成登记再取消', async () => {
    vi.mocked(plugin.schedule).mockImplementationOnce(async ({ notifications }) => {
      vi.mocked(plugin.getPending).mockResolvedValue({ notifications })
      return { notifications }
    })
    await Promise.all([syncReminders(1, [], false), cancelReminders()])
    const { notifications } = vi.mocked(plugin.schedule).mock.calls[0]![0]
    expect(plugin.cancel).toHaveBeenCalledWith({ notifications: notifications.map(({ id }) => ({ id })) })
  })

  it('插件异常时只返回中文提示', async () => {
    vi.mocked(plugin.getPending).mockRejectedValue(new Error('native details'))
    await expect(syncReminders(1, [], false)).rejects.toThrow('提醒')
    await expect(cancelReminders()).rejects.toThrow('提醒')
    expect(plugin.schedule).not.toHaveBeenCalled()
  })
})
