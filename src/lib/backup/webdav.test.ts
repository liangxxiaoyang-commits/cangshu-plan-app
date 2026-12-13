import { beforeEach, describe, expect, it, vi } from 'vitest'
import { request } from '../net/http'
import { downloadDav, normalizeDav, uploadDav } from './webdav'

vi.mock('../net/http', () => ({ request: vi.fn() }))
const send = vi.mocked(request)
const config = {
  webdavUrl: ' https://dav.jianguoyun.com/dav/hamster-plan ',
  webdavUsername: ' 仓鼠@example.test ',
  webdavPassword: '密码:abc',
}
const directory = 'https://dav.jianguoyun.com/dav/hamster-plan/'
const file = directory + 'hamster-plan-latest.json'
const dataAsof = '2026-12-13T01:02:03.000Z'
const json = '{"schemaVersion":1}'
const authorization = 'Basic ' + Buffer.from('仓鼠@example.test:密码:abc').toString('base64')

beforeEach(() => { send.mockReset() })

describe('WebDAV 备份', () => {
  it('规范目录及账号，保留密码原文', () => {
    expect(normalizeDav({ ...config, webdavPassword: ' secret ' })).toEqual({
      webdavUrl: directory, webdavUsername: '仓鼠@example.test', webdavPassword: ' secret ',
    })
  })

  it.each([
    { webdavUrl: 'http://example.test/dav' }, { webdavUrl: '错误地址' },
    { webdavUrl: 'https://user:secret@example.test/dav' },
    { webdavUrl: directory + '?secret' }, { webdavUrl: directory + '#secret' },
    { webdavUsername: ' ' }, { webdavUsername: 'a:b' }, { webdavPassword: ' ' },
  ])('配置无效时不发送请求 %#', async invalid => {
    await expect(uploadDav({ ...config, ...invalid }, json)).rejects.toThrow(/WebDAV/)
    expect(send).not.toHaveBeenCalled()
  })

  it('直接覆盖已有备份，使用 UTF-8 认证并拒绝重定向', async () => {
    send.mockResolvedValueOnce({ status: 204, data: '', dataAsof })
    await expect(uploadDav(config, json)).resolves.toEqual({ dataAsof })
    expect(send).toHaveBeenCalledExactlyOnceWith({
      method: 'PUT', url: file, body: json, timeoutMs: 5000, rejectRedirects: true,
      headers: { Authorization: authorization, 'Content-Type': 'application/json; charset=utf-8' },
    })
  })

  it.each([404, 409])('仅在 PUT 返回 %i 时创建末级目录并重试一次', async status => {
    send.mockRejectedValueOnce(new Error('HTTP ' + status))
      .mockResolvedValueOnce({ status: 201, data: '', dataAsof: '2026-12-13T01:02:02.000Z' })
      .mockResolvedValueOnce({ status: 201, data: '', dataAsof })
    await expect(uploadDav(config, json)).resolves.toEqual({ dataAsof })
    expect(send.mock.calls.map(([req]) => [req.method, req.url, req.body])).toEqual([
      ['PUT', file, json], ['MKCOL', directory, undefined], ['PUT', file, json],
    ])
    for (const [req] of send.mock.calls) {
      expect(req).toMatchObject({ headers: { Authorization: authorization }, timeoutMs: 5000, rejectRedirects: true })
    }
  })

  it.each([json, JSON.parse(json)])('读取浏览器文本及安卓 JSON 响应 %#', async data => {
    send.mockResolvedValueOnce({ status: 200, data, dataAsof })
    await expect(downloadDav(config)).resolves.toEqual({ json, dataAsof })
    expect(send).toHaveBeenCalledExactlyOnceWith({
      method: 'GET', url: file, timeoutMs: 5000, rejectRedirects: true,
      headers: { Authorization: authorization },
    })
  })

  it('设备不支持 MKCOL 时提示手动创建目录，不再上传', async () => {
    send.mockRejectedValueOnce(new Error('HTTP 409'))
      .mockRejectedValueOnce(new Error('Invalid HTTP method: MKCOL'))
    await expect(uploadDav(config, json)).rejects.toThrow(/手动创建/)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('创建目录后的重试仍然失败时停止', async () => {
    send.mockRejectedValueOnce(new Error('HTTP 409'))
      .mockResolvedValueOnce({ status: 201, data: '', dataAsof })
      .mockRejectedValueOnce(new Error('HTTP 409'))
    await expect(uploadDav(config, json)).rejects.toThrow(/未找到/)
    expect(send).toHaveBeenCalledTimes(3)
  })

  it('下载缺失文件时不创建目录', async () => {
    send.mockRejectedValueOnce(new Error('HTTP 404'))
    await expect(downloadDav(config)).rejects.toThrow(/未找到/)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('拒绝非 JSON 内容，不回显响应', async () => {
    send.mockResolvedValueOnce({ status: 200, data: '<html>secret</html>', dataAsof })
    await expect(downloadDav(config)).rejects.toThrow('WebDAV 返回的备份格式无效')
  })

  it.each([
    ['HTTP 401', /应用密码/], ['HTTP 403', /权限/], ['HTTP 302', /重定向/],
    ['请求超时', /超时/], ['native error secret ' + authorization, /网络/],
  ] as const)('上传失败给出提示且不回显敏感信息 %#', async (message, hint) => {
    send.mockRejectedValueOnce(new Error(message))
    const result = uploadDav(config, json)
    await expect(result).rejects.toThrow(hint)
    await expect(result).rejects.not.toThrow(/secret|Basic|密码:abc/)
    expect(send).toHaveBeenCalledTimes(1)
  })
})
