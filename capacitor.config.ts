import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.draftlabs.drop',
  appName: 'DROP',
  webDir: 'dist-android',
  backgroundColor: '#17192d',
  android: { backgroundColor: '#17192d' },
  plugins: {
    SystemBars: { hidden: true, insetsHandling: 'disable' },
  },
}

export default config
