import { expect, type Page } from '@playwright/test'
import { WORLDS } from '../../src/engine/journey'
import { compensatedAim } from '../../src/bots/bots'
import { Game } from '../../src/engine/game'
import { dailySeed } from '../../src/engine/random'
import { ZONES } from '../../src/engine/rules'
import { TouchGame } from './touch'

const DAY = '2026-12-03'

// The reference model chooses touches. The page receives only real swipes and taps.
export async function playTour(page: Page, url = '/', onAim?: (game: Game) => Promise<void>) {
  await page.clock.setFixedTime(new Date(`${DAY}T12:00:00Z`))
  await page.goto(url)
  await page.getByRole('button', { name: 'DAILY', exact: true }).tap()
  const touch = await TouchGame.attach(page)
  const model = new Game()
  model.start({ seed: dailySeed(DAY), day: DAY, mode: 'daily' })
  for (let n = 1; n <= 104; n++) {
    const aim = compensatedAim(model, 1)
    if (ZONES[model.zone].start === n) {
      await expect(page.locator('#hud-zone')).toHaveText(WORLDS[model.zone].label)
      if (n > 1) await expect(page.locator('#entrance')).toContainText(WORLDS[model.zone].name)
    }
    await touch.aim(n, aim, model.active?.flight?.weight)
    await onAim?.(model)
    await touch.tap()
    await touch.score(n)
    model.aimBy(aim - model.active!.x)
    model.drop()
    model.tick(model.fallDuration + model.cameraMs + 1e-6)
  }

  // A genuine edge swipe misses and opens the full-tower result.
  await expect.poll(() => touch.aimX(105, model.active?.flight?.weight)).not.toBeNull()
  await touch.swipe(-330)
  await touch.swipe(-100)
  await touch.tap()
  await expect(page.locator('#result')).toBeVisible()
  await expect(page.locator('#result-score')).toHaveText('104')
  await expect(page.locator('#result-zone')).toHaveText('은하 도달')
  return touch
}
