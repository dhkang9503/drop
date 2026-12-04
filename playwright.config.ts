import { defineConfig, devices } from '@playwright/test'

const localBrowser = process.env.DROP_CHROMIUM
export default defineConfig({
  testDir: './tests/e2e',
  testIgnore: ['**/*.production.ts', '**/mobile-polish.spec.ts'],
  timeout: 35_000,
  workers: process.env.CI ? 2 : 3,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4174',
    launchOptions: localBrowser ? { executablePath: localBrowser } : {},
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: process.env.DROP_CAPTURE_JOURNEY ? 'on' : 'retain-on-failure',
  },
  projects: [
    { name: 'compact-touch', use: { ...devices['iPhone SE'], defaultBrowserType: 'chromium' } },
    { name: 'tall-touch', use: { ...devices['Pixel 7'] } },
    { name: 'short-touch', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 560 }, deviceScaleFactor: 2 } },
  ],
  webServer: {
    command: 'npm run dev -- --port 4174 --strictPort',
    url: 'http://localhost:4174',
    reuseExistingServer: !process.env.CI,
  },
})
