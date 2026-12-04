import { _android as android, type Locator, type Page } from 'playwright'
import { expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { Game } from '../../src/engine/game'
import { ENDLESS_RULES } from '../../src/engine/rules'

const [apk, output = 'work/android-monetization'] = process.argv.slice(2)
if (!apk) throw new Error('Usage: tsx scripts/android/monetization-smoke.ts <debug.apk> [output-directory]')
mkdirSync(output, { recursive: true })
const pkg = 'com.dhkang9503.drop.debug'
const adb = (...args: string[]) => execFileSync('adb', args, { timeout: args[0] === 'install' ? 150_000 : 60_000 })
const shell = (...args: string[]) => adb('shell', ...args).toString().trim()
const timeout = 60_000
android.setDefaultTimeout(timeout)
const [device] = await android.devices()
if (!device) throw new Error('Android emulator is required')

async function open(mock?: string) {
  shell('am', 'force-stop', pkg)
  shell('am', 'start', '-n', `${pkg}/com.dhkang9503.drop.MainActivity`, ...(mock ? ['--es', 'drop_mock_billing', mock] : []))
  let pid = ''
  await expect.poll(() => {
    pid = shell(`pidof ${pkg} || true`).split(/\s+/)[0]
    return pid
  }, { timeout }).toMatch(/^\d+$/)
  const page = await (await device.webView({ socketName: `webview_devtools_remote_${pid}` })).page()
  await expect(page.getByRole('button', { name: 'PLAY', exact: true })).toBeVisible({ timeout })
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

async function verifyBanner() {
  const page = await open()
  await page.evaluate(() => {
    const original = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = function (values) {
      if (values instanceof Uint32Array && values.length === 1) { values[0] = 107; return values }
      return original(values)
    }
  })
  const viewport = page.locator('.viewport')
  await expect(page.locator('.native-ad-space')).toBeHidden()
  await tap(page, page.getByRole('button', { name: 'PLAY', exact: true }))
  await expect(page.locator('.native-ad-space')).toBeVisible()
  await tap(page, page.getByRole('button', { name: 'Pause', exact: true }))
  // The attribute is set only by the native SDK's onAdLoaded callback.
  await expect(viewport).toHaveAttribute('data-native-ad-loaded', '', { timeout: 90_000 })
  await tap(page, page.getByRole('button', { name: 'Resume', exact: true }))

  const stage = (await page.locator('.stage').boundingBox())!
  const ratio = await page.evaluate(() => devicePixelRatio)
  const point = (x: number, y: number) => [String(Math.round((stage.x + stage.width * x / 360) * ratio)),
    String(Math.round((stage.y + stage.height * y / 640) * ratio))]
  shell('input', 'tap', ...point(180, 330))
  await expect(page.locator('#score')).toHaveText('1')
  const game = new Game(ENDLESS_RULES)
  game.start({ seed: 107, mode: 'normal', pressure: 'standard' })
  game.drop()
  game.tick(game.fallDuration + game.cameraMs + .01)
  await expect(page.locator('#aim-timer')).toBeVisible()
  const dx = 295 - game.active!.x
  if (Math.abs(dx) > 2) {
    const x = dx < 0 ? 335 : 25
    shell('input', 'swipe', ...point(x, 290), ...point(x + dx, 290), '130')
  }
  writeFileSync(`${output}/native-test-banner.png`, adb('exec-out', 'screencap', '-p'))
  shell('input', 'tap', ...point(180, 330))
  await expect(page.locator('#result-score')).toHaveText('1')
  await expect(viewport).toHaveAttribute('data-native-ad-loaded', '')
  await expect(page.locator('.native-ad-space')).toBeVisible()
  console.log('The native Google test banner loaded and remained visible on the result screen.')
}

async function verifyMockPurchase() {
  const mock = await open('success')
  await tap(mock, mock.getByRole('button', { name: 'Settings', exact: true }))
  await tap(mock, mock.getByRole('button', { name: 'Test purchase', exact: true }))
  await expect(mock.locator('#buy-ads')).toHaveText('Purchased')
  await tap(mock, mock.getByRole('button', { name: 'Close', exact: true }))
  await tap(mock, mock.getByRole('button', { name: 'PLAY', exact: true }))
  await expect(mock.locator('.native-ad-space')).toBeHidden()
  console.log('Native Mock Billing removed the banner area after a successful test purchase.')
}

try {
  shell('cmd', 'connectivity', 'airplane-mode', 'disable')
  shell('svc', 'wifi', 'enable')
  expect(adb('install', '--no-streaming', '-r', apk).toString()).toContain('Success')
  const errors: unknown[] = []
  for (const verify of [verifyBanner, verifyMockPurchase]) {
    try { await verify() }
    catch (error) { errors.push(error); console.error(error) }
  }
  if (errors.length) throw new AggregateError(errors, 'Native monetization smoke checks failed')
} finally { await device.close() }
