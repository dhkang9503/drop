import { _android as android, type Page, type Locator } from 'playwright'
import { expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { ENDLESS_RULES, distanceFor, heightFor } from '../../src/engine/rules'
import { Game } from '../../src/engine/game'
import { material } from '../../src/render/palette'

const apk = process.argv[2]
if (!apk) throw new Error('Usage: tsx scripts/android/smoke.ts <debug.apk> [output-directory]')
const output = process.argv[3] ?? 'work/android-smoke'
mkdirSync(output, { recursive: true })

const pkg = 'com.dhkang9503.drop.debug'
const component = `${pkg}/com.dhkang9503.drop.MainActivity`
const adb = (...args: string[]) => execFileSync('adb', args, { timeout: 45_000 })
const shell = (...args: string[]) => adb('shell', ...args).toString().trim()
const seed = 107
const planned = new Game(ENDLESS_RULES)
planned.start({ seed, mode: 'normal', pressure: 'standard' })
const appTimeout = 45_000

android.setDefaultTimeout(appTimeout)
const [device] = await android.devices()
if (!device) throw new Error('An Android test device is required')

async function tap(page: Page, control: Locator) {
  await control.waitFor({ state: 'visible', timeout: appTimeout })
  const bounds = (await control.boundingBox())!
  const dpr = await page.evaluate(() => devicePixelRatio)
  shell('input', 'tap', String(Math.round(dpr * (bounds.x + bounds.width / 2))),
    String(Math.round(dpr * (bounds.y + bounds.height / 2))))
}

async function swipe(page: Page, dx: number) {
  const { x, y, width, height } = (await page.locator('.stage').boundingBox())!
  const dpr = await page.evaluate(() => devicePixelRatio)
  const start = dx < 0 ? 335 : 25
  const px = (value: number) => String(Math.round(dpr * (x + width * value / 360)))
  const py = String(Math.round(dpr * (y + height * 300 / 640)))
  shell('input', 'swipe', px(start), py, px(start + dx), py, '130')
}

async function drop(page: Page) {
  const field = (await page.locator('.stage').boundingBox())!
  const dpr = await page.evaluate(() => devicePixelRatio)
  shell('input', 'tap', String(Math.round(dpr * (field.x + field.width / 2))),
    String(Math.round(dpr * (field.y + field.height * .51))))
}

function activeCenter(page: Page, n: number) {
  const height = heightFor(n)
  const y = 500 - distanceFor(n) - height / 2
  const color = material(n).face.match(/\d+/g)!.map(Number)
  return page.locator('canvas.scene').evaluate((canvas: HTMLCanvasElement, { y, height, color }) => {
    const stage = document.querySelector('.stage')!.getBoundingClientRect()
    const view = canvas.getBoundingClientRect()
    const dpr = canvas.width / view.width
    const left = (stage.left - view.left) * dpr
    const start = Math.round(left)
    const span = Math.round(stage.width * dpr)
    const row = Math.round((stage.top - view.top + y * stage.height / 640) * canvas.height / view.height)
    const rgba = canvas.getContext('2d')!.getImageData(start, row, span, 1).data
    let first = -1
    let last = -1
    for (let px = 0; px < span; px++) {
      if (color.every((c, channel) => Math.abs(c - rgba[px * 4 + channel]) <= 2)) {
        if (first < 0) first = px
        last = px
      }
    }
    if (last - first < 4) return null
    const center = (start - left + (first + last + 1) / 2) * 360 / (stage.width * dpr)
    return center + Math.min(height * .3, (last - first + 1) * 360 / (stage.width * dpr) * .15 / .85) / 2
  }, { y, height, color })
}

async function aim(page: Page, target: number) {
  const timer = page.locator('#aim-timer')
  await page.waitForFunction(() => {
    const timer = document.querySelector<HTMLElement>('#aim-timer')!
    return !timer.hidden && timer.dataset.band !== 'spent'
  }, undefined, { timeout: 8000 })
  await expect(timer).toBeVisible()
  const x = planned.active!.x
  let dx = target - x
  // The same engine supplies the expected spawn for this fixed seed. Send every
  // adjustment and drop as Android input and check the actual visible score.
  if (Math.abs(dx) > 2 && Math.abs(dx) < 12) {
    const jog = x < 180 ? 26 : -26
    await swipe(page, jog)
    dx -= jog
  }
  if (Math.abs(dx) > 2) await swipe(page, dx)
  planned.aimBy(target - x)
}

function advancePlan() {
  planned.drop()
  planned.tick(planned.fallDuration + planned.cameraMs + .01)
}

async function open() {
  const start = performance.now()
  const launch = shell('am', 'start', '-W', '-n', component)
  expect(launch).toMatch(/Status:\s*ok/i)
  const pid = shell('pidof', pkg).split(/\s+/)[0]
  expect(pid).toMatch(/^\d+$/)
  // The package selector can momentarily return the old target after reinstall.
  const embedded = await device.webView({ socketName: `webview_devtools_remote_${pid}` })
  const page = await embedded.page()
  await page.getByRole('button', { name: 'PLAY', exact: true }).waitFor({ timeout: appTimeout })
  return { page, shellLaunchMs: Number(launch.match(/TotalTime:\s*(\d+)/)?.[1] ?? 0), readyMs: Math.round(performance.now() - start) }
}

async function openSettings(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await expect(async () => {
    if (!await dialog.isVisible()) await tap(page, page.getByRole('button', { name: 'Settings' }))
    await expect(dialog).toBeVisible({ timeout: 1500 })
  }).toPass({ timeout: 15_000 })
}

async function verifyRecord(page: Page) {
  await tap(page, page.getByRole('button', { name: 'Records', exact: true }))
  await expect(page.getByRole('dialog', { name: 'Records' })).toBeVisible()
  await expect(page.locator('#all-best')).toHaveText('10')
  await expect(page.locator('li[aria-current="date"]')).toHaveAccessibleName(/10 blocks · FOREST/)
}

try {
  shell('wm', 'size', '1080x2340')
  shell('wm', 'density', '420')
  shell('input', 'keyevent', '82')
  shell('settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed')
  shell('cmd', 'connectivity', 'airplane-mode', 'enable')
  expect(shell('settings', 'get', 'global', 'airplane_mode_on')).toBe('1')
  expect(adb('install', '-r', apk).toString()).toContain('Success')
  shell('am', 'force-stop', pkg)
  const { page, shellLaunchMs, readyMs } = await open()
  expect(new URL(page.url()).hostname).toBe('localhost')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  expect(await page.evaluate(async () => !('serviceWorker' in navigator) ||
    (await navigator.serviceWorker.getRegistrations()).length === 0)).toBe(true)

  await openSettings(page)
  await expect(page.locator('.build-info')).toContainText('DROP v0.10.0')
  await expect(page.getByRole('button', { name: 'Haptics' })).toHaveAttribute('aria-pressed', 'true')
  shell('input', 'keyevent', '4')
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden()
  const nativeFeedback = await page.evaluateHandle(seed => {
    const calls = { haptics: 0, notes: 0 }
    const random = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = function (values) {
      if (values instanceof Uint32Array && values.length === 1) {
        values[0] = seed
        return values
      }
      return random(values)
    }
    const capacitor = Reflect.get(window, 'Capacitor')
    const nativePromise = capacitor.nativePromise
    capacitor.nativePromise = function (plugin: string, method: string, ...args: unknown[]) {
      if (plugin === 'Haptics') calls.haptics++
      return nativePromise.call(this, plugin, method, ...args)
    }
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) {
      calls.notes++
      return start.apply(this, args)
    }
    return calls
  }, seed)
  await tap(page, page.getByRole('button', { name: 'PLAY', exact: true }))
  await expect(page.locator('#aim-instruction')).toHaveText('Swipe to move')
  shell('input', 'keyevent', '3')
  shell('am', 'start', '-W', '-n', component)
  await expect(page.getByRole('dialog', { name: 'Pause' })).toBeVisible()
  shell('input', 'keyevent', '4')
  await expect(page.getByRole('dialog', { name: 'Pause' })).toBeHidden()
  await expect(page.locator('#aim-instruction')).toHaveText('Swipe to move')
  const banner = page.getByRole('complementary', { name: 'Test ad' })
  await expect(banner).toBeVisible()
  expect((await page.locator('.stage').boundingBox())!.width).toBeCloseTo(await page.evaluate(() => innerWidth), 0)
  await tap(page, banner)
  await expect(page.locator('#score')).toHaveText('0')

  await swipe(page, 35)
  await expect(page.locator('#aim-instruction')).toHaveText('Tap to drop')
  await expect.poll(() => activeCenter(page, 1)).toBeCloseTo(215, 0)
  await swipe(page, -35)
  await expect.poll(() => activeCenter(page, 1)).toBeCloseTo(180, 0)
  await drop(page)
  await expect(page.locator('#score')).toHaveText('1')
  advancePlan()
  await aim(page, 180)
  const bonus = await page.evaluateHandle(() => {
    const tag = document.querySelector('#timer-bonus')!
    const seen = { visible: false }
    new MutationObserver(() => { seen.visible ||= !tag.hasAttribute('hidden') }).observe(tag, { attributes: true })
    return seen
  })
  await drop(page)
  await expect(page.locator('#score')).toHaveText('2')
  advancePlan()
  await expect.poll(() => bonus.evaluate(value => value.visible)).toBe(true)
  await bonus.dispose()
  for (let n = 3; n <= 10; n++) {
    await aim(page, 180)
    await drop(page)
    await expect(page.locator('#score')).toHaveText(String(n))
    advancePlan()
  }
  await expect(page.locator('#hud-zone')).toHaveText('FOREST')
  await aim(page, 295)
  shell('input', 'keyevent', '4')
  await expect(page.getByRole('dialog', { name: 'Pause' })).toBeVisible()
  const timer = page.locator('#aim-timer')
  const remaining = await timer.getAttribute('aria-valuenow')
  await new Promise(resolve => setTimeout(resolve, 350))
  expect(await timer.getAttribute('aria-valuenow')).toBe(remaining)

  shell('input', 'keyevent', '3')
  await new Promise(resolve => setTimeout(resolve, 500))
  shell('am', 'start', '-W', '-n', component)
  await expect(page.getByRole('dialog', { name: 'Pause' })).toBeVisible()
  expect(await timer.getAttribute('aria-valuenow')).toBe(remaining)
  shell('input', 'keyevent', '4')
  await expect(page.getByRole('dialog', { name: 'Pause' })).toBeHidden()
  await drop(page)
  await expect(page.locator('#result')).toBeVisible({ timeout: appTimeout })
  await expect(page.locator('#result-score')).toHaveText('10')
  await expect(page.locator('#result-zone')).toHaveText('FOREST')
  await expect.poll(() => nativeFeedback.evaluate(calls => calls.haptics)).toBeGreaterThan(0)
  await expect.poll(() => nativeFeedback.evaluate(calls => calls.notes)).toBeGreaterThan(0)
  await nativeFeedback.dispose()
  writeFileSync(`${output}/result.png`, adb('exec-out', 'screencap', '-p'))

  await tap(page, page.getByRole('button', { name: 'Share', exact: true }))
  await expect.poll(() => shell('dumpsys', 'activity', 'activities'), { timeout: appTimeout }).toMatch(/ChooserActivity/)
  const png = shell('run-as', pkg, 'find', 'cache/drop-share', '-name', 'DROP-10-blocks.png').split('\n')[0]
  expect(png).toMatch(/^cache\/drop-share\//)
  const bytes = adb('exec-out', 'run-as', pkg, 'cat', png)
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1350])
  writeFileSync(`${output}/share-card.png`, bytes)
  shell('input', 'keyevent', '4')
  await expect(page.getByRole('dialog', { name: 'Share result' })).toBeHidden()
  await tap(page, page.getByRole('button', { name: 'Home', exact: true }))
  await verifyRecord(page)
  shell('input', 'keyevent', '4')
  await expect(page.getByRole('dialog', { name: 'Records' })).toBeHidden()
  await openSettings(page)
  await tap(page, page.getByRole('button', { name: 'Haptics' }))
  await expect(page.getByRole('button', { name: 'Haptics' })).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => shell('run-as', pkg, 'cat', 'shared_prefs/CapacitorStorage.xml')
    .replaceAll('&quot;', '"').replaceAll('\\"', '"')).toContain('"vibration":false')

  const persisted = shell('run-as', pkg, 'cat', 'shared_prefs/CapacitorStorage.xml')
  shell('am', 'force-stop', pkg)
  expect(adb('install', '-r', apk).toString()).toContain('Success')
  expect(shell('run-as', pkg, 'cat', 'shared_prefs/CapacitorStorage.xml')).toBe(persisted)
  const { page: restarted } = await open()
  await verifyRecord(restarted)
  shell('input', 'keyevent', '4')
  await expect(restarted.getByRole('dialog', { name: 'Records' })).toBeHidden()
  await openSettings(restarted)
  await expect(restarted.getByRole('button', { name: 'Haptics' })).toHaveAttribute('aria-pressed', 'false')

  const proof = { platform: 'Android Emulator', sdk: shell('getprop', 'ro.build.version.sdk'), shellLaunchMs, readyMs,
    longViewport: '1080×2340', offlineScore: 10, recordAndPreferencesRetained: true, reinstall: 'same signed APK',
    shareChooser: true, png: '1080×1350', appLanguage: 'en', nativeHapticsCalls: true, audioOscillators: true }
  writeFileSync(`${output}/report.json`, JSON.stringify(proof, null, 2))
  console.log(JSON.stringify(proof))
} finally { await device.close() }
