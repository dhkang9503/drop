import { defineConfig, devices } from '@playwright/test'

const localBrowser = process.env.DROP_CHROMIUM
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.production.ts',
  timeout: 35_000,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report/production', open: 'never' }]],
  outputDir: 'test-results/production',
  use: {
    ...devices['Pixel 7'],
    baseURL: 'http://localhost:4173',
    launchOptions: localBrowser ? { executablePath: localBrowser } : {},
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
})
