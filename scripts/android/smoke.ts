import { _android as android, type Page, type Locator } from 'playwright'
import { expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ENDLESS_RULES, distanceFor, heightFor } from '../../src/engine/rules'
import { Game } from '../../src/engine/game'
import { material } from '../../src/render/palette'
import { CAMEO_KEY } from '../../src/storage/cameo'
import release from '../../android-release.json'

const apk = process.argv[2]
if (!apk) throw new Error('Usage: tsx scripts/android/smoke.ts <debug.apk> [output-directory] [earlier-fixed.apk]')
const output = process.argv[3] ?? 'work/android-smoke'
const earlier = process.argv[4]
mkdirSync(output, { recursive: true })
const storeScreens = join(output, 'play-store-screens')
const captureStore = process.env.DROP_CAPTURE_STORE_SCREENS === 'true'

const pkg = 'com.draftlabs.drop.debug'
const component = `${pkg}/com.draftlabs.drop.MainActivity`
const adb = (...args: string[]) => execFileSync('adb', args, { timeout: 45_000 })
const shell = (...args: string[]) => adb('shell', ...args).toString().trim()
async function captureStoreScreen(page: Page, name: string, settle = 180) {
  if (!captureStore) return
  // The WebView DOM can update before the emulator compositor presents that frame.
  await page.waitForTimeout(settle)
  mkdirSync(storeScreens, { recursive: true })
  writeFileSync(join(storeScreens, `${name}.png`), adb('exec-out', 'screencap', '-p'))
}
const seed = 107
const planned = new Game(ENDLESS_RULES)
planned.start({ seed, mode: 'normal', pressure: 'standard' })
const appTimeout = 45_000
const buildTools = join(process.env.ANDROID_HOME ?? '', 'build-tools/35.0.0')
const screen = process.env.DROP_ANDROID_TEST_SCREEN ?? '1080x2340'
const density = process.env.DROP_ANDROID_TEST_DENSITY ?? '420'

function metadata(path: string) {
  const inspect = (tool: string, ...args: string[]) =>
    execFileSync(join(buildTools, tool), [...args, path], { timeout: 45_000 }).toString()
  const [packageLine] = inspect('aapt', 'dump', 'badging').split('\n')
  expect(packageLine).toContain(`name='${pkg}'`)
  const version = packageLine.match(/versionName='([^']+)'/)?.[1]
  const code = Number(packageLine.match(/versionCode='(\d+)'/)?.[1])
  const build = createHash('sha256').update(readFileSync(path)).digest('hex')
  const signer = inspect('apksigner', 'verify', '--print-certs').match(/^Signer #1 certificate SHA-256 digest: ([a-f0-9]{64})$/m)?.[1]
  expect(signer).toBeDefined()
  return { version, code, build, signer }
}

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
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus(),
    undefined, { timeout: appTimeout })
  return { page, shellLaunchMs: Number(launch.match(/TotalTime:\s*(\d+)/)?.[1] ?? 0), readyMs: Math.round(performance.now() - start) }
}

async function openSettings(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await expect(async () => {
    if (!await dialog.isVisible()) await tap(page, page.getByRole('button', { name: 'Settings' }))
    await expect(dialog).toBeVisible({ timeout: 1500 })
  }).toPass({ timeout: 15_000 })
}

async function resumeFromBackground(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Pause' })
  await expect(dialog).toBeVisible()
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus(),
    undefined, { timeout: appTimeout })
  await expect(async () => {
    if (await dialog.isVisible()) await tap(page, dialog.getByRole('button', { name: 'Resume', exact: true }))
    await expect(dialog).toBeHidden({ timeout: 1500 })
  }).toPass({ timeout: 15_000 })
}

async function verifyRecord(page: Page) {
  await tap(page, page.getByRole('button', { name: 'Records', exact: true }))
  await expect(page.getByRole('dialog', { name: 'Records' })).toBeVisible()
  await expect(page.locator('#all-best')).toHaveText('10')
  await expect(page.locator('li[aria-current="date"]')).toHaveAccessibleName(/10 blocks · FOREST/)
}

async function playSoak(page: Page) {
  const pid = shell('pidof', pkg)
  const started = performance.now()
  const pssKb = () => Number(shell('dumpsys', 'meminfo', pkg).match(/TOTAL PSS:\s*(\d+)/)?.[1]) || null
  const initialPssKb = pssKb()
  let games = 0
  do {
    await tap(page, page.getByRole('button', { name: 'Play again', exact: true }))
    await expect(page.locator('#score')).toHaveText('0')
    await drop(page)
    await expect(page.locator('#score')).toHaveText('1')
    await expect(page.locator('#aim-timer')).toBeVisible()
    await swipe(page, 290)
    await drop(page)
    await expect(page.locator('#result')).toBeVisible({ timeout: 40_000 })
    expect(Number(await page.locator('#result-score').textContent())).toBeGreaterThanOrEqual(1)
    games++
  } while (performance.now() - started < 5 * 60 * 1000)
  expect(shell('pidof', pkg)).toBe(pid)
  return { games, milliseconds: Math.round(performance.now() - started), initialPssKb, finalPssKb: pssKb() }
}

try {
  const candidate = metadata(apk)
  expect([candidate.version, candidate.code]).toEqual([release.version, release.versionCode])
  const baseline = earlier ? metadata(earlier) : candidate
  if (earlier) {
    expect(candidate.signer).toBe(baseline.signer)
    expect(candidate.build).not.toBe(baseline.build)
    expect(candidate.code).toBeGreaterThanOrEqual(baseline.code)
  }
  shell('wm', 'size', screen)
  shell('wm', 'density', density)
  shell('input', 'keyevent', '82')
  shell('settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed')
  shell('cmd', 'connectivity', 'airplane-mode', 'enable')
  expect(shell('settings', 'get', 'global', 'airplane_mode_on')).toBe('1')
  const cutout = 'com.android.internal.display.cutout.emulation.hole'
  const hasCutoutOverlay = process.env.DROP_ANDROID_TEST_CUTOUT !== 'off' &&
    shell('cmd', 'overlay', 'list', 'android').includes(cutout)
  if (hasCutoutOverlay) shell('cmd', 'overlay', 'enable-exclusive', '--user', '0', '--category', cutout)
  expect(adb('install', '-r', earlier ?? apk).toString()).toContain('Success')
  shell('am', 'force-stop', pkg)
  const { page, shellLaunchMs, readyMs } = await open()
  expect(new URL(page.url()).hostname).toBe('localhost')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  if (hasCutoutOverlay) {
    await expect.poll(() => page.locator('html').evaluate(element =>
      parseFloat(getComputedStyle(element).getPropertyValue('--native-safe-top')))).toBeGreaterThan(0)
  }
  expect(await page.evaluate(async () => !('serviceWorker' in navigator) ||
    (await navigator.serviceWorker.getRegistrations()).length === 0)).toBe(true)
  await captureStoreScreen(page, '01-home', 900)

  await openSettings(page)
  await expect(page.locator('.build-info')).toContainText(`DROP v${baseline.version}`)
  await expect(page.getByRole('button', { name: 'Haptics' })).toHaveAttribute('aria-pressed', 'true')
  shell('input', 'keyevent', '4')
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden()
  const nativeFeedback = await page.evaluateHandle(seed => {
    const calls = { haptics: 0, notes: 0, cameo: false }
    new MutationObserver(records => {
      calls.cameo ||= records.some(record => [...record.addedNodes].some(node =>
        node instanceof Element && node.matches('.mischievous-block')))
    }).observe(document.querySelector('.stage')!, { childList: true })
    Math.random = () => 0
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
  const instruction = page.locator('#aim-instruction')
  const timer = page.locator('#aim-timer')
  const timerTip = page.locator('#aim-timer-tip')
  await expect(instruction).toHaveText('Swipe to move')
  if (!earlier) {
    await expect(timerTip).toBeVisible()
    await expect(timerTip).toHaveText('The bar shows time left to aim, and the block drops automatically at zero.')
    const gauge = (await timer.boundingBox())!
    const tip = (await timerTip.boundingBox())!
    const gesture = (await instruction.boundingBox())!
    expect(tip.y).toBeGreaterThan(gauge.y + gauge.height)
    expect(gesture.y).toBeGreaterThan(tip.y + tip.height)
  }
  await captureStoreScreen(page, '02-swipe-to-move')
  shell('input', 'keyevent', '3')
  shell('am', 'start', '-W', '-n', component)
  await resumeFromBackground(page)
  shell('input', 'keyevent', '223')
  await expect.poll(() => shell('dumpsys', 'power'), { timeout: 15_000 }).toMatch(/mWakefulness=Asleep/)
  shell('input', 'keyevent', '224')
  shell('wm', 'dismiss-keyguard')
  await resumeFromBackground(page)
  await expect(instruction).toHaveText('Swipe to move')
  const banner = page.locator('.native-ad-space')
  await expect(banner).toBeVisible()
  const layout = await page.evaluate(() => {
    const area = document.querySelector('.play-area')!.getBoundingClientRect()
    const slot = document.querySelector('.native-ad-space')!.getBoundingClientRect()
    return { playBottom: area.bottom, bannerTop: slot.top }
  })
  expect(layout.playBottom).toBeCloseTo(layout.bannerTop, 0)
  expect((await page.locator('.stage').boundingBox())!.width).toBeCloseTo(await page.evaluate(() => innerWidth), 0)
  await tap(page, banner)
  await expect(page.locator('#score')).toHaveText('0')

  await swipe(page, 35)
  await expect(instruction).toHaveText('Tap to drop')
  if (!earlier) await expect(timerTip).toBeVisible()
  await expect.poll(() => activeCenter(page, 1)).toBeCloseTo(215, 0)
  await captureStoreScreen(page, '03-tap-to-drop')
  await swipe(page, -35)
  await expect.poll(() => activeCenter(page, 1)).toBeCloseTo(180, 0)
  await drop(page)
  await expect(page.locator('#score')).toHaveText('1')
  await expect(timerTip).toBeHidden()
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
  if (captureStore) {
    await expect(page.locator('#feedback')).toBeVisible()
    await expect(page.locator('#landing-grade')).toHaveText('PERFECT')
    await captureStoreScreen(page, '04-perfect', 80)
  }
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
  if (captureStore) {
    // Let the scenery crossfade finish before capturing the live run.
    await page.waitForTimeout(1200)
    await expect(page.locator('#hud-zone')).toBeVisible()
    await captureStoreScreen(page, '05-forest')
  }
  await aim(page, 295)
  shell('input', 'keyevent', '4')
  await expect(page.getByRole('dialog', { name: 'Pause' })).toBeVisible()
  await captureStoreScreen(page, '06-pause')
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
  await expect.poll(() => nativeFeedback.evaluate(calls => calls.haptics)).toBe(11)
  await expect.poll(() => nativeFeedback.evaluate(calls => calls.notes)).toBeGreaterThan(0)
  expect(await nativeFeedback.evaluate(calls => calls.cameo)).toBe(false)
  const actions = (await page.locator('.result-actions').boundingBox())!
  expect(actions.y + actions.height).toBeLessThan(layout.bannerTop)
  writeFileSync(`${output}/result.png`, adb('exec-out', 'screencap', '-p'))
  await captureStoreScreen(page, '07-result')

  await tap(page, page.getByRole('button', { name: 'Share', exact: true }))
  await expect.poll(() => shell('dumpsys', 'activity', 'activities'), { timeout: appTimeout }).toMatch(/ChooserActivity/)
  const png = shell('run-as', pkg, 'find', 'cache/drop-share', '-name', 'DROP-10-blocks.png').split('\n')[0]
  expect(png).toMatch(/^cache\/drop-share\//)
  const bytes = adb('exec-out', 'run-as', pkg, 'cat', png)
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1350])
  writeFileSync(`${output}/share-card.png`, bytes)
  shell('input', 'keyevent', '4')
  await expect(page.getByRole('dialog', { name: 'Share result' })).toBeHidden()
  await expect.poll(() => shell('run-as', pkg, 'find', 'cache/drop-share', '-name', 'DROP-10-blocks.png')).toBe('')
  // The cancelled share can clear its cache before DROP's window can receive touch again.
  await page.waitForFunction(() => document.visibilityState === 'visible' && document.hasFocus(),
    undefined, { timeout: appTimeout })
  const play = page.getByRole('button', { name: 'PLAY', exact: true })
  await expect(async () => {
    if (!await play.isVisible()) await tap(page, page.getByRole('button', { name: 'Home', exact: true }))
    await expect(play).toBeVisible({ timeout: 1500 })
  }).toPass({ timeout: 15_000 })
  await verifyRecord(page)
  await captureStoreScreen(page, '08-records')
  shell('input', 'keyevent', '4')
  await expect(page.getByRole('dialog', { name: 'Records' })).toBeHidden()
  await openSettings(page)
  for (const name of ['Music', 'Sound effects', 'Haptics']) {
    const toggle = page.getByRole('button', { name, exact: true })
    await tap(page, toggle)
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  }
  shell('input', 'keyevent', '4')
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden()
  await tap(page, page.getByRole('button', { name: 'PLAY', exact: true }))
  planned.start({ seed, mode: 'normal', pressure: 'standard' })
  if (earlier) await drop(page)
  else {
    await expect(timerTip).toBeVisible()
    // The first block is timed on repeat plays. Leave it untouched to observe the automatic drop.
    await page.waitForFunction(() => document.querySelector('#aim-timer')?.getAttribute('data-band') === 'spent',
      undefined, { timeout: 8000 })
    await expect(timerTip).toBeHidden()
  }
  await expect(page.locator('#score')).toHaveText('1')
  advancePlan()
  await aim(page, 295)
  await expect(instruction).toBeHidden()
  await drop(page)
  await expect.poll(() => nativeFeedback.evaluate(calls => calls.cameo)).toBe(true)
  await expect(page.locator('#result-score')).toHaveText('1')
  expect(await nativeFeedback.evaluate(calls => calls.haptics)).toBe(11)
  await nativeFeedback.dispose()
  const nativeSnapshot = () => shell('run-as', pkg, 'cat', 'shared_prefs/CapacitorStorage.xml')
  await expect.poll(() => shell('run-as', pkg, 'cat', 'shared_prefs/CapacitorStorage.xml')
    .replaceAll('&quot;', '"').replaceAll('\\"', '"')).toContain('"vibration":false')
  await expect.poll(() => nativeSnapshot().replaceAll('&quot;', '"')).toContain(`"${CAMEO_KEY}":"10"`)

  const persisted = nativeSnapshot()
  shell('am', 'force-stop', pkg)
  expect(adb('install', '-r', apk).toString()).toContain('Success')
  expect(nativeSnapshot()).toBe(persisted)
  const { page: restarted } = await open()
  await verifyRecord(restarted)
  shell('input', 'keyevent', '4')
  await expect(restarted.getByRole('dialog', { name: 'Records' })).toBeHidden()
  await openSettings(restarted)
  const legal = restarted.getByRole('navigation', { name: 'Legal and support' })
  await expect(legal.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', /\/privacy\.html$/)
  await expect(legal.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute('href', /\/terms\.html$/)
  await expect(legal.getByRole('link', { name: 'Support', exact: true })).toHaveAttribute('href', /\/support\.html$/)
  await expect(restarted.locator('.build-info')).toContainText(`DROP v${release.version}`)
  for (const name of ['Music', 'Sound effects', 'Haptics']) {
    await expect(restarted.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'false')
  }
  expect(await restarted.locator('#app').evaluate(element => [
    element.textContent, ...Array.from(element.querySelectorAll('[aria-label]'), child => child.getAttribute('aria-label')),
  ].join(' '))).not.toMatch(/[\uac00-\ud7a3]/)
  expect(nativeSnapshot()).toBe(persisted)
  shell('input', 'keyevent', '4')
  await expect(restarted.getByRole('dialog', { name: 'Settings' })).toBeHidden()
  const afterUpdate = await restarted.evaluateHandle(fixedSeed => {
    const status = { cameo: false }
    const random = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = function (values) {
      if (values instanceof Uint32Array && values.length === 1) { values[0] = fixedSeed; return values }
      return random(values)
    }
    Math.random = () => 0
    new MutationObserver(() => { status.cameo ||= Boolean(document.querySelector('.mischievous-block')) })
      .observe(document.querySelector('.stage')!, { childList: true })
    return status
  }, seed)
  await tap(restarted, restarted.getByRole('button', { name: 'PLAY', exact: true }))
  planned.start({ seed, mode: 'normal', pressure: 'standard' })
  await expect(restarted.locator('#aim-timer-tip')).toBeVisible()
  await drop(restarted)
  await expect(restarted.locator('#score')).toHaveText('1')
  advancePlan()
  await aim(restarted, 295)
  await expect(restarted.locator('#aim-instruction')).toBeHidden()
  await drop(restarted)
  await expect(restarted.locator('#result-score')).toHaveText('1')
  expect(await afterUpdate.evaluate(status => status.cameo)).toBe(false)
  await afterUpdate.dispose()
  await expect.poll(() => nativeSnapshot().replaceAll('&quot;', '"')).toContain(`"${CAMEO_KEY}":"9"`)

  const soak = process.env.DROP_RUN_ANDROID_SOAK === 'true' ? await playSoak(restarted) : undefined

  const proof = { platform: 'Android Emulator', sdk: shell('getprop', 'ro.build.version.sdk'), shellLaunchMs, readyMs,
    longViewport: screen, density, cutoutOverlay: hasCutoutOverlay, screenLockPause: true,
    offlineScore: 10, recordPreferencesCooldownRetained: true,
    install: earlier ? 'distinct APKs with the same certificate' : 'same signed APK', candidate, baseline,
    shareChooser: true, shareCancellationCleaned: true, png: '1080×1350', appLanguage: 'en',
    nativeHapticsCalls: 11, audioOscillators: true, soak }
  writeFileSync(`${output}/report.json`, JSON.stringify(proof, null, 2))
  console.log(JSON.stringify(proof))
} finally { await device.close() }
