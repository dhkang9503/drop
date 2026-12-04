import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.dhkang9503.drop',
  appName: 'DROP',
  webDir: 'dist-android',
  backgroundColor: '#17192d',
  android: { backgroundColor: '#17192d' },
  plugins: {
    SystemBars: { hidden: true, insetsHandling: 'disable' },
  },
}

export default config
