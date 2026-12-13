import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

export async function exportTextFile(filename: string, text: string): Promise<'download' | 'share'> {
  if (!/^[\p{L}\d_-][\p{L}\d_.-]*\.(json|csv|ics)$/iu.test(filename)) {
    throw new Error('导出文件名无效，请使用 JSON、CSV 或 ICS 文件名')
  }

  if (!Capacitor.isNativePlatform()) {
    const lower = filename.toLowerCase()
    const mime = lower.endsWith('.ics') ? 'text/calendar' : lower.endsWith('.csv') ? 'text/csv' : 'application/json'
    const link = document.createElement('a')
    const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }))
    try {
      link.download = filename
      link.href = url
      document.body.append(link)
      link.click()
    } finally {
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
    return 'download'
  }

  const path = 'export-' + crypto.randomUUID()
  const directory = Directory.Cache
  const cleanup = () => Filesystem.rmdir({ path, directory, recursive: true }).catch(() => {})
  let uri: string
  try {
    const file = await Filesystem.writeFile({
      path: path + '/' + filename, directory, recursive: true, data: text, encoding: Encoding.UTF8,
    })
    uri = file.uri
  } catch {
    await cleanup()
    throw new Error('无法写入导出文件，请检查可用空间')
  }
  try {
    await Share.share({ files: [uri] })
  } catch (error) {
    await cleanup()
    if (error instanceof Error && error.message === 'Share canceled') {
      throw new DOMException('已取消分享', 'AbortError')
    }
    throw new Error('无法分享文件，请稍后重试')
  }
  // 系统分享面板关闭时，接收应用可能还没有打开文件。
  setTimeout(cleanup, 5 * 60_000)
  return 'share'
}
