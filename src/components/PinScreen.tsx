import { useState, type FormEvent } from 'react'
import { LockKeyhole, X } from 'lucide-react'
import { db } from '@/lib/db/schema'
import { hashPin, verifyPin } from '@/lib/pin'
import { HamsterFace } from './Hamster'

type Props = {
  pinHash?: string
  onDone: (verified?: string) => void
  onCancel?: () => void
}

export function PinScreen({ pinHash, onDone, onCancel }: Props) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const unlock = !onCancel
  const title = unlock ? '欢迎回来' : pinHash ? '管理 PIN 锁' : '设置 PIN 锁'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const pin = String(fields.get('pin'))
    if (!/^\d{4,6}$/.test(pin)) return setError('请输入 4 至 6 位数字')
    if (!pinHash && fields.get('repeat') !== pin) return setError('两次输入的 PIN 不一致')
    setBusy(true)
    setError('')
    try {
      if (pinHash && !await verifyPin(pin, pinHash)) {
        form.reset()
        return setError('PIN 不正确，请重试')
      }
      const next = unlock ? pinHash : pinHash ? undefined : await hashPin(pin)
      if (!form.isConnected || document.visibilityState === 'hidden') return
      if (!unlock) {
        await db.transaction('rw', db.userSettings, async () => {
          const current = await db.userSettings.get('default')
          if (!current || current.pinHash !== pinHash) throw new Error()
          await db.userSettings.update('default', { pinHash: next, updatedAt: new Date().toISOString() })
        })
      }
      if (form.isConnected) onDone(next)
    } catch {
      setError('无法验证或保存 PIN，请重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="pin-screen">
      {onCancel && <button className="icon-button close-pin" onClick={onCancel} disabled={busy} aria-label="取消"><X /></button>}
      <HamsterFace />
      <h1>{title}</h1>
      <p>{unlock ? '输入 PIN 以打开仓鼠计划' : pinHash ? '切到后台时，仓鼠计划会自动锁定。' : '设置 4 至 6 位数字。请牢记 PIN，本机无法找回。'}</p>
      <form onSubmit={submit} noValidate autoComplete="off">
        <label>{unlock ? '输入 PIN' : pinHash ? '当前 PIN' : '新 PIN'}
          <input autoFocus type="password" inputMode="numeric" autoComplete="off" name="pin" maxLength={6} />
        </label>
        {!pinHash && <label>确认 PIN
          <input type="password" inputMode="numeric" autoComplete="off" name="repeat" maxLength={6} />
        </label>}
        {error && <p role="alert">{error}</p>}
        <button className="primary-action" disabled={busy}>
          <LockKeyhole size={18} />{busy ? '处理中…' : unlock ? '解锁' : pinHash ? '关闭 PIN 锁' : '启用 PIN 锁'}
        </button>
      </form>
      {!unlock && <small>PIN 仅用于限制应用访问，不会加密本地数据。</small>}
    </main>
  )
}
