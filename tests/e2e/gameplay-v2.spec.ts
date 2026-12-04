import { test, expect } from '@playwright/test'
import { playTour } from './tour'
import { TouchGame } from './touch'

test.beforeEach(({ browserName }, info) => {
  test.skip(browserName !== 'chromium' || info.project.name !== 'tall-touch',
    'Full runs use the Pixel Chromium CDP touch project')
})

test('each screen edge misses and the old run stays archived', async ({ page }) => {
  const legacy = JSON.stringify({ version: 1, best: 77, plays: 2, tutorial: false })
  await page.addInitScript(value => localStorage.setItem('drop.profile', value), legacy)
  await page.goto('/')
  await expect(page.locator('#home-legacy')).toHaveText('v1 BEST 77')
  await expect(page.locator('#home-best')).toHaveText('0')
  const touch = await TouchGame.attach(page)
  for (const direction of [-1, 1]) {
    await page.getByRole('button', { name: 'CLASSIC', exact: true }).tap()
    await expect.poll(() => touch.aimX(1)).not.toBeNull()
    await touch.swipe(330 * direction)
    await touch.swipe(100 * direction)
    await touch.tap()
    await expect(page.locator('#result')).toBeVisible()
    await expect(page.locator('#result-score')).toHaveText('0')
    await page.locator('#result').getByRole('button', { name: '홈으로' }).tap()
  }
  expect(await page.evaluate(() => localStorage.getItem('drop.profile'))).toBe(legacy)
  await expect(page.locator('#home-best')).toHaveText('0')
})

test('record approach and crossing respond to real touch placements', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('drop.profile.v4.standard', JSON.stringify({ version: 4, best: 10, tutorial: false })))
  await page.goto('/')
  await page.getByRole('button', { name: 'CLASSIC', exact: true }).tap()
  const touch = await TouchGame.attach(page)
  for (let n = 1; n <= 11; n++) {
    await touch.place(n, 180)
    if (n === 5) await expect(page.locator('#score')).toHaveClass('record-near')
  }
  await expect(page.locator('#landing-grade')).toHaveText('NEW BEST')
  await expect(page.locator('#score')).not.toHaveClass('record-near')
})

test('a continuous Daily touch run reaches the galaxy', async ({ page }, info) => {
  test.setTimeout(330_000)
  await playTour(page, '/?pressure=control', async model => {
    if ([1, 11, 26, 46, 71, 101].includes(model.score + 1)) {
      await page.screenshot({ path: info.outputPath(`zone-${model.zone}.png`), scale: 'css' })
    }
  })
  await page.screenshot({ path: info.outputPath('galaxy-result.png'), scale: 'css' })
  await page.getByRole('button', { name: '탑 확대' }).tap()
  await expect(page.getByRole('slider', { name: '확대된 탑의 높이' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('galaxy-result-detail.png'), scale: 'css' })
})
