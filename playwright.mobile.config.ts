import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'

const webkit = { launchOptions: process.env.DROP_WEBKIT ? { executablePath: process.env.DROP_WEBKIT } : {} }

export default defineConfig({
  ...base,
  workers: 1,
  testIgnore: '**/*.production.ts',
  testMatch: ['mobile-polish.spec.ts', 'mischievous-block.spec.ts'],
  use: base.use,
  projects: [
    { name: 'se-webkit', use: { ...devices['iPhone SE'], ...webkit } },
    { name: 'iphone-webkit', use: { ...devices['iPhone 15'], ...webkit } },
    { name: 'pixel-chromium', use: devices['Pixel 7'] },
    { name: 'galaxy-chromium', use: devices['Galaxy S24'] },
    { name: 's25-ultra-chromium', use: { ...devices['Galaxy S24'], screen: { width: 412, height: 893 }, viewport: { width: 412, height: 770 } } },
  ],
})
