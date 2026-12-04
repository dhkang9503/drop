import { test, expect, type Page } from '@playwright/test'
import type { AdScreen } from '../../src/platform/monetization'
import { OFFICIAL_SITE } from '../../src/share-link'
import { TouchGame } from '../e2e/touch'
import { seedPlay } from '../e2e/seed'

const settings = (page: Page) => page.getByRole('button', { name: 'Settings', exact: true }).tap()
const close = (page: Page) => page.getByRole('button', { name: 'Close', exact: true }).tap()
const play = (page: Page) => page.getByRole('button', { name: 'PLAY', exact: true }).tap()
const adSpace = (page: Page) => page.locator('.native-ad-space')
const bannerRequests = (page: Page) => page.evaluate(() => (window as Window & { adScreens?: AdScreen[] }).adScreens ?? [])
async function dimensions(page: Page) {
  const box = (await page.locator('.stage').boundingBox())!
  return { width: box.width, height: box.height }
}

test('Android settings offer the three official legal and support links', async ({ page }) => {
  await page.goto('/?mockBilling=offline')
  await settings(page)
  const links = page.getByRole('navigation', { name: 'Legal and support' })
  await expect(links.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', `${OFFICIAL_SITE}privacy.html`)
  await expect(links.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute('href', `${OFFICIAL_SITE}terms.html`)
  const support = links.getByRole('link', { name: 'Support', exact: true })
  await expect(support).toHaveAttribute('href', `${OFFICIAL_SITE}support.html`)
  await page.route(`${OFFICIAL_SITE}support.html`, route => route.fulfill({ body: 'DROP Support' }))
  await support.tap()
  await expect(page).toHaveURL(`${OFFICIAL_SITE}support.html`)
})

test('separates the reserved native slot from touch, preserves it through a result and retry', async ({ page }) => {
  await seedPlay(page)
  await page.addInitScript(() => {
    const adScreens: AdScreen[] = []
    Object.assign(window, { adScreens })
    addEventListener('drop:test-ad-screen', event => adScreens.push((event as CustomEvent<AdScreen>).detail))
  })
  await page.goto('/?mockBilling=success')
  await expect(adSpace(page)).toBeHidden()
  const home = await dimensions(page)
  await play(page)
  await expect(adSpace(page)).toBeVisible()
  expect(await dimensions(page)).toEqual(home)
  await adSpace(page).tap()
  const touch = await TouchGame.attach(page)
  await touch.score(0)
  await touch.place(1, 180)
  await touch.aim(2, 283)
  await touch.tap()
  await expect(page.locator('#result-score')).toHaveText('1')
  await expect(adSpace(page)).toBeVisible()
  expect(await dimensions(page)).toEqual(home)
  const actions = (await page.locator('.result-actions').boundingBox())!
  const space = (await adSpace(page).boundingBox())!
  expect(actions.y + actions.height).toBeLessThan(space.y)
  await page.getByRole('button', { name: 'Play again' }).tap()
  await touch.score(0)
  expect((await bannerRequests(page)).map(({ showBanner }) => showBanner)).toEqual([false, true])
  await expect(page.locator('.test-banner')).toHaveCount(0)
})

test('purchase removes the reserve for the next run, survives relaunch and revokes on refund', async ({ page }, info) => {
  await page.goto('/?mockBilling=success')
  await play(page)
  const free = await dimensions(page)
  await page.getByRole('button', { name: 'Pause', exact: true }).tap()
  await expect(adSpace(page)).toBeVisible()
  await page.getByRole('button', { name: 'Home', exact: true }).tap()
  await settings(page)
  await expect(page.locator('#monetization')).toContainText('Enjoy DROP without ads. Forever.')
  await expect(page.locator('#ad-privacy')).toBeVisible()
  await page.screenshot({ path: info.outputPath('remove-ads-mock.png'), scale: 'css' })
  await page.getByRole('button', { name: 'Test purchase', exact: true }).tap()
  await expect(page.locator('#buy-ads')).toHaveText('Purchased')
  await expect(page.locator('#buy-ads')).toBeDisabled()
  await close(page)
  await play(page)
  await expect(adSpace(page)).toBeHidden()
  expect(await dimensions(page)).toEqual(free)

  await page.goto('/?mockBilling=offline')
  await settings(page)
  await expect(page.locator('#buy-ads')).toHaveText('Purchased')
  await page.getByRole('button', { name: 'Restore Purchases' }).tap()
  await expect(page.locator('#purchase-status')).toContainText('Play Store unavailable.')
  await expect(page.locator('#buy-ads')).toHaveText('Purchased')
  await page.goto('/?mockBilling=refund')
  await settings(page)
  await page.getByRole('button', { name: 'Restore Purchases' }).tap()
  await expect(page.locator('#purchase-status')).toContainText('No purchases to restore.')
  await close(page)
  await play(page)
  await expect(adSpace(page)).toBeVisible()
})

for (const [mode, status] of [['pending', 'Payment pending.'], ['cancelled', 'Purchase cancelled.'],
  ['failed', 'Purchase failed.']] as const) {
  test(`${mode} does not remove ads or interrupt play`, async ({ page }) => {
    await page.goto(`/?mockBilling=${mode}`)
    await settings(page)
    await page.getByRole('button', { name: 'Test purchase', exact: true }).tap()
    await expect(page.locator('#purchase-status')).toContainText(status)
    await expect(page.locator('#buy-ads')).not.toHaveText('Purchased')
    if (mode === 'pending') await expect(page.locator('#buy-ads')).toBeDisabled()
    await close(page)
    await play(page)
    await expect(adSpace(page)).toBeVisible()
    await expect(page.locator('#monetization')).toBeHidden()
  })
}

test('restores ownership and exposes no price if the store is unavailable', async ({ page }) => {
  await page.goto('/?mockBilling=offline')
  await settings(page)
  await expect(page.locator('#buy-ads')).toHaveText('Unavailable')
  await expect(page.locator('#buy-ads')).toBeDisabled()
  await page.goto('/?mockBilling=success')
  await settings(page)
  await page.getByRole('button', { name: 'Restore Purchases' }).tap()
  await expect(page.locator('#purchase-status')).toContainText('Purchase restored.')
  await expect(page.locator('#buy-ads')).toHaveText('Purchased')
})
