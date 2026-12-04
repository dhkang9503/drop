import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { compensatedAim } from '../../src/bots/bots'
import { Game } from '../../src/engine/game'
import { ENDLESS_RULES } from '../../src/engine/rules'
import { material } from '../../src/render/palette'
import { sceneryAt } from '../../src/render/scenery'
import { seedPlay } from './seed'
import { TouchGame } from './touch'

test.use({ timezoneId: 'Asia/Seoul' })

async function screenshot(page: Page, info: TestInfo, name: string) {
  const clipped = await page.locator('.stage').evaluate(stage => {
    const bounds = stage.getBoundingClientRect()
    return [...stage.querySelectorAll('button, input, [role="progressbar"], .month-grid li')].filter(element => {
      const b = element.getBoundingClientRect()
      return b.width && b.height && (b.left < bounds.left - 1 || b.right > bounds.right + 1 || b.top < bounds.top - 1 || b.bottom > bounds.bottom + 1)
    }).map(element => element.getAttribute('aria-label') ?? element.textContent?.trim())
  })
  expect(clipped).toEqual([])
  if (info.project.name === 's25-ultra-chromium' && (name === 'banner-game' || name === 'banner-result')) {
    await page.screenshot({ path: info.outputPath(`${name}.png`), scale: 'css' })
  }
}

test('keeps controls clear of a top safe inset while preserving touch geometry', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone-webkit', 'Use a tall iPhone WebKit profile with a simulated top safe inset')
  await seedPlay(page)
  await page.goto('/')
  await page.addStyleTag({ content: '.viewport { --safe-top: 54px; --safe-bottom: 24px; }' })
  const size = page.viewportSize()!
  await page.setViewportSize({ ...size, height: size.height - 1 })
  const stage = page.locator('.stage')
  const settings = page.getByRole('button', { name: '설정' })
  await expect.poll(async () => (await stage.boundingBox())!.y).toBeGreaterThanOrEqual(54)
  expect((await settings.boundingBox())!.y).toBeGreaterThan(54)
  const initialWidth = (await stage.boundingBox())!.width
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  const touch = await TouchGame.attach(page)
  await expect.poll(async () => (await stage.boundingBox())!.y).toBeGreaterThanOrEqual(54)
  expect((await stage.boundingBox())!.width).toBeCloseTo(initialWidth, 1)
  await touch.swipe(35)
  await expect.poll(() => touch.aimX(1)).toBeCloseTo(215, 0)
  await touch.tap()
  await touch.score(1)
  const pause = page.getByRole('button', { name: '일시정지' })
  expect((await pause.boundingBox())!.y).toBeGreaterThan(54)
  await touch.aim(2, 300)
  await touch.tap()
  await expect(page.locator('#result-score')).toHaveText('1')
  const controls = (await page.locator('.result-actions').boundingBox())!
  const area = (await page.locator('.play-area').boundingBox())!
  expect(controls.y + controls.height).toBeLessThan(area.y + area.height)
})

test('fills the viewport without shrinking the playfield for the isolated banner', async ({ page }, info) => {
  await seedPlay(page)
  await page.goto('/')
  const banner = page.locator('.test-banner')
  const stage = page.locator('.stage')
  const canvas = page.locator('.scene')
  const playArea = page.locator('.play-area')
  const small = info.project.name === 'se-webkit'
  await expect(banner).toBeHidden()
  const initialStage = (await stage.boundingBox())!
  const fullCanvas = (await canvas.boundingBox())!
  expect(fullCanvas).toEqual({ x: 0, y: 0, ...page.viewportSize()! })
  await page.getByRole('button', { name: '설정' }).tap()
  await expect(banner).toBeHidden()
  await page.getByRole('button', { name: '닫기', exact: true }).tap()
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  const touch = await TouchGame.attach(page)
  const game = (await stage.boundingBox())!
  expect(await canvas.boundingBox()).toEqual(fullCanvas)
  expect(game.width).toBeCloseTo(initialStage.width, 2)
  expect(game.height).toBeCloseTo(initialStage.height, 2)
  expect(game.width / game.height).toBeCloseTo(360 / 640, 4)
  if (info.project.name === 's25-ultra-chromium') expect(game.width).toBeCloseTo(fullCanvas.width, 1)
  await expect.poll(() => touch.aimX(1)).not.toBeNull()
  const faceRatio = await canvas.evaluate((surface: HTMLCanvasElement, rgb) => {
    const field = document.querySelector('.stage')!.getBoundingClientRect()
    const horizontal = surface.width / surface.clientWidth
    const vertical = surface.height / surface.clientHeight
    const x = Math.round((field.x + field.width / 2) * horizontal)
    const y = Math.round((field.y + 207 * field.height / 640) * vertical)
    const c = surface.getContext('2d')!
    const count = (data: Uint8ClampedArray) => {
      let pixels = 0
      for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - rgb[0]) + Math.abs(data[i + 1] - rgb[1]) + Math.abs(data[i + 2] - rgb[2]) <= 2) pixels++
      return pixels
    }
    return (count(c.getImageData(0, y, surface.width, 1).data) / horizontal) /
      (count(c.getImageData(x, 0, 1, surface.height).data) / vertical)
  }, material(1).face.match(/\d+/g)!.map(Number))
  const expectedFaceRatio = (144 - 26 * .3) / (26 * .71 - 1.3)
  expect(Math.abs(faceRatio / expectedFaceRatio - 1)).toBeLessThan(.06)
  if (small) await expect(banner).toBeHidden()
  else {
    await expect(banner).toBeVisible()
    const box = (await banner.boundingBox())!
    const area = (await playArea.boundingBox())!
    expect([box.width, box.height]).toEqual([320, 50])
    expect(box.y - area.y - area.height).toBeGreaterThanOrEqual(11.99)
    expect(await canvas.evaluate((surface: HTMLCanvasElement) => {
      const c = surface.getContext('2d')!
      const a = c.getImageData(1, surface.height - 2, 1, 1).data
      const b = c.getImageData(surface.width - 2, surface.height - 2, 1, 1).data
      return a.slice(0, 3).some(Boolean) && b.slice(0, 3).some(Boolean)
    })).toBe(true)
    await screenshot(page, info, 'banner-game')
    const point = { x: box.x + 95, y: box.y + 9 }
    await page.touchscreen.tap(point.x, point.y)
    await touch.event('touchStart', [point])
    await touch.event('touchMove', [{ x: point.x + 80, y: point.y }])
    await touch.event('touchEnd')
    await page.touchscreen.tap(4, point.y)
    expect(await touch.aimX(1)).toBeCloseTo(180, 0)
    const origin = { x: game.x + game.width * .2, y: Math.min(game.y + game.height, area.y + area.height) - 10 }
    const end = { x: origin.x + 84, y: box.y + 6 }
    await touch.event('touchStart', [origin])
    await touch.event('touchMove', [{ x: origin.x + 35, y: origin.y }])
    await touch.event('touchMove', [end])
    await touch.event('touchEnd')
    const expected = 180 + (end.x - origin.x) * 360 / game.width
    await expect.poll(async () => Math.abs((await touch.aimX(1) ?? Infinity) - expected)).toBeLessThan(2)
    await touch.score(0)
    expect(page.url()).toBe(new URL('/', String(info.project.use.baseURL)).href)
  }
  await touch.place(1, 180)
  await touch.aim(2, 285)
  await touch.tap()
  await expect(page.locator('#result-score')).toHaveText('1')
  expect(await canvas.boundingBox()).toEqual(fullCanvas)
  expect((await stage.boundingBox())!.width).toBeCloseTo(game.width, 2)
  if (small) await expect(banner).toBeHidden()
  else {
    await expect(banner).toBeVisible()
    const controls = (await page.locator('.result-actions').boundingBox())!
    const area = (await playArea.boundingBox())!
    expect(controls.y + controls.height).toBeLessThan(area.y + area.height)
    await screenshot(page, info, 'banner-result')
    if (info.project.name === 's25-ultra-chromium') {
      await page.setViewportSize({ width: 412, height: 893 })
      await expect.poll(() => canvas.boundingBox()).toEqual({ x: 0, y: 0, width: 412, height: 893 })
      expect((await stage.boundingBox())!.width).toBeCloseTo(game.width, 2)
      await page.getByRole('button', { name: '다시 플레이' }).tap()
      await expect(page.locator('#aim-arrows i').first()).toBeVisible()
      await expect(page.locator('#aim-timer')).not.toHaveAttribute('data-band', 'ready')
      await touch.swipe(40)
      await expect.poll(async () => Math.abs((await touch.aimX(1) ?? Infinity) - 220)).toBeLessThan(2)
      await touch.tap()
      await touch.score(1)
      await page.getByRole('button', { name: '일시정지' }).tap()
    }
  }
  await page.getByRole('button', { name: '홈으로' }).tap()
  await expect(banner).toBeHidden()
  await page.getByRole('button', { name: '기록', exact: true }).tap()
  await expect(banner).toBeHidden()
})

test('records a full play across midnight and opens the calendar from home', async ({ page }, info) => {
  test.setTimeout(50_000)
  await seedPlay(page)
  await page.clock.setFixedTime(new Date('2028-02-29T14:58:00Z'))
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }))
  await page.goto('/')
  const home = page.locator('#home')
  await expect(home.getByRole('button')).toHaveCount(3)
  await expect(home).not.toContainText(/BEST|JOURNEY|CLASSIC|DAILY|이어서/)
  await screenshot(page, info, 'home')
  const play = () => page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  const calendar = () => page.getByRole('button', { name: '기록', exact: true }).tap()
  const close = () => page.getByRole('button', { name: '기록 닫기' }).tap()
  const quit = async () => {
    await page.getByRole('button', { name: '일시정지' }).tap()
    await page.getByRole('button', { name: '홈으로' }).tap()
  }
  await play()
  const touch = await TouchGame.attach(page)
  await touch.score(0)
  await touch.place(1, 180)
  expect(await page.evaluate(() => localStorage.getItem('drop.records.v6'))).toBeNull()
  await quit()

  await play()
  await touch.score(0)
  for (let n = 1; n <= 3; n++) await touch.place(n, 180)
  await touch.aim(4, 180)
  const feedback = await page.evaluateHandle(() => {
    const bonus = document.querySelector('#timer-bonus')!
    const combo = document.querySelector('#landing-combo')!
    const seen = { bonus: false, combo: false }
    const observer = new MutationObserver(() => {
      seen.bonus ||= bonus.textContent === '+1s' && bonus.getClientRects().length > 0
      seen.combo ||= combo.textContent === 'COMBO ×3' && combo.getClientRects().length > 0
    })
    observer.observe(document.querySelector('#hud')!, {
      subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'],
    })
    return { seen, observer }
  })
  await touch.tap()
  await touch.score(4)
  await expect.poll(() => feedback.evaluate(({ seen }) => seen)).toEqual({ bonus: true, combo: true })
  await feedback.evaluate(({ observer }) => observer.disconnect())
  await feedback.dispose()
  await page.clock.setFixedTime(new Date('2028-02-29T15:01:00Z'))
  await touch.aim(5, 285)
  await touch.tap()
  await expect(page.locator('#result')).toBeVisible()
  await expect(page.locator('#result-score')).toHaveText('4')
  await expect(page.locator('#result-label')).toHaveText('새 최고 기록')
  await screenshot(page, info, 'result')
  await page.getByRole('button', { name: '공유', exact: true }).tap()
  const share = page.getByRole('dialog', { name: '결과 공유' })
  await expect(share.getByRole('textbox', { name: '게임 주소' })).toHaveValue('https://drop.dhkang9503.workers.dev/')
  const [image] = await Promise.all([page.waitForEvent('download'), share.getByRole('button', { name: 'PNG 이미지 저장' }).tap()])
  expect(image.suggestedFilename()).toBe('DROP-4-blocks.png')
  await share.getByRole('button', { name: '닫기', exact: true }).tap()
  await expect(share).toBeHidden()
  await page.getByRole('button', { name: '다시 플레이' }).tap()
  await touch.score(0)
  await touch.place(1, 180)
  await quit()
  await calendar()
  await expect(page.locator('#calendar-month')).toHaveText('2028년 3월')
  await expect(page.locator('#all-best')).toHaveText('4')
  await expect(page.locator('#month-best')).toHaveText('4')
  await expect(page.locator('li[aria-current="date"] strong')).toHaveText('4')
  await expect(page.getByRole('button', { name: '다음 달' })).toBeDisabled()
  await expect(page.locator('.month-grid [aria-disabled="true"]')).toHaveCount(30)
  await screenshot(page, info, 'calendar')
  await page.getByRole('button', { name: '이전 달' }).tap()
  await expect(page.locator('#calendar-month')).toHaveText('2028년 2월')
  await expect(page.locator('#month-best')).toHaveText('1')
  await expect(page.locator('li[aria-label^="2028-02-29"] strong')).toHaveText('1')
  await screenshot(page, info, 'calendar-previous')
  await page.getByRole('button', { name: '다음 달' }).tap()
  await expect(page.getByRole('button', { name: '다음 달' })).toBeDisabled()
  await page.clock.setFixedTime(new Date('2028-03-31T15:01:00Z'))
  await expect(page.getByRole('button', { name: '다음 달' })).toBeEnabled()
  await close()
  await page.reload()
  await play()
  await touch.score(0)
})

test('hands the prepared PNG to native share once and gives a retry path for failures', async ({ page }, info) => {
  test.skip(!['se-webkit', 's25-ultra-chromium'].includes(info.project.name), 'Exercise native sharing adapters in both browser engines')
  await page.addInitScript(() => {
    const state = {
      calls: 0, activation: false, title: '', text: '', url: '', file: '', size: '',
      clipboardDenied: false, copied: '', settle: (name: string): void => { throw new Error(name) },
    }
    Object.assign(window, { shareProbe: state })
    Object.defineProperty(navigator, 'canShare', { value: () => true })
    Object.defineProperty(navigator, 'share', { value: (data: ShareData) => {
      state.calls++
      state.activation = navigator.userActivation.isActive
      state.title = data.title!
      state.text = data.text!
      state.url = data.url!
      const file = data.files![0]
      state.file = `${file.name} · ${file.type}`
      void file.slice(16, 24).arrayBuffer().then(buffer => {
        const size = new DataView(buffer)
        state.size = `${size.getUint32(0)}×${size.getUint32(4)}`
      })
      return new Promise<void>((resolve, reject) => {
        state.settle = name => name ? reject(new DOMException('', name)) : resolve()
      })
    } })
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (value: string) => {
      if (state.clipboardDenied) throw new DOMException('', 'NotAllowedError')
      state.copied = value
    } } })
  })
  await seedPlay(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  const touch = await TouchGame.attach(page)
  const finishOne = async () => {
    await touch.place(1, 170)
    await touch.aim(2, 285)
    await touch.tap()
    await expect(page.locator('#result-score')).toHaveText('1')
  }
  await finishOne()
  const share = page.getByRole('button', { name: '공유', exact: true })
  const options = page.getByRole('dialog', { name: '결과 공유' })
  const probe = await page.evaluateHandle(() => Reflect.get(window, 'shareProbe'))
  await share.tap()
  await expect.poll(() => probe.evaluate(state => state.size)).toBe('1080×1350')
  await share.tap()
  await expect.poll(() => probe.evaluate(state => ({ calls: state.calls, activation: state.activation,
    title: state.title, text: state.text, url: state.url, file: state.file }))).toEqual({
    calls: 1, activation: true, title: 'DROP', text: '1 BLOCKS · SUNSET', url: 'https://drop.dhkang9503.workers.dev/',
    file: 'DROP-1-blocks.png · image/png',
  })
  await probe.evaluate(state => state.settle('AbortError'))
  await expect(options).toBeHidden()
  await share.tap()
  await expect.poll(() => probe.evaluate(state => state.calls)).toBe(2)
  await probe.evaluate(state => state.settle('NotAllowedError'))
  await expect(options).toBeVisible()
  await options.getByRole('button', { name: '링크 복사' }).tap()
  await expect(options.getByRole('status')).toHaveText('게임 링크를 복사했어요.')
  expect(await probe.evaluate(state => state.copied)).toBe('https://drop.dhkang9503.workers.dev/')
  await probe.evaluate(state => { state.clipboardDenied = true })
  await options.getByRole('button', { name: '링크 복사' }).tap()
  await expect(options.getByRole('status')).toHaveText('주소를 길게 눌러 복사하세요.')
  await expect(options.getByRole('textbox')).toBeFocused()
  await options.getByRole('button', { name: '닫기', exact: true }).tap()
  await expect(options).toBeHidden()
  await page.getByRole('button', { name: '다시 플레이' }).tap()
  await finishOne()
  await expect(page.locator('#result-label')).toHaveText('완성된 탑')
  await share.tap()
  await expect.poll(() => probe.evaluate(state => state.calls)).toBe(3)
  await probe.evaluate(state => state.settle(''))
  await expect(options).toBeHidden()
  await probe.dispose()
})

test('pause protects a live timer and a timeout drops exactly once', async ({ page }, info) => {
  await seedPlay(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  const touch = await TouchGame.attach(page)
  await touch.place(1, 180)
  const timer = page.locator('#aim-timer')
  await expect(timer).toBeVisible()
  await touch.aim(2, 285)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const pause = page.getByRole('dialog', { name: '일시정지' })
  await expect(pause).toBeVisible()
  const fraction = () => timer.evaluate(node => node.style.getPropertyValue('--timer-spent'))
  const before = await fraction()
  await screenshot(page, info, 'pause')
  await page.waitForTimeout(350)
  expect(await fraction()).toBe(before)
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.bringToFront()
  await page.waitForFunction(() => !document.hidden && document.hasFocus())
  if (info.project.name === 'galaxy-chromium') await page.evaluate(() => {
    // Some Chromium touch sequences deliver pointerup without a compatibility click.
    document.addEventListener('click', event => {
      if ((event.target as Element).closest('[data-action="resume"]')) event.stopImmediatePropagation()
    }, true)
  })
  await pause.getByRole('button', { name: '계속하기' }).tap()
  await expect(pause).toBeHidden()
  await page.waitForFunction(() => document.querySelector('#aim-timer')?.getAttribute('data-band') === 'spent', undefined, { timeout: 9000 })
  await expect(page.locator('#result')).toBeVisible()
  await expect(page.locator('#result-score')).toHaveText('1')
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('drop.replay.v6.recent')!).drops.map((drop: { timing: { automatic: boolean } }) => drop.timing.automatic))).toEqual([false, true])
})

test('plays across scenery transitions and accepts native touch during a crossfade', async ({ page }, info) => {
  test.skip(!['iphone-webkit', 'pixel-chromium'].includes(info.project.name), 'One complete run per engine')
  test.setTimeout(160_000)
  await seedPlay(page)
  await page.goto('/')
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  const touch = await TouchGame.attach(page)
  const model = new Game(ENDLESS_RULES)
  model.start({ seed: 107, mode: 'normal', pressure: 'standard' })
  let gusts = 0
  for (let n = 1; n <= 44; n++) {
    const aim = compensatedAim(model)
    await touch.aim(n, aim, model.active?.flight?.weight)
    if (model.active?.flight?.wind) {
      const hint = page.locator('#aim-instruction')
      if (++gusts === 1) {
        await expect(hint).toHaveText('낙하 중 바람 방향으로 밀려요')
        const timer = await page.locator('#aim-timer').evaluate(node => ({
          max: Number(node.getAttribute('aria-valuemax')), now: Number(node.getAttribute('aria-valuenow')),
        }))
        expect(timer.max - timer.now).toBeLessThan(1400)
      } else await expect(hint).toBeHidden()
    }
    if ((n - 1) % 10 === 0) {
      await expect(page.locator('#hud-zone')).toHaveText(sceneryAt(n - 1).label)
      await screenshot(page, info, `world-${n - 1}`)
    }
    if (n === 10) {
      const start = await touch.stagePoint(160, 340)
      const left = await touch.stagePoint(136, 340)
      const right = await touch.stagePoint(184, 340)
      const sample = auditTransition(page)
      const nextAim = page.waitForFunction(() => document.querySelector('#score')?.textContent === '10' &&
        !document.querySelector('#aim-timer')?.hasAttribute('hidden'))
      await touch.tap()
      await nextAim
      const from = (await touch.aimX(11))!
      const dx = from < 180 ? 24 : -24
      await touch.event('touchStart', [start])
      await touch.event('touchMove', [dx > 0 ? right : left])
      await touch.event('touchEnd')
      await expect.poll(async () => Math.abs((await touch.aimX(11) ?? Infinity) - from - dx)).toBeLessThan(2)
      const observed = await sample
      expect(observed.overlaps).toEqual([])
      expect(observed.firstFraction).toBeGreaterThanOrEqual(0)
      expect(observed.firstFraction).toBeLessThan(6)
      expect(observed.framesWithFeedback).toBeGreaterThan(0)
      expect(observed.skyColors).toBeGreaterThan(3)
      expect(observed.clockDuringBlend).toBe(true)
      expect(observed.swipeDuringBlend).toBe(true)
      await info.attach('transition-frames', { body: JSON.stringify(observed), contentType: 'application/json' })
    } else await touch.tap()
    await touch.score(n)
    model.aimBy(aim - model.active!.x)
    model.drop()
    model.tick(model.fallDuration + model.cameraMs + .000001)
    expect(model.score).toBe(n)
  }
  await expect(page.locator('#hud-zone')).toHaveText('CLOUDS')
  await expect(page.locator('#aim-timer')).toBeVisible()
  const next = model.active!
  await touch.aim(45, next.flight!.wind < 0 ? 80 : 280, next.flight?.weight)
  await touch.tap()
  await expect(page.locator('#result')).toBeVisible()
  await expect(page.locator('#result-score')).toHaveText('44')
  expect(gusts).toBeGreaterThan(5)
  await screenshot(page, info, 'galaxy-result')
  expect(errors).toEqual([])
})

function auditTransition(page: Page) {
  type Sample = { firstFraction: number; overlaps: string[]; framesWithFeedback: number; skyColors: number; clockDuringBlend: boolean; swipeDuringBlend: boolean }
  return page.evaluate(() => new Promise<Sample>(resolve => {
    const score = document.querySelector('#score')!
    const nodes = ['#score', '#aim-timer', '#timer-bonus', '#landing-grade', '#landing-combo', '.hud-world', '.hud-pause']
      .map(selector => document.querySelector<HTMLElement>(selector)!)
    const overlap = new Set<string>()
    const colors = new Set<string>()
    const sky = document.querySelector<HTMLCanvasElement>('.scene')!.getContext('2d')!
    let start: number | undefined
    let firstFraction = -1
    let framesWithFeedback = 0
    let clockDuringBlend = false
    let swipeDuringBlend = false
    const observeSwipe = (event: PointerEvent) => {
      if (start !== undefined && performance.now() - start < 950 && event.isTrusted && event.pointerType === 'touch') swipeDuringBlend = true
    }
    document.addEventListener('pointermove', observeSwipe)
    const frame = (now: number) => {
      if (score.textContent === '10') {
        start ??= now
        const rects = nodes.map(node => node.getBoundingClientRect())
        if (rects.every(r => r.width)) framesWithFeedback++
        if (firstFraction < 0 && rects[1].width) firstFraction = parseFloat(nodes[1].style.getPropertyValue('--timer-spent'))
        if (rects[1].width && now - start < 800 && parseFloat(nodes[1].style.getPropertyValue('--timer-spent')) > 0) clockDuringBlend = true
        colors.add(sky.getImageData(7, 7, 1, 1).data.join(','))
        rects.forEach((a, i) => rects.slice(i + 1).forEach((b, j) => {
          if (a.width && b.width && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
            overlap.add(`${nodes[i].id || nodes[i].className}/${nodes[i + j + 1].id || nodes[i + j + 1].className}`)
          }
        }))
        if (now - start > 1000) {
          document.removeEventListener('pointermove', observeSwipe)
          resolve({ firstFraction, overlaps: [...overlap], framesWithFeedback, skyColors: colors.size, clockDuringBlend, swipeDuringBlend })
          return
        }
      }
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }))
}
