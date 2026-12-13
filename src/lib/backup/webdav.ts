import { request } from '../net/http'

export type DavConfig = {
  webdavUrl: string
  webdavUsername: string
  webdavPassword: string
}

export function normalizeDav(config: DavConfig): DavConfig {
  const raw = config.webdavUrl.trim()
  const invalidUrl = '请填写 HTTPS WebDAV 目录地址，地址中不能包含账号、密码或参数'
  let directory: URL
  try { directory = new URL(raw) } catch { throw new Error(invalidUrl) }
  if (!/^https:\/\/[^/]/i.test(raw) || /[\\?#\r\n\t]/.test(raw) || directory.username || directory.password) {
    throw new Error(invalidUrl)
  }
  const webdavUsername = config.webdavUsername.trim()
  const { webdavPassword } = config
  if (!webdavUsername || /[:\r\n]/.test(webdavUsername) || !webdavPassword.trim()) {
    throw new Error('请填写有效的 WebDAV 账号和应用密码')
  }
  directory.pathname = directory.pathname.replace(/\/+$/, '') + '/'
  return { webdavUrl: directory.href, webdavUsername, webdavPassword }
}

function davRequest(config: DavConfig) {
  const { webdavUrl, webdavUsername, webdavPassword } = normalizeDav(config)
  const bytes = new TextEncoder().encode(webdavUsername + ':' + webdavPassword)
  const Authorization = 'Basic ' + btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))
  return (method: 'PUT' | 'GET' | 'MKCOL', body?: string) => request({
    method, body, timeoutMs: 5000, rejectRedirects: true,
    url: method === 'MKCOL' ? webdavUrl : webdavUrl + 'hamster-plan-latest.json',
    headers: method === 'PUT' ? { Authorization, 'Content-Type': 'application/json; charset=utf-8' } : { Authorization },
  })
}

// 原生异常可能包含请求细节，界面只接收预设提示。
function davError(error: unknown) {
  const message = error instanceof Error ? error.message : ''
  if (message === 'HTTP 401') return new Error('WebDAV 认证失败，请检查账号和应用密码')
  if (message === 'HTTP 403') return new Error('WebDAV 拒绝访问，请检查目录权限')
  if (/^HTTP 3\d\d$/.test(message)) return new Error('WebDAV 不允许重定向，请填写最终目录地址')
  if (/^HTTP (404|409)$/.test(message)) return new Error('WebDAV 未找到目录或备份文件，请检查目录地址')
  if (/超时|timed? ?out/i.test(message)) return new Error('WebDAV 请求超时，请稍后重试')
  if (/MKCOL|^HTTP (405|501)$/.test(message)) return new Error('WebDAV 操作不受支持，请确认地址并手动创建备份目录')
  return new Error('WebDAV 请求失败，请检查网络和目录地址，或使用本地备份')
}

export async function uploadDav(config: DavConfig, json: string) {
  const send = davRequest(config)
  try {
    const result = await send('PUT', json).catch(async error => {
      if (!(error instanceof Error) || !/^HTTP (404|409)$/.test(error.message)) throw error
      await send('MKCOL')
      return send('PUT', json)
    })
    if (![200, 201, 204].includes(result.status)) throw new Error()
    return { dataAsof: result.dataAsof }
  } catch (error) { throw davError(error) }
}

export async function downloadDav(config: DavConfig) {
  const send = davRequest(config)
  const { status, data, dataAsof } = await send('GET').catch(error => { throw davError(error) })
  try {
    // Capacitor Android 即使指定 text，也会自动解析 application/json。
    const value = typeof data === 'string' ? JSON.parse(data) : data
    if (status !== 200 || !value || typeof value !== 'object' || Array.isArray(value)) throw new Error()
    return { dataAsof, json: typeof data === 'string' ? data : JSON.stringify(value) }
  } catch { throw new Error('WebDAV 返回的备份格式无效') }
}
