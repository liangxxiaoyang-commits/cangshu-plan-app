import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { db } from '@/lib/db/schema'
import { App } from './App'
import '@/index.css'

const root = document.getElementById('root')
if (!root) throw new Error('缺少应用挂载节点 #root')

const app = createRoot(root)
void db.open().then(
  () => app.render(
    <StrictMode>
      <HashRouter>
        <App />
      </HashRouter>
    </StrictMode>,
  ),
  () => app.render('无法打开本地数据库，请检查设备存储空间后重试。请勿清除应用数据。'),
)
