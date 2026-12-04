import { expect, it } from 'vitest'
import { compensatedAim, playBot } from '../../src/bots/bots'
import { Game } from '../../src/engine/game'
import { AIM_WINDOWS, PERFECT_BONUS } from '../../src/engine/pressure'
import { ENDLESS_RULES, ENDLESS_VERSION, endlessZone, WIDTH } from '../../src/engine/rules'
import { Playback, stats, validReplay } from '../../src/replay/replay'

it('keeps the existing clock lengths and a full timer when the next world is first painted', () => {
  const game = new Game(ENDLESS_RULES)
  game.start({ seed: 107, mode: 'normal', pressure: 'standard' })
  for (let n = 1; n <= 45; n++) {
    game.aimBy(compensatedAim(game) - game.active!.x)
    game.drop()
    const changesWorld = n <= 40 && n % 8 === 0
    game.tick(game.fallDuration + game.cameraMs + (changesWorld ? 180 : .000001), true)
    expect(game.score).toBe(n)
    expect(game.zone).toBe(endlessZone(n))
    expect(game.phase).toBe('AIMING')
    const limit = AIM_WINDOWS[game.zone] + (n >= 2 ? PERFECT_BONUS : 0)
    expect(game.aimTimer?.limit).toBe(limit)
    if (changesWorld) {
      expect(game.aimTimer?.remaining).toBe(limit)
      expect(game.worldChange?.from).toBe(game.zone - 1)
    }
  }
  expect(game.style).toBe(0)
})

it('replays a long v5 game with no gates or style score and preserves automatic drops', () => {
  const source = playBot({ seed: 109, rules: ENDLESS_RULES, bot: 'perfect', limit: 156, failAt: 156, record: true,
    plan: (game, aim) => ({ aim, think: game.score === 0 ? game.aimTimer!.remaining : 500 }) })
  expect(source.game.score).toBe(156)
  expect(source.game.maxStreak).toBe(155)
  const replay = source.replay!
  expect(replay.version).toBe(ENDLESS_VERSION)
  expect(replay.gates).toBeUndefined()
  expect(replay.result.style).toBeUndefined()
  expect(replay.drops.some(drop => drop.timing?.automatic)).toBe(true)
  expect(validReplay(replay)).toBe(true)
  const copy = new Playback(replay)
  copy.advance(source.game.time + 2000)
  expect(stats(copy.game)).toEqual(replay.result)
  expect(copy.game.tower).toEqual(source.game.tower)
})

it.each([0, WIDTH])('rejects aiming over the edge (%s) and starts the next run at zero', x => {
  const game = new Game(ENDLESS_RULES)
  const session = { seed: 147, mode: 'normal', pressure: 'standard' } as const
  game.start(session)
  game.aimBy(x - game.active!.x)
  game.drop()
  game.tick(2000)
  expect(game.phase).toBe('RESULT')
  expect(game.landing?.outside).toBe(true)
  expect(game.score).toBe(0)
  game.start(session)
  expect(game.phase).toBe('AIMING')
  expect(game.active?.x).toBe(180)
  expect(game.score).toBe(0)
})
