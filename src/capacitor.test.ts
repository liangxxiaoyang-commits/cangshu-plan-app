import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import config from '../capacitor.config'

it('安卓外壳使用本地构建资源并启用原生 HTTP', () => {
  expect(config.webDir).toBe('dist')
  expect(config.server?.url).toBeUndefined()
  expect(config.plugins?.CapacitorHttp?.enabled).toBe(true)
})

it('安卓包名和应用名与 Capacitor 一致，并关闭系统自动备份', () => {
  const nativeFile = (path: string) => readFileSync(`android/app/${path}`, 'utf8')
  expect(nativeFile('build.gradle')).toContain(`applicationId "${config.appId}"`)
  expect(nativeFile('src/main/res/values/strings.xml')).toContain(
    `<string name="app_name">${config.appName}</string>`,
  )
  expect(nativeFile('src/main/AndroidManifest.xml')).toContain('android:allowBackup="false"')
})
