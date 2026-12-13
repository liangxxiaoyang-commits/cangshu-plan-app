import { lazy, Suspense, useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import {
  ChartNoAxesCombined, ChevronRight, ClipboardPenLine,
  Eye, EyeOff, House, LockKeyhole, LockKeyholeOpen,
  ShieldCheck, Sparkles, LayoutGrid, Settings2,
} from 'lucide-react'
import { db, type UserSettings } from '@/lib/db/schema'
import { HamsterFace } from '@/components/Hamster'
import { PinScreen } from '@/components/PinScreen'
import { Overview } from '@/components/Overview'
import { Privacy } from '@/components/Privacy'
import { marketFreshness } from '@/lib/finance/freshness'
import { ReminderContext, useReminders } from '@/lib/notify/useReminders'

const Settings = lazy(() => import('./components/Settings'))
const RecordPage = lazy(() => import('./components/RecordPage'))
const ToolsPage = lazy(() => import('./components/ToolsPage'))
const Analytics = lazy(() => import('./components/Analytics'))
const Advisor = lazy(() => import('./components/Advisor'))
const BackupPage = lazy(() => import('./components/BackupPage'))

const tabs = [
  { path: '/', label: '总览', icon: House },
  { path: '/record', label: '记一笔', icon: ClipboardPenLine },
  { path: '/tools', label: '工具', icon: LayoutGrid },
  { path: '/analytics', label: '复盘', icon: ChartNoAxesCombined },
  { path: '/advisor', label: 'AI', icon: Sparkles },
] as const

function CacheWarnings() {
  const [, setNow] = useState(Date.now)
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    const timer = window.setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  const cache = useLiveQuery(()=>db.exchangeRateCache.toArray())
  if (!cache) return null
  const { warnings } = marketFreshness(Date.now(), cache.map(row => row.dataAsof), [])
  if (!warnings.length) return null
  return <div role="status" className="rounded-2xl bg-amber-100 px-4 py-3 text-sm leading-6 text-amber-950">
    {warnings.map(message => <p key={message}>{message}</p>)}
  </div>
}

function Plan({ settings, editPin }: { settings: UserSettings; editPin: () => void }) {
  return (
    <div className="plan-stack">
      <CacheWarnings />
      <Overview settings={settings} />
      <button className="paper privacy-row" onClick={editPin}>
        <span className="shield"><ShieldCheck size={23} /></span>
        <span>本地 PIN 锁<small>{settings.pinHash ? '切至后台自动锁定' : '保护本机资产记录'}</small></span>
        <span className="row-action">{settings.pinHash ? '管理' : '去开启'}<ChevronRight size={17} /></span>
      </button>
    </div>
  )
}

function Shell({ settings, editPin, blocked }: { settings: UserSettings; editPin: () => void; blocked: boolean }) {
  const { pathname } = useLocation()
  useEffect(() => { document.documentElement.scrollTop = 0 }, [pathname])
  const [failure, setFailure] = useState(false)
  const [hiding, setHiding] = useState(false)
  const hidden = !!settings.hideAmounts || hiding
  useEffect(() => {
    if (settings.hideAmounts) setHiding(false)
  }, [settings.hideAmounts])
  async function togglePrivacy() {
    if (hiding) return
    if (!hidden) setHiding(true)
    try {
      await db.userSettings.update('default', { hideAmounts: !hidden, updatedAt: new Date().toISOString() })
      setFailure(false)
    } catch {
      setHiding(false)
      setFailure(true)
    }
  }
  return (
    <Privacy.Provider value={blocked || hidden || failure}>
      {!blocked && <header>
        <div className="brand"><HamsterFace />仓鼠计划</div>
        <button className="icon-button" onClick={togglePrivacy} aria-label={hidden ? '显示金额' : '隐藏金额'} aria-pressed={hidden}>
          {hidden ? <EyeOff /> : <Eye />}
        </button>
        <button className="icon-button" onClick={editPin} aria-label={settings.pinHash ? '管理 PIN 锁' : '设置 PIN 锁'}>
          {settings.pinHash ? <LockKeyhole /> : <LockKeyholeOpen />}
        </button>
        <Link className="icon-button" to="/settings" aria-label="设置"><Settings2 /></Link>
      </header>}
      <main className="content" hidden={blocked}>
        {failure && <p role="alert">防窥设置保存失败，金额已暂时隐藏。</p>}
        <Routes>
          <Route path="/" element={<Plan settings={settings} editPin={editPin} />} />
          <Route path="/backup" element={<Suspense fallback={<p>正在读取设置…</p>}><BackupPage settings={settings}/></Suspense>} />
          <Route path="/analytics" element={<Suspense fallback={<p>正在打开复盘…</p>}><Analytics /></Suspense>} />
          <Route path="/tools" element={<Suspense fallback={<p>正在打开工具…</p>}>
            <ToolsPage settings={settings} />
          </Suspense>} />
          <Route path="/record" element={<Suspense fallback={<p>正在读取持仓…</p>}>
            <RecordPage settings={settings} />
          </Suspense>} />
          <Route path="/settings" element={<Suspense fallback={<p>正在读取设置…</p>}>
            <Settings settings={settings} />
          </Suspense>} />
          <Route path="/advisor" element={<Suspense fallback={<p>正在读取复盘…</p>}><Advisor /></Suspense>} />
          <Route path="*" element={<Navigate replace to="/" />} />
        </Routes>
      </main>
      {!blocked && <nav aria-label="主导航">
        {tabs.map(({ path, label, icon: Icon }) =>
          <NavLink end key={path} to={path}><span><Icon size={22} /></span>{label}</NavLink>)}
      </nav>}
    </Privacy.Provider>
  )
}

export function App() {
  const {pathname} = useLocation()
  const settings = useLiveQuery(async () => await db.userSettings.get('default') ?? null)
  const reminders = useReminders(settings)
  const [verified, setVerified] = useState<string>()
  const [editing, setEditing] = useState(false)
  const [generation, setGeneration] = useState(0)
  useEffect(() => {
    function reset() {
      setVerified(undefined)
      setEditing(false)
      setGeneration(value => value + 1)
    }
    function visibility() {
      if (document.visibilityState === 'hidden') reset()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', reset)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', reset)
    }
  }, [])
  if (settings === undefined) return null
  if (settings === null) return <p role="alert">无法读取本地设置，请重新打开应用。</p>
  const locked = !!settings.pinHash && verified !== settings.pinHash
  return (
    <ReminderContext.Provider value={reminders}><div className="app-frame">
      {(locked || editing) && <PinScreen key={generation} pinHash={settings.pinHash} onCancel={locked ? undefined : () => setEditing(false)}
            onDone={value => { setVerified(value); setEditing(false) }} />}
      {/* 相册和文件选择器可能切到后台。锁屏时仅保留草稿和选择器，卸载敏感界面。 */}
      {((!locked && !editing) || pathname === '/record' || pathname === '/backup') &&
        <Shell settings={settings} blocked={locked || editing} editPin={() => setEditing(true)} />}
    </div></ReminderContext.Provider>
  )
}
