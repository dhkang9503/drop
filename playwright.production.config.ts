import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

const localBrowser = process.env.DROP_CHROMIUM
const viteURL = 'http://localhost:4173'
const cloudflareURL = 'http://127.0.0.1:4176'
const wranglerConfig = resolve('work/production-test-wrangler')
mkdirSync(wranglerConfig, { recursive: true })

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.production.ts',
  timeout: 35_000,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report/production', open: 'never' }]],
  outputDir: 'test-results/production',
  use: {
    ...devices['Pixel 7'],
    launchOptions: localBrowser ? { executablePath: localBrowser } : {},
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'vite-preview', use: { baseURL: viteURL } },
    { name: 'cloudflare-assets', use: { baseURL: cloudflareURL } },
  ],
  webServer: [
    {
      command: 'npm run preview -- --port 4173 --strictPort',
      url: viteURL,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'wrangler dev --local --ip 127.0.0.1 --port 4176 --inspector-port 0',
      url: cloudflareURL,
      env: {
        XDG_CONFIG_HOME: wranglerConfig,
        WRANGLER_LOG_PATH: resolve(wranglerConfig, 'wrangler.log'),
        WRANGLER_SEND_METRICS: 'false',
      },
    },
  ],
})
