import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/android-e2e',
  outputDir: 'test-results/android-web',
  timeout: 35_000,
  workers: 2,
  reporter: 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: 'http://127.0.0.1:4183',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  webServer: {
    command: 'npm run dev -- --mode android --port 4183 --strictPort',
    url: 'http://127.0.0.1:4183',
    reuseExistingServer: !process.env.CI,
  },
})
