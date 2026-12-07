import { _android as android, type Locator, type Page } from 'playwright'
import { expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const [apk, output = 'work/android-ads', legacyPurchaseApk] = process.argv.slice(2)
if (!apk) throw new Error('Usage: tsx scripts/android/ads-smoke.ts <debug.apk> [output-directory] [legacy-purchase.apk]')
mkdirSync(output, { recursive: true })
const pkg = 'com.draftlabs.drop.debug'
const legacyPreferences = 'shared_prefs/drop.billing.mock.xml'
const adb = (...args: string[]) => execFileSync('adb', args, { timeout: args[0] === 'install' ? 150_000 : 60_000 })
const shell = (...args: string[]) => adb('shell', ...args).toString().trim()
const timeout = 60_000
const play = (page: Page) => page.getByRole('button', { name: 'PLAY', exact: true })
android.setDefaultTimeout(timeout)
const [device] = await android.devices()
if (!device) throw new Error('Android emulator is required')

async function waitForHome(page: Page) {
  await expect(play(page)).toBeVisible({ timeout })
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus(),
    undefined, { timeout })
}

async function open(legacyPurchase = false) {
  shell('am', 'force-stop', pkg)
  const launch = shell('am', 'start', '-W', '-n', `${pkg}/com.draftlabs.drop.MainActivity`,
    ...(legacyPurchase ? ['--es', 'drop_mock_billing', 'success'] : []))
  expect(launch).toMatch(/Status:\s*ok/i)
  let pid = ''
  await expect.poll(() => {
    pid = shell(`pidof ${pkg} || true`).split(/\s+/)[0]
    return pid
  }, { timeout }).toMatch(/^\d+$/)
  const page = await (await device.webView({ socketName: `webview_devtools_remote_${pid}` })).page()
  await waitForHome(page)
  return page
}

async function tap(page: Page, locator: Locator) {
  await expect(locator).toBeVisible()
  await locator.scrollIntoViewIfNeeded()
  const b = (await locator.boundingBox())!
  const deviceRatio = await page.evaluate(() => devicePixelRatio)
  shell('input', 'tap', String(Math.round((b.x + b.width / 2) * deviceRatio)),
    String(Math.round((b.y + b.height / 2) * deviceRatio)))
}

async function tapUntilShown(page: Page, control: Locator, destination: Locator) {
  await expect(async () => {
    if (!await destination.isVisible()) await tap(page, control)
    await expect(destination).toBeVisible({ timeout: 1500 })
  }).toPass({ timeout: 15_000 })
}

async function verifyBanner() {
  const page = await open()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await tapUntilShown(page, page.getByRole('button', { name: 'Settings', exact: true }), settings)
  await expect(settings).not.toContainText(/Remove Ads|Restore Purchases/)
  await tap(page, settings.getByRole('button', { name: 'Close', exact: true }))
  await expect(settings).toBeHidden()
  const viewport = page.locator('.viewport')
  const adSpace = page.locator('.native-ad-space')
  await expect(adSpace).toBeHidden()

  // Let the native SDK load with the home screen and first-play grace running
  // normally. Let the home animation settle onto the test clock before PLAY
  // resets the game time, without reloading the Capacitor bridge.
  await page.clock.install()
  await page.evaluate(() => new Promise<void>(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  }))
  await tapUntilShown(page, play(page), adSpace)
  const timer = page.locator('#aim-timer')
  await expect(timer).toHaveAttribute('aria-valuetext', 'Ready to aim')
  await expect(viewport).toHaveAttribute('data-native-ad-loaded', '', { timeout: 90_000 })
  await expect(page.locator('#score')).toHaveText('0')
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 30_000)

  const stage = (await page.locator('.stage').boundingBox())!
  const slot = (await adSpace.boundingBox())!
  const ratio = await page.evaluate(() => devicePixelRatio)
  const x = (fraction: number) => String(Math.round((stage.x + stage.width * fraction) * ratio))
  const y = String(Math.round((stage.y + stage.height * .51) * ratio))
  const adY = String(Math.round((slot.y + 32 + 25) * ratio))
  shell('input', 'tap', x(.5), y)
  await page.clock.runFor(1500)
  await expect(page.locator('#score')).toHaveText('1')
  await expect(timer).toBeVisible()
  const touches = await page.locator('canvas.scene').evaluateHandle(element => {
    const received = { starts: 0 }
    element.addEventListener('pointerdown', () => { received.starts++ })
    return received
  })
  shell('input', 'swipe', x(.5), y, x(.5), adY, '180')
  shell('input', 'swipe', x(.5), adY, x(.5), y, '180')
  await expect.poll(() => touches.evaluate(received => received.starts)).toBe(1)
  await touches.dispose()
  await page.clock.runFor(1000)
  await expect(page.getByRole('dialog', { name: 'Pause' })).toBeHidden()
  await expect(timer).toBeVisible()
  await expect(page.locator('#score')).toHaveText('1')
  writeFileSync(`${output}/native-test-banner.png`, adb('exec-out', 'screencap', '-p'))
  // Move far from the first block and use a real tap to trigger the miss.
  shell('input', 'swipe', x(.08), y, x(.92), y, '150')
  shell('input', 'tap', x(.5), y)
  await page.clock.runFor(2500)
  await expect(page.locator('#result')).toBeVisible()
  await expect(page.locator('#result-score')).toHaveText('1')
  await expect(viewport).toHaveAttribute('data-native-ad-loaded', '')
  await expect(page.locator('.native-ad-space')).toBeVisible()
  const diagnostics = shell('logcat', '-d', '-v', 'brief', '-s', 'DropAds:I')
  expect(diagnostics).toContain('UMP update completed; canRequestAds=true')
  expect(diagnostics).toContain('Mobile Ads initialization finished')
  expect(diagnostics).toContain('Banner request started size=320x50dp')
  expect(diagnostics).toContain('Banner loaded')
  console.log('The native Google test banner stayed visible through results and kept cross-boundary touches out of the other view.')
}

async function createLegacyPurchase(legacyApk: string) {
  expect(adb('install', '--no-streaming', '-r', legacyApk).toString()).toContain('Success')
  const legacy = await open(true)
  const settings = legacy.getByRole('dialog', { name: 'Settings' })
  await tapUntilShown(legacy, legacy.getByRole('button', { name: 'Settings', exact: true }), settings)
  await tap(legacy, legacy.getByRole('button', { name: 'Test purchase', exact: true }))
  await expect(legacy.locator('#buy-ads')).toHaveText('Purchased')
  await expect.poll(() => shell(`run-as ${pkg} test -f ${legacyPreferences} && echo present || true`)).toBe('present')
}

try {
  shell('input', 'keyevent', '82')
  shell('settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed')
  shell('cmd', 'connectivity', 'airplane-mode', 'disable')
  shell('svc', 'wifi', 'enable')
  await expect.poll(() => shell('dumpsys', 'connectivity').match(/Active default network: (\d+)/)?.[1], {
    message: 'The Google emulator needs an active default network before starting the app',
    timeout,
  }).toMatch(/^\d+$/)
  if (legacyPurchaseApk) await createLegacyPurchase(legacyPurchaseApk)
  expect(adb('install', '--no-streaming', '-r', apk).toString()).toContain('Success')
  await verifyBanner()
  if (legacyPurchaseApk) {
    expect(shell(`run-as ${pkg} test ! -e ${legacyPreferences} && echo removed || true`)).toBe('removed')
    console.log('The in-place update cleared old ownership and loaded the native Google test banner.')
  }
} catch (error) {
  try { writeFileSync(`${output}/ads-smoke-failure.png`, adb('exec-out', 'screencap', '-p')) }
  catch { /* Keep the original failure when the emulator cannot take a screenshot. */ }
  throw error
} finally { await device.close() }
