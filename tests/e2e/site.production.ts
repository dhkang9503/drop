import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'

const siteAssets = ['/app.html', '/privacy.html', '/terms.html', '/support.html', '/app-ads.txt', '/robots.txt']
const publishedAsset = (path: string) => readFileSync(new URL(`../../public${path}`, import.meta.url))

test('Cloudflare serves official pages and crawler records at their exact URLs', async ({ request }, info) => {
  test.skip(info.project.name !== 'cloudflare-assets', 'Exercise the deployed static asset routing')

  await Promise.all(siteAssets.map(async (path) => {
    const response = await request.get(path, {
      maxRedirects: 0,
      headers: path === '/app-ads.txt' ? { 'User-Agent': 'Google-adstxt' } : {},
    })
    expect(response.status(), path).toBe(200)
    expect(response.headers().location, path).toBeUndefined()
    expect(response.headers()['content-type'], path).toContain(path.endsWith('.txt') ? 'text/plain' : 'text/html')
    expect((await response.body()).equals(publishedAsset(path)), `Unchanged file at ${path}`).toBe(true)
  }))

  expect(publishedAsset('/app-ads.txt').toString()).toBe('google.com, pub-9209199149355545, DIRECT, f08c47fec0942fa0\n')
  const legacy = await request.get('/privacy', { maxRedirects: 0 })
  expect(legacy.status()).toBe(301)
  expect(legacy.headers().location).toBe('/privacy.html')
})

test('the game service worker leaves standalone root HTML files on the network', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'cloudflare-assets', 'Exercise the deployed static asset routing')

  await page.goto('/')
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  const response = await page.goto('/terms.html')
  expect(response?.status()).toBe(200)
  expect(response?.fromServiceWorker()).toBe(false)
  await expect(page.getByRole('heading', { name: 'DROP Terms of Service' })).toBeVisible()

  const offlineTab = await context.newPage()
  await context.setOffline(true)
  await expect(offlineTab.goto('/terms.html')).rejects.toThrow(/ERR_INTERNET_DISCONNECTED/)
  await offlineTab.close()
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'PLAY', exact: true })).toBeVisible()
})
