import { expect, test, type Locator, type Page } from '@playwright/test'
import { CAMEO_KEY } from '../../src/storage/cameo'
import { seedPlay } from './seed'
import { TouchGame } from './touch'

function overlaps(a: NonNullable<Awaited<ReturnType<Locator['boundingBox']>>>, b: typeof a) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

async function openWithExistingBest(page: Page) {
  await seedPlay(page)
  await page.addInitScript(() => {
    Math.random = () => .99
    const key = 'drop.records.v6'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
      version: 6, days: [{ day: '2026-01-01', score: 2, rules: 6 }],
    }))
  })
  await page.goto('/?cameo=always')
}

test('a failed landing peeks from the far edge without blocking a touch retry', async ({ page }, info) => {
  await openWithExistingBest(page)
  await page.getByRole('button', { name: '설정' }).tap()
  await page.locator('#sound').tap()
  await expect(page.locator('#sound')).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: '닫기', exact: true }).tap()
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  const touch = await TouchGame.attach(page)
  const cameo = page.locator('.mischievous-block')
  await touch.place(1, 180)
  await expect(cameo).toHaveCount(0)
  await touch.aim(2, 282)
  await touch.tap()
  await expect(cameo).toHaveAttribute('data-edge', 'left')
  await expect(page.locator('#result')).toBeHidden()
  const animationTime = await cameo.evaluate(element => {
    const peek = element.getAnimations()[0]
    peek.pause()
    peek.currentTime = 1170
    return peek.effect?.getTiming().duration
  })
  expect(animationTime).toBe(1450)
  await expect(page.locator('#result-score')).toHaveText('1')
  await expect(page.locator('#result')).toBeVisible()
  await expect(cameo).toHaveCSS('pointer-events', 'none')
  await expect(cameo).toHaveAttribute('aria-hidden', 'true')
  const character = (await cameo.boundingBox())!
  const actions = (await page.locator('.result-actions').boundingBox())!
  expect(overlaps(character, actions)).toBe(false)
  const banner = await page.locator('.test-banner').boundingBox()
  if (banner) expect(overlaps(character, banner)).toBe(false)
  if (info.project.name === 's25-ultra-chromium') {
    await page.screenshot({ path: info.outputPath('mischievous-block.png'), scale: 'css' })
  }
  await page.getByRole('button', { name: '다시 플레이' }).tap()
  await expect(cameo).toHaveCount(0)
  await touch.score(0)
  await page.reload()
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  expect(await page.evaluate(key => localStorage.getItem(key), CAMEO_KEY)).toBe('10')
  await touch.place(1, 180)
  await touch.aim(2, 78)
  await touch.tap()
  await expect(page.locator('#result')).toBeVisible()
  await expect(cameo).toHaveCount(0)
  expect(await page.evaluate(key => localStorage.getItem(key), CAMEO_KEY)).toBe('9')
})

test('reduced motion keeps a still expression and home clears it immediately', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openWithExistingBest(page)
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  const touch = await TouchGame.attach(page)
  await touch.place(1, 180)
  await touch.aim(2, 78)
  await touch.tap()
  const cameo = page.locator('.mischievous-block')
  await expect(cameo).toHaveAttribute('data-edge', 'right')
  const properties = await cameo.evaluate(element => {
    const [fade, ...others] = element.getAnimations({ subtree: true })
    fade.pause()
    fade.currentTime = 850
    return { transform: getComputedStyle(element).transform, opacity: getComputedStyle(element).opacity, others: others.length }
  })
  expect(properties).toEqual({ transform: 'none', opacity: '1', others: 0 })
  await expect(page.locator('#result')).toBeVisible()
  await page.getByRole('button', { name: '홈으로', exact: true }).tap()
  await expect(page.getByRole('button', { name: 'PLAY', exact: true })).toBeVisible()
  await expect(cameo).toHaveCount(0)
})
