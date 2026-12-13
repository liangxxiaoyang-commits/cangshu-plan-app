import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.hamsterplan.app',
  appName: '仓鼠计划',
  webDir: 'dist',
  plugins: {
    CapacitorHttp: { enabled: true },
  },
}

export default config
