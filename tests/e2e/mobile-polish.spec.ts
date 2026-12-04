import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { DEFAULT_MUSIC_VOLUME } from '../../src/audio/sound'
import { TouchGame } from './touch'

async function snapshot(page: Page, info: TestInfo, name: string) {
  const clipped = await page.locator('.stage').evaluate(stage => {
    const edge = stage.getBoundingClientRect()
    return Array.from(stage.querySelectorAll('button, input, [role="progressbar"]')).filter(element => {
      const b = element.getBoundingClientRect()
      return b.width && b.height && (b.left < edge.left - 1 || b.right > edge.right + 1 || b.top < edge.top - 1 || b.bottom > edge.bottom + 1)
    }).map(element => element.textContent?.trim())
  })
  expect(clipped, `${name} active controls fit within the stage`).toEqual([])
  await page.screenshot({ path: info.outputPath(`${name}.png`), scale: 'css' })
}

test('touch walkthrough covers home, guide, timeout, pause, share, settings and Daily', async ({ page }, info) => {
  test.setTimeout(65_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  // Exercise the file fallback where the native share service and clipboard are unavailable.
  await page.addInitScript(() => {
    Object.defineProperties(navigator, { share: { value: undefined }, clipboard: { value: undefined } })
  })
  await page.goto('/?seed=107')
  await snapshot(page, info, 'home')
  await page.getByRole('button', { name: '가이드 시작' }).tap()
  const guide = page.getByRole('dialog', { name: '밀고 떨어뜨리기' })
  await guide.getByLabel('가이드 블록 연습 영역').tap({ position: { x: 140, y: 300 } })
  await expect(guide.locator('#guide-result')).toHaveText('착지했어요.')
  await snapshot(page, info, 'guide')
  await page.getByRole('button', { name: '가이드 닫기' }).tap()

  await page.getByRole('button', { name: 'CLASSIC', exact: true }).tap()
  const touch = await TouchGame.attach(page)
  await page.evaluate(() => {
    document.querySelector('canvas.scene')!.addEventListener('pointermove', event => {
      const pointer = event as PointerEvent
      if (pointer.isTrusted) document.body.dataset.source = pointer.pointerType
    })
  })
  await touch.swipe(49)
  await expect.poll(() => touch.aimX(1)).toBeGreaterThan(220)
  await touch.score(0)
  await expect(page.locator('body')).toHaveAttribute('data-source', 'touch')
  await touch.place(1, 180)
  const timer = page.locator('#aim-timer')
  await expect(timer).toBeVisible()
  await page.getByRole('button', { name: '일시정지' }).tap()
  await expect(page.getByRole('dialog', { name: '일시정지' })).toBeVisible()
  const spent = await timer.evaluate(node => node.style.getPropertyValue('--timer-spent'))
  await snapshot(page, info, 'pause')
  await page.waitForTimeout(300)
  expect(await timer.evaluate(node => node.style.getPropertyValue('--timer-spent'))).toBe(spent)
  await page.getByRole('button', { name: '계속하기' }).tap()
  await touch.aim(2, 285)
  await page.waitForFunction(() => document.querySelector('#aim-timer')?.getAttribute('data-band') === 'spent', undefined, { timeout: 9000 })
  await expect(page.locator('#result-score')).toHaveText('1')
  await expect(page.locator('#result')).toBeVisible()
  await snapshot(page, info, 'result')
  const [shared] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '공유', exact: true }).tap()])
  expect(shared.suggestedFilename()).toBe('DROP-result.txt')
  await expect(page.locator('#share-status')).toHaveText('결과를 파일로 저장했습니다.')
  await page.getByRole('button', { name: '다시 플레이' }).tap()
  await touch.score(0)
  await page.getByRole('button', { name: '일시정지' }).tap()
  await page.getByRole('button', { name: '홈으로' }).tap()

  await page.getByRole('button', { name: '설정' }).tap()
  const settings = page.getByRole('dialog', { name: '설정' })
  await expect(settings.locator('.build-info')).toContainText('DROP v0.6.0')
  await settings.getByRole('slider', { name: '음악 음량' }).tap({ position: { x: 74, y: 14 } })
  await expect(settings.getByRole('slider', { name: '음악 음량' })).not.toHaveValue(String(DEFAULT_MUSIC_VOLUME))
  await snapshot(page, info, 'settings')
  await settings.getByRole('button', { name: '닫기' }).tap()
  await page.getByRole('button', { name: 'DAILY', exact: true }).tap()
  await touch.place(1, 180)
  await expect(page.locator('#mode')).toHaveText('DAILY BEST')
  await snapshot(page, info, 'daily')
  expect(errors).toEqual([])
})

test('Journey HUD keeps every feedback lane separate during the passive award', async ({ page }, info) => {
  await page.goto('/?pressure=relaxed&seed=107')
  await page.getByRole('button', { name: /^JOURNEY/ }).tap()
  const touch = await TouchGame.attach(page)
  for (let n = 1; n < 8; n++) await touch.place(n, 180)
  await touch.aim(8, 180)

  const frames = page.evaluate(() => new Promise<{ simultaneous: number; overlaps: string[]; firstAimFraction: number; bands: number }>(resolve => {
    const score = document.querySelector('#score')!
    const elements = ['#score', '#aim-timer', '#timer-bonus', '#stage-dots', '#landing-grade', '#landing-combo', '#stage-clear', '.hud-world', '.hud-pause']
      .map(selector => document.querySelector<HTMLElement>(selector)!)
    const timer = elements[1]
    const overlaps = new Set<string>()
    const blends = new Set<string>()
    let simultaneous = 0
    let firstAimFraction = -1
    let started: number | undefined
    const tick = (now: number) => {
      if (score.textContent === '8') {
        started ??= now
        const boxes = elements.map(el => el.getBoundingClientRect())
        if (boxes.every(b => b.width > 0 && b.height > 0)) simultaneous++
        if (firstAimFraction < 0 && boxes[1].width > 0) firstAimFraction = parseFloat(timer.style.getPropertyValue('--timer-spent'))
        const sky = document.querySelector<HTMLElement>('.viewport')!.style.getPropertyValue('--sky-edge')
        if (sky.startsWith('color-mix')) blends.add(sky)
        boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b, offset) => {
          if (a.width && b.width && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
            overlaps.add(`${elements[i].id || elements[i].className}/${elements[i + offset + 1].id || elements[i + offset + 1].className}`)
          }
        }))
        if (now - started > 950) return resolve({ simultaneous, overlaps: [...overlaps], firstAimFraction, bands: blends.size })
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }))
  await touch.tap()
  await expect(page.locator('#mode')).toHaveText('JOURNEY 2/6')
  await expect(page.locator('#clear-stars')).toHaveText('★★★')
  await snapshot(page, info, 'stage-transition')
  // A real tap through the award starts block nine while it is still on screen.
  const award = (await page.locator('#stage-clear').boundingBox())!
  await page.touchscreen.tap(award.x + award.width / 2, award.y + award.height / 2)
  await expect(page.locator('#aim-timer')).toBeHidden({ timeout: 1000 })
  const measured = await frames
  expect(measured.simultaneous).toBeGreaterThan(0)
  expect(measured.overlaps).toEqual([])
  expect(measured.firstAimFraction).toBe(0)
  expect(measured.bands).toBeGreaterThan(3)
  await info.attach('transition-frame-audit', { body: JSON.stringify(measured), contentType: 'application/json' })
})
