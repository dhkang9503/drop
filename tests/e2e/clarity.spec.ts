import { test, expect } from '@playwright/test'
import { TouchGame } from './touch'

test('the seven guide lessons respond to touch and leave play records alone', async ({ page }, info) => {
  test.skip(info.project.name !== 'tall-touch', 'Full guide recording uses the Pixel touch project')
  test.setTimeout(65_000)
  await page.addInitScript(() => {
    const audit = { wind: 0, suspensions: 0, ramps: [] as [number, number][] }
    Object.assign(window, { audioAudit: audit })
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) { audit.wind++; return start.apply(this, args) }
    const ramp = AudioParam.prototype.linearRampToValueAtTime
    AudioParam.prototype.linearRampToValueAtTime = function (value, time) { audit.ramps.push([value, time]); return ramp.call(this, value, time) }
    const suspend = AudioContext.prototype.suspend
    AudioContext.prototype.suspend = function () { audit.suspensions++; return suspend.call(this) }
  })
  await page.goto('/')
  await expect(page.locator('#guide-notice')).toBeVisible()
  const records = () => page.evaluate(() => Object.entries(localStorage).filter(([key]) =>
    key.startsWith('drop.profile') || key.startsWith('drop.live') || key.startsWith('drop.journey') || key.startsWith('drop.usage')))
  const before = await records()
  await page.getByRole('button', { name: '가이드 시작' }).tap()
  const guide = page.getByRole('dialog')
  const next = guide.getByRole('button', { name: '다음', exact: true })
  const result = guide.locator('#guide-result')
  const canvas = guide.getByLabel('가이드 블록 연습 영역')
  const touch = await TouchGame.attach(page)
  const move = async (distance: number) => {
    const box = (await canvas.boundingBox())!
    const point = { x: box.x + box.width * .53, y: box.y + box.height * .53 }
    await touch.event('touchStart', [point])
    await touch.event('touchMove', [{ ...point, x: point.x + box.width * distance / 360 }])
    await touch.event('touchEnd')
  }
  const drop = async () => canvas.tap({ position: { x: 177, y: 330 } })
  const windCount = () => page.evaluate(() => (window as Window & { audioAudit?: { wind: number } }).audioAudit!.wind)
  await expect(guide).toHaveAccessibleName('밀고 떨어뜨리기')
  await page.screenshot({ path: info.outputPath('guide-intro.png'), scale: 'css' })
  await move(36)
  await expect(result).toHaveText('화면을 탭해서 떨어뜨리세요.')
  await drop()
  await expect(result).toHaveText('착지했어요.')
  await next.tap()
  await expect(guide).toHaveAccessibleName('착지와 PERFECT')
  await drop()
  await expect(result).toHaveText('착지했어요.')
  await next.tap()
  await expect(guide).toHaveAccessibleName('PERFECT의 1초')
  await expect(guide.getByRole('progressbar')).toHaveCount(0)
  await page.waitForTimeout(7500)
  await expect(result).toHaveText('화면을 탭해서 떨어뜨리세요.')
  await move(-24)
  await drop()
  await expect(result).toHaveText('PERFECT · 다음 조준에 +1s')
  await next.tap()
  await guide.getByRole('button', { name: '좁은 블록' }).tap()
  await expect(guide.getByRole('button', { name: '좁은 블록' })).toHaveAttribute('aria-pressed', 'true')
  expect(await windCount()).toBe(0)
  await next.tap()
  await expect(guide).toHaveAccessibleName('흐르는 바람')
  await expect(result).toHaveText(/오른쪽.*약한 바람/)
  await expect.poll(windCount).toBe(1)
  await page.screenshot({ path: info.outputPath('wind-light.png'), scale: 'css' })
  await page.waitForTimeout(380)
  expect(await windCount()).toBe(1)
  await guide.getByRole('button', { name: '강한 바람' }).tap()
  await expect.poll(windCount).toBe(2)
  await page.screenshot({ path: info.outputPath('wind-dark.png'), scale: 'css' })
  await guide.getByRole('button', { name: '반대 방향' }).tap()
  await expect(result).toHaveText(/왼쪽.*강한 바람/)
  await expect.poll(windCount).toBe(3)
  await expect.poll(() => page.evaluate(() => {
    const ramps = (window as Window & { audioAudit?: { ramps: [number, number][] } }).audioAudit!.ramps
    return ramps.some(([value, end]) => value === 0 && ramps.some(([target, time]) => target === 1 && Math.abs(time - end) < .002))
  })).toBe(true)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(() => page.evaluate(() => (window as Window & { audioAudit?: { suspensions: number } }).audioAudit!.suspensions)).toBeGreaterThan(0)
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await next.tap()
  await guide.getByRole('button', { name: '무거운 돌' }).tap()
  await expect(result).toHaveText('낙하 0.40초')
  await page.screenshot({ path: info.outputPath('guide-heavy.png'), scale: 'css' })
  await guide.getByRole('button', { name: '가벼운 유리' }).tap()
  await expect(result).toHaveText('낙하 0.53초')
  await next.tap()
  await expect(result).toHaveText('낙하 0.58초')
  await guide.getByRole('button', { name: '지상 비교' }).tap()
  await expect(result).toHaveText('낙하 0.48초')
  await guide.getByRole('button', { name: '마치기' }).tap()
  await expect(guide).toHaveCount(0)
  expect(await records()).toEqual(before)
  await page.getByRole('button', { name: '설정' }).tap()
  await page.getByRole('button', { name: '인터랙티브 가이드' }).tap()
  await expect(guide).toHaveAccessibleName('밀고 떨어뜨리기')
  await guide.getByRole('button', { name: '가이드 닫기' }).tap()
  await page.getByRole('button', { name: 'CLASSIC', exact: true }).tap()
  await expect(page.locator('#aim-timer')).toBeVisible()
})

test('the mixer keeps slider values, app version and a returning player’s mute setting', async ({ page }, info) => {
  await page.addInitScript(() => {
    const key = 'drop.profile.v4.standard'
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 4, best: 47, plays: 3,
      settings: { sound: false, vibration: false }, tutorial: false }))
    const journey = 'drop.journey.v4.standard'
    if (!localStorage.getItem(journey)) localStorage.setItem(journey, JSON.stringify({ version: 4, music: false }))
  })
  await page.goto('/')
  await expect(page.locator('#guide-notice-text')).toHaveText('인터랙티브 가이드가 생겼어요.')
  await page.getByRole('button', { name: '안내 숨기기' }).tap()
  await page.getByRole('button', { name: '설정' }).tap()
  const settings = page.getByRole('dialog', { name: '설정' })
  await expect(settings.getByRole('button', { name: /배경 사운드/ })).toHaveAttribute('aria-pressed', 'false')
  await expect(settings.getByRole('button', { name: /^효과음/ })).toHaveAttribute('aria-pressed', 'false')
  const music = settings.getByRole('slider', { name: '음악 음량' })
  const effects = settings.getByRole('slider', { name: '효과음 음량' })
  await expect(music).toHaveValue('35')
  await expect(effects).toHaveValue('80')
  const slider = (await music.boundingBox())!
  await page.touchscreen.tap(slider.x + slider.width * .63, slider.y + slider.height / 2)
  await expect(music).not.toHaveValue('35')
  const savedMusic = await music.inputValue()
  await expect(settings.locator('.build-info')).toHaveText(/DROP v0\.5\.0[a-f\d]{7,12}|DROP v0\.5\.0local/)
  await page.screenshot({ path: info.outputPath('mixer-settings.png'), scale: 'css' })
  await page.reload()
  await expect(page.locator('#guide-notice')).toBeHidden()
  await page.getByRole('button', { name: '설정' }).tap()
  await expect(music).toHaveValue(savedMusic)
  await expect(settings.getByRole('button', { name: /배경 사운드/ })).toHaveAttribute('aria-pressed', 'false')
  await expect(settings.getByRole('button', { name: /^효과음/ })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#home-best')).toHaveText('47')
})
