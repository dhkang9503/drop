import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test, expect } from '@playwright/test'
import { TouchGame } from './touch'

async function releaseServer() {
  const [html, worker, icon] = await Promise.all([
    readFile('dist/index.html', 'utf8'), readFile('dist/sw.js', 'utf8'), readFile('dist/drop.svg'),
  ])
  const assets = new Map<string, { body: Buffer; type: string }>()
  for (const path of html.match(/\/assets\/[^"']+/g) ?? []) {
    const body = await readFile(`dist${path}`)
    assets.set(path, { body, type: path.endsWith('.css') ? 'text/css' : 'text/javascript' })
    assets.set(path.replace(/\.(css|js)$/, '-next.$1'), { body, type: path.endsWith('.css') ? 'text/css' : 'text/javascript' })
  }
  let next = false
  const server = createServer((request, response) => {
    const path = request.url ?? '/'
    const send = (body: Buffer | string, type: string, policy = 'no-store') =>
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': policy }).end(body)
    const nextAssets = (source: string) => source.replace(/(\/assets\/[^"']+)\.(css|js)/g, '$1-next.$2')
    if (path === '/') {
      const title = next ? 'DROP deploy B' : 'DROP deploy A'
      const entry = html.replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
      // Simulate the browser arriving with a fresh, long-lived HTTP response from an older deployment.
      send(next ? nextAssets(entry) : entry, 'text/html', next ? 'no-store' : 'public, max-age=3600')
    } else if (path === '/sw.js') {
      const script = next ? nextAssets(worker.replace(/drop-[a-f0-9]{16}/, 'drop-release-b')) : worker
      send(script, 'text/javascript')
    } else if (path === '/drop.svg') {
      send(icon, 'image/svg+xml')
    } else if (assets.has(path)) {
      const asset = assets.get(path)!
      send(asset.body, asset.type, 'public, max-age=31536000, immutable')
    } else response.writeHead(404).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    publish: () => { next = true },
    close: () => new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve())
      server.closeAllConnections()
    }),
  }
}

test('an installed browser receives the new entry on a normal navigation', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'vite-preview', 'The same-origin release fixture runs once')
  const release = await releaseServer()
  try {
    await page.goto(release.url)
    await expect(page).toHaveTitle('DROP deploy A')
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))

    release.publish()
    const regularTab = await context.newPage()
    const response = await regularTab.goto(release.url)
    expect(await response?.text()).toContain('<title>DROP deploy B</title>')
    await expect(regularTab.getByRole('button', { name: 'PLAY', exact: true })).toBeVisible()
    await regularTab.close()
  } finally {
    await release.close()
  }
})

test('a release applies on returning home without interrupting play or losing the local score', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'vite-preview', 'The same-origin release fixture runs once')
  const release = await releaseServer()
  try {
    await page.goto(release.url)
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
    await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
    const touch = await TouchGame.attach(page)
    await touch.place(1, 180)

    const changed = page.evaluate(() => new Promise<void>(resolve => {
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true })
    }))
    release.publish()
    await context.setOffline(true)
    await context.setOffline(false)
    await changed
    await expect(page).toHaveTitle('DROP deploy A')
    await touch.place(2, 180)

    await page.getByRole('button', { name: '일시정지' }).tap()
    await page.getByRole('button', { name: '홈으로' }).tap()
    await expect(page).toHaveTitle('DROP deploy B')
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
    await context.setOffline(true)
    await page.reload()
    await expect(page).toHaveTitle('DROP deploy B')
    await page.getByRole('button', { name: '기록', exact: true }).tap()
    await expect(page.locator('#all-best')).toHaveText('2')
    await page.getByRole('button', { name: '기록 닫기' }).tap()
    await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
    await touch.score(0)
  } finally {
    await release.close()
  }
})

test('Cloudflare revalidates releases while keeping content-hashed files cacheable', async ({ request }, info) => {
  test.skip(info.project.name !== 'cloudflare-assets', 'Cloudflare custom headers are applied by Wrangler')
  const [entry, worker] = await Promise.all([request.get('/'), request.get('/sw.js')])
  expect(entry.ok() && worker.ok()).toBe(true)
  expect(entry.headers()['cache-control']).toBe('no-store')
  expect(worker.headers()['cache-control']).toBe('no-store')
  const script = (await entry.text()).match(/src="(\/assets\/[^"]+\.js)"/)?.[1]
  expect(script).toBeTruthy()
  const asset = await request.get(script!)
  expect(asset.ok()).toBe(true)
  expect(asset.headers()['cache-control']).toContain('immutable')
})
