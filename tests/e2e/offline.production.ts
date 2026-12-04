import { test, expect } from '@playwright/test'
import { TouchGame } from './touch'

test('a production offline reload keeps the calendar and starts a fresh game', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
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
  await page.getByRole('button', { name: '일시정지' }).tap()
  await page.getByRole('button', { name: '홈으로' }).tap()
  await page.getByRole('button', { name: '기록', exact: true }).tap()
  await expect(page.locator('#all-best')).toHaveText('2')
  expect(errors).toEqual([])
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
  await page.getByRole('button', { name: '가이드', exact: true }).tap()
  const guide = page.getByRole('dialog', { name: '밀고 떨어뜨리기' })
  await expect.poll(() => page.evaluate(() => (window as Window & { offlineAudio?: { notes: number } }).offlineAudio!.notes)).toBeGreaterThan(0)
  await guide.getByLabel('가이드 블록 연습 영역').tap({ position: { x: 177, y: 330 } })
  await expect(guide.locator('#guide-result')).toHaveText('착지했어요.')
  await page.getByRole('button', { name: '가이드 닫기' }).tap()
  await page.getByRole('button', { name: '기록', exact: true }).tap()
  await expect(page.locator('#all-best')).toHaveText('—')
})
