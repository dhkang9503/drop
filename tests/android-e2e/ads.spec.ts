import { test, expect, type Page } from '@playwright/test'
import type { AdScreen } from '../../src/platform/ads'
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
  await page.goto('/?testAds')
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
  await page.goto('/?testAds')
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

test('settings keep the privacy entry point after the purchase controls are removed', async ({ page }) => {
  await page.addInitScript(() => {
    // An older development session may contain an owned entitlement.
    localStorage.setItem('drop.billing.dev', 'owned')
    addEventListener('drop:test-ad-privacy', () => document.documentElement.setAttribute('data-privacy-opened', ''))
  })
  await page.goto('/?testAds')
  await settings(page)
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await expect(dialog).not.toContainText(/Remove Ads|Restore Purchases/)
  await dialog.getByRole('button', { name: 'Privacy options' }).tap()
  await expect(page.locator('html')).toHaveAttribute('data-privacy-opened', '')
  await close(page)
  await play(page)
  await expect(adSpace(page)).toBeVisible()
})
