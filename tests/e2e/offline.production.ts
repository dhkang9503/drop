import { test, expect } from '@playwright/test'
import { TouchGame } from './touch'

test('production shell plays, saves and starts Daily after an offline reload', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const response = await page.goto('/')
  expect(response?.status()).toBe(200)
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await expect(page.getByRole('heading', { name: 'DROP' })).toBeVisible()
  await page.getByRole('button', { name: 'CLASSIC', exact: true }).tap()
  const touch = await TouchGame.attach(page)
  await touch.place(1, 182)
  await expect.poll(() => touch.aimX(2)).not.toBeNull()
  const spawn = (await touch.aimX(2))!
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('#home-best')).toHaveText('1')
  await page.getByRole('button', { name: '이어서 플레이' }).tap()
  await touch.score(1)
  await expect.poll(async () => Math.abs((await touch.aimX(2))! - spawn)).toBeLessThan(1)
  await touch.place(2, 182)
  await page.getByRole('button', { name: '일시정지' }).tap()
  await page.getByRole('button', { name: '홈으로' }).tap()
  await page.getByRole('button', { name: 'DAILY' }).tap()
  await touch.place(1, 180)
  await expect(page.locator('#hud-best')).toHaveText('1')
  expect(errors).toEqual([])
})

test('Journey checkpoints and the postcard viewer run offline on the production shell', async ({ page, context }) => {
  test.setTimeout(65_000)
  await page.goto('/')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.getByRole('button', { name: /^JOURNEY/ }).tap()
  let touch = await TouchGame.attach(page)
  for (let n = 1; n <= 8; n++) await touch.place(n, 180)
  await expect(page.locator('#stage-clear')).toBeVisible()
  await expect(page.locator('#mode')).toHaveText('JOURNEY 2/6')
  await expect(page.locator('#aim-timer')).toBeVisible()
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: '풍경', exact: true }).tap()
  await page.getByRole('button', { name: 'Sunset', exact: true }).tap()
  await expect(page.getByRole('heading', { name: 'Sunset', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '목록으로' }).tap()
  await page.getByRole('button', { name: '닫기' }).tap()
  await page.getByRole('button', { name: /^JOURNEY/ }).tap()
  touch = await TouchGame.attach(page)
  await touch.score(8)
  await touch.place(9, 180)
})

test('the cached guide plays its procedural score and a real drop offline', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'cloudflare-assets', 'Exercise the deployed asset configuration')
  await page.addInitScript(() => {
    const observed = { notes: 0 }
    Object.assign(window, { offlineAudio: observed })
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) { observed.notes++; return start.apply(this, args) }
  })
  await page.goto('/')
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: '가이드 시작' }).tap()
  const guide = page.getByRole('dialog', { name: '밀고 떨어뜨리기' })
  await expect.poll(() => page.evaluate(() => (window as Window & { offlineAudio?: { notes: number } }).offlineAudio!.notes)).toBeGreaterThan(0)
  await guide.getByLabel('가이드 블록 연습 영역').tap({ position: { x: 177, y: 330 } })
  await expect(guide.locator('#guide-result')).toHaveText('착지했어요.')
  await guide.getByRole('button', { name: '가이드 닫기' }).tap()
  await expect(page.locator('#home-best')).toHaveText('0')
})
