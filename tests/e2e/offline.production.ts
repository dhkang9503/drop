import { test, expect } from '@playwright/test'
import { TouchGame } from './touch'

test('a production offline reload keeps the calendar and starts a fresh game', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }))
  const response = await page.goto('/')
  expect(response?.status()).toBe(200)
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  const touch = await TouchGame.attach(page)
  await touch.place(1, 180)
  await touch.place(2, 180)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: '기록', exact: true }).tap()
  await expect(page.locator('#all-best')).toHaveText('2')
  await page.getByRole('button', { name: '기록 닫기' }).tap()
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  await touch.score(0)
  await touch.place(1, 180)
  await touch.aim(2, 285)
  await touch.tap()
  await expect(page.locator('#result-score')).toHaveText('1')
  await page.getByRole('button', { name: '공유', exact: true }).tap()
  const share = page.getByRole('dialog', { name: '결과 공유' })
  const [png] = await Promise.all([page.waitForEvent('download'), share.getByRole('button', { name: 'PNG 이미지 저장' }).tap()])
  expect(png.suggestedFilename()).toBe('DROP-1-blocks.png')
  await share.getByRole('button', { name: '닫기', exact: true }).tap()
  await page.getByRole('button', { name: '홈으로' }).tap()
  await page.getByRole('button', { name: '기록', exact: true }).tap()
  await expect(page.locator('#all-best')).toHaveText('2')
  expect(errors).toEqual([])
})

test('the cached first-play instructions and procedural music work during an offline drop', async ({ page, context }, info) => {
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
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  await expect(page.locator('#aim-instruction')).toHaveText('밀어서 움직이세요')
  await expect(page.locator('.test-banner')).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as Window & { offlineAudio?: { notes: number } }).offlineAudio!.notes)).toBeGreaterThan(0)
  const touch = await TouchGame.attach(page)
  await touch.place(1, 180)
  await page.getByRole('button', { name: '일시정지' }).tap()
  await page.getByRole('button', { name: '홈으로' }).tap()
  await page.getByRole('button', { name: '기록', exact: true }).tap()
  await expect(page.locator('#all-best')).toHaveText('1')
})
