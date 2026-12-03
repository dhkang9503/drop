import { test, expect } from '@playwright/test'
import { TouchGame } from './touch'

test('production shell plays, saves and starts Daily after an offline reload', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const response = await page.goto('/')
  expect(response?.status()).toBe(200)
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await expect(page.getByRole('heading', { name: 'DROP' })).toBeVisible()
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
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
