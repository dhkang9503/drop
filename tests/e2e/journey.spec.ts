import { test, expect } from '@playwright/test'
import { Game } from '../../src/engine/game'
import { aimLimit } from '../../src/engine/pressure'
import { JOURNEY_RULES, WORLDS } from '../../src/engine/journey'
import { compensatedAim } from '../../src/bots/bots'
import { TouchGame } from './touch'

test('touches all six Journey environments and revisits a checkpoint, postcards and tower', async ({ page }, info) => {
  test.skip(!['tall-touch', 'iphone-webkit'].includes(info.project.name), 'One full Journey run per engine')
  test.setTimeout(235_000)
  const applicationErrors: string[] = []
  page.on('pageerror', error => applicationErrors.push(error.message))
  // The long flow exercises every timed world. The dedicated pressure test covers the Standard deadline.
  await page.goto('/?pressure=relaxed&seed=107')
  await page.screenshot({ path: info.outputPath('home.png'), scale: 'css' })
  await page.getByRole('button', { name: /^JOURNEY/ }).tap()
  const seed = await page.evaluate(() => JSON.parse(localStorage.getItem('drop.journey.v4.lab.relaxed.seed107')!).checkpoints[0].seed as number)
  let touch = await TouchGame.attach(page)
  const model = new Game(JOURNEY_RULES)
  model.start({ seed, mode: 'journey' })
  let choiceCount = 0
  let windCaptured = false
  let materialCaptured = false
  for (let n = 1; n <= 48; n++) {
    if (model.phase === 'CHOOSING') {
      await expect(page.locator('#choice')).toBeVisible()
      await expect(page.locator('#aim-timer')).toBeHidden()
      const choice = choiceCount++ % 2 ? 'small' : 'large'
      if (choiceCount === 1) await page.screenshot({ path: info.outputPath('choice.png'), scale: 'css' })
      await page.locator(`[data-action="${choice}"]`).tap()
      model.choose(choice)
    }
    const { weight, wind } = model.active!.flight!
    if (n === 25) {
      // Aim away immediately: a slow runner must not get an automatic success before the deliberate miss.
      await expect.poll(() => touch.aimX(n, weight)).not.toBeNull()
      await touch.swipe(-327)
      await touch.tap()
      await expect(page.locator('#result')).toBeVisible()
      await expect(page.locator('#result-score')).toHaveText('24')
      await page.getByRole('button', { name: '이 스테이지 재도전' }).tap()
      await touch.score(24)
      await page.waitForTimeout(1050)
      const elapsedAim = Number((await page.locator('#aim-timer').getAttribute('aria-valuetext'))?.match(/\d+/)?.[0])
      await page.reload()
      touch = await TouchGame.attach(page)
      await page.getByRole('button', { name: /^JOURNEY.*이어가기/ }).tap()
      await touch.score(24)
      const resumedAim = Number((await page.locator('#aim-timer').getAttribute('aria-valuetext'))?.match(/\d+/)?.[0])
      expect(resumedAim).toBeLessThanOrEqual(elapsedAim)
    }
    await touch.aim(n, compensatedAim(model), weight)
    if ((n - 1) % 8 === 0) {
      const world = WORLDS[model.zone]
      await expect(page.locator('#hud-zone')).toHaveText(world.label)
      await expect(page.locator('#aim-timer')).toHaveAttribute('aria-valuemax',
        String(aimLimit(model.zone, 'relaxed', n !== 1)))
      await page.screenshot({ path: info.outputPath(`world-${model.zone}-${world.label.toLowerCase()}.png`), scale: 'css' })
    }
    if (wind && !windCaptured) {
      await expect(page.locator('#wind-label')).toContainText('바람')
      await expect(page.locator('#wind-hint')).toBeVisible()
      await expect(page.locator('#flight')).toHaveCount(0)
      await page.screenshot({ path: info.outputPath('wind.png'), scale: 'css' })
      windCaptured = true
    }
    if (weight !== 'normal' && wind && !materialCaptured) {
      await page.screenshot({ path: info.outputPath('wind-material.png'), scale: 'css' })
      materialCaptured = true
    }
    const stageComplete = n % 8 === 0
    if (stageComplete && n !== 48) {
      // Observe all short-lived details in one rendered frame, even when the runner is busy.
      const [reveal] = await Promise.all([
        page.waitForFunction(() => {
          const clear = document.querySelector<HTMLElement>('#stage-clear')!
          const timer = document.querySelector<HTMLElement>('#aim-timer')!
          if (clear.hidden || timer.hidden) return false
          const bounds = clear.getBoundingClientRect()
          return {
            stars: document.querySelector('#clear-stars')?.textContent,
            filled: document.querySelectorAll('#stage-dots .filled').length,
            passThrough: document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)?.matches('canvas.scene'),
          }
        }, undefined, { timeout: 8000 }),
        touch.tap(),
      ])
      expect(await reveal.jsonValue()).toEqual({ stars: '★★★', filled: 0, passThrough: true })
      await reveal.dispose()
      if (n === 8) await page.screenshot({ path: info.outputPath('unlock.png'), scale: 'css' })
    } else await touch.tap()
    await touch.score(n)
    // Pixel sampling guides the touch. Replay the committed coordinate to avoid accumulating sampling error.
    const aim = await page.evaluate(final => {
      const raw = final
        ? JSON.parse(localStorage.getItem('drop.journey.v4.lab.relaxed.seed107')!).recent
        : JSON.parse(localStorage.getItem('drop.live.v4.lab.relaxed.seed107')!).replay
      return raw.drops.at(-1).x as number
    }, n === 48)
    model.aimBy(aim - model.active!.x)
    model.drop()
    model.tick(model.fallDuration + model.cameraMs + .000001)
    model.skipClear()
    expect(model.score).toBe(n)
  }
  expect(choiceCount).toBeGreaterThan(0)
  expect(windCaptured).toBe(true)
  await expect(page.locator('#result')).toBeVisible()
  await expect(page.locator('#result-label')).toHaveText('여정 완료')
  await expect(page.locator('#result-award')).toHaveText('Milky Way · ★★★')
  await expect(page.locator('#result-score')).toHaveText('48')
  await page.screenshot({ path: info.outputPath('result.png'), scale: 'css' })
  await page.getByRole('button', { name: '탑 저장' }).tap()
  await expect(page.locator('#share-status')).toContainText('갤러리에 저장')
  await page.getByRole('button', { name: '탑 확대' }).tap()
  await expect(page.getByRole('slider', { name: '확대된 탑의 높이' })).toBeVisible()
  await page.getByRole('button', { name: '홈으로' }).tap()
  await expect(page.locator('#home-best')).toHaveText('0')
  await page.getByRole('button', { name: '탑 갤러리' }).tap()
  await page.getByRole('button', { name: /48층/ }).tap()
  await page.getByRole('button', { name: '확대 보기' }).tap()
  await expect(page.getByRole('slider', { name: '확대된 탑의 높이' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('gallery.png'), scale: 'css' })
  await page.getByRole('button', { name: '목록으로' }).tap()
  await page.getByRole('button', { name: '닫기' }).tap()
  await page.getByRole('button', { name: '풍경', exact: true }).tap()
  for (const world of WORLDS) await expect(page.getByRole('button', { name: world.postcard })).toBeEnabled()
  await page.getByRole('button', { name: 'Milky Way' }).tap()
  await expect(page.getByRole('heading', { name: 'Milky Way' })).toBeVisible()
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: '이미지 공유' }).tap()
  const image = await dl
  expect(image.suggestedFilename()).toBe('DROP-Milky-Way.png')
  await image.saveAs(info.outputPath('DROP-Milky-Way.png'))
  const data = await page.evaluate(() => JSON.parse(localStorage.getItem('drop.usage.v2.lab.relaxed.seed107')!))
  expect(data.person.events.length).toBe(0)
  expect(data.automation.events.filter((e: {kind: string}) => e.kind === 'stage-clear')).toHaveLength(6)
  expect(applicationErrors).toEqual([])
})

test('motion and music are independent and settings survive a reload', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '설정' }).tap()
  await page.getByRole('button', { name: /모션 감소/ }).tap()
  await page.getByRole('button', { name: /배경음악/ }).tap()
  await expect(page.locator('.stage')).toHaveAttribute('data-motion', 'reduce')
  await page.getByRole('button', { name: '환경과 블록 도움말' }).tap()
  await expect(page.getByRole('dialog', { name: '환경과 블록' })).toContainText('가벼운 유리')
  await page.reload()
  await page.getByRole('button', { name: '설정' }).tap()
  await expect(page.getByRole('button', { name: /모션 감소/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: /배경음악/ })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('button', { name: /효과음/ })).toHaveAttribute('aria-pressed', 'true')
})
