import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { exportTextFile } from './files'

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: vi.fn() } }))
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' }, Encoding: { UTF8: 'utf8' },
  Filesystem: { writeFile: vi.fn(), rmdir: vi.fn() },
}))
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }))

const filename = '仓鼠计划-2026_12.json'
const text = '{"备注":"投资"}'
const uri = 'file:///cache/backup.json'

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true)
  vi.mocked(Filesystem.writeFile).mockResolvedValue({ uri })
  vi.mocked(Filesystem.rmdir).mockResolvedValue(undefined)
  vi.mocked(Share.share).mockResolvedValue({})
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe('导出文件', () => {
  it.each(['../x.json', 'a\\b.csv', '/a.json', '.csv', 'x.json.exe', 'x%2fy.csv', 'x\n.json'])(
    '拒绝不安全或不支持的文件名 %j', async name => {
      await expect(exportTextFile(name, text)).rejects.toThrow('文件名')
      expect(Filesystem.writeFile).not.toHaveBeenCalled()
    },
  )

  it.each([[filename, 'application/json'], ['history.csv', 'text/csv'], ['plan.ics', 'text/calendar']])(
    '浏览器用正确的类型下载 %s 并释放链接', async (name, mime) => {
      vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false)
      const link = { click: vi.fn(), remove: vi.fn(), download: '', href: '' }
      const createObjectURL = vi.fn((_blob: Blob) => 'blob:export')
      const revokeObjectURL = vi.fn()
      vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
      vi.stubGlobal('document', { createElement: () => link, body: { append: vi.fn() } })
      await expect(exportTextFile(name, text)).resolves.toBe('download')
      const blob = createObjectURL.mock.calls[0]![0]
      expect(blob.type).toBe(mime + ';charset=utf-8')
      expect(await blob.text()).toBe(text)
      expect(link).toMatchObject({ download: name, href: 'blob:export' })
      expect(link.click).toHaveBeenCalledOnce()
      expect(link.remove).toHaveBeenCalledOnce()
      vi.runAllTimers()
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:export')
      expect(Filesystem.writeFile).not.toHaveBeenCalled()
    },
  )

  it('安卓以 UTF-8 写入独立缓存目录，只分享文件，留出接收时间再清理', async () => {
    await expect(exportTextFile(filename, text)).resolves.toBe('share')
    expect(Filesystem.writeFile).toHaveBeenCalledWith({
      directory: Directory.Cache, encoding: Encoding.UTF8, data: text, recursive: true,
      path: expect.stringMatching(/^export-[a-f0-9-]+\/仓鼠计划-2026_12\.json$/),
    })
    expect(Share.share).toHaveBeenCalledWith({ files: [uri] })
    expect(Filesystem.rmdir).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(Filesystem.rmdir).toHaveBeenCalledWith({
      directory: Directory.Cache, recursive: true,
      path: vi.mocked(Filesystem.writeFile).mock.calls[0]![0].path.split('/')[0],
    })
  })

  it('取消后立即清理缓存，清理失败不影响取消提示', async () => {
    vi.mocked(Share.share).mockRejectedValueOnce(new Error('Share canceled'))
    vi.mocked(Filesystem.rmdir).mockRejectedValueOnce(new Error('missing'))
    await expect(exportTextFile(filename, text)).rejects.toMatchObject({
      name: 'AbortError', message: '已取消分享',
    })
    expect(Filesystem.rmdir).toHaveBeenCalledOnce()
  })

  it('缓存写入失败时不调用分享', async () => {
    vi.mocked(Filesystem.writeFile).mockRejectedValueOnce(new Error('no space'))
    await expect(exportTextFile(filename, text)).rejects.toThrow('写入')
    expect(Share.share).not.toHaveBeenCalled()
    expect(Filesystem.rmdir).toHaveBeenCalledOnce()
  })

  it('其他分享错误不会误报为取消或泄露系统详情', async () => {
    vi.mocked(Share.share).mockRejectedValueOnce(new Error('private info'))
    await expect(exportTextFile(filename, text)).rejects.toThrow('无法分享文件')
    expect(Filesystem.rmdir).toHaveBeenCalledOnce()
  })
})
