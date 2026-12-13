import { Capacitor, CapacitorHttp } from '@capacitor/core'

interface RequestOptions {
  url: string
  method?: string
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
  rejectRedirects?: boolean
}

export async function request({ url, method = 'GET', headers = {}, body, timeoutMs = 5000, rejectRedirects = false }: RequestOptions) {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout>
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('请求超时'))
      controller.abort()
    }, timeoutMs)
  })
  async function send() {
    if (Capacitor.isNativePlatform()) {
      return CapacitorHttp.request({
        url, method, headers, data: body, responseType: 'text',
        connectTimeout: timeoutMs, readTimeout: timeoutMs, disableRedirects: rejectRedirects,
      })
    }
    const response = await fetch(url, { method, headers, body, signal: controller.signal, credentials: 'omit',
      cache: 'no-store', redirect: rejectRedirects ? 'error' : 'follow' })
    return { status: response.status, data: await response.text() }
  }
  try {
    const { status, data } = await Promise.race([send(), deadline])
    if (status < 200 || status >= 300) throw new Error('HTTP ' + status)
    return { status, data: data as unknown, dataAsof: new Date().toISOString() }
  } finally { clearTimeout(timer!) }
}
