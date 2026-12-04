import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'

const webkit = { launchOptions: process.env.DROP_WEBKIT ? { executablePath: process.env.DROP_WEBKIT } : {} }

export default defineConfig({
  ...base,
  workers: 1,
  testIgnore: '**/*.production.ts',
  testMatch: ['mobile-polish.spec.ts'],
  use: { ...base.use, video: process.env.DROP_CAPTURE_MOBILE ? 'on' : 'off' },
  projects: [
    { name: 'se-webkit', use: { ...devices['iPhone SE'], ...webkit } },
    { name: 'iphone-webkit', use: { ...devices['iPhone 15'], ...webkit } },
    { name: 'pixel-chromium', use: devices['Pixel 7'] },
    { name: 'galaxy-chromium', use: devices['Galaxy S24'] },
    { name: 'tall-chromium', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 940 } } },
  ],
})
