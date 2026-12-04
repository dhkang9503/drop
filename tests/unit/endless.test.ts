import { expect, it } from 'vitest'
import { compensatedAim, playBot } from '../../src/bots/bots'
import { Game } from '../../src/engine/game'
import { AIM_WINDOWS, PERFECT_BONUS } from '../../src/engine/pressure'
import { ENDLESS_RULES, FIRST_ENDLESS_RULES, endlessBand, WIDTH } from '../../src/engine/rules'
import { Playback, Recorder, stats, validReplay } from '../../src/replay/replay'

it('keeps the existing clock lengths and a full timer when the next world is first painted', () => {
  const game = new Game(ENDLESS_RULES)
  game.start({ seed: 107, mode: 'normal', pressure: 'standard' })
  for (let n = 1; n <= 45; n++) {
    game.aimBy(compensatedAim(game) - game.active!.x)
    game.drop()
    const changesWorld = n <= 40 && n % 8 === 0
    game.tick(game.fallDuration + game.cameraMs + (changesWorld ? 180 : .000001), true)
    expect(game.score).toBe(n)
    expect(game.progressionBand).toBe(endlessBand(n))
    expect(game.phase).toBe('AIMING')
    const limit = AIM_WINDOWS[game.progressionBand] + (n >= 2 ? PERFECT_BONUS : 0)
    expect(game.aimTimer?.limit).toBe(limit)
    if (changesWorld) {
      expect(game.aimTimer?.remaining).toBe(limit)
      expect(game.bandChange?.from).toBe(game.progressionBand - 1)
    }
    if (game.active?.flight?.wind) expect(game.aimTimer?.remaining).toBe(limit)
  }
  expect(game.style).toBe(0)
})

it.each([FIRST_ENDLESS_RULES, ENDLESS_RULES])('replays rules $version with the original flights, including automatic drops', rules => {
  const source = playBot({ seed: 109, rules, bot: 'perfect', limit: 156, failAt: 156, record: true,
    plan: (game, aim) => ({ aim, think: game.score === 0 ? game.aimTimer!.remaining : 500 }) })
  expect(source.game.score).toBe(156)
  expect(source.game.maxStreak).toBe(155)
  const replay = source.replay!
  expect(replay.version).toBe(rules.version)
  expect(replay.gates).toBeUndefined()
  expect(replay.result.style).toBeUndefined()
  expect(replay.drops.some(drop => drop.timing?.automatic)).toBe(true)
  expect(validReplay(replay)).toBe(true)
  const copy = new Playback(replay)
  copy.advance(source.game.time + 2000)
  expect(stats(copy.game)).toEqual(replay.result)
  expect(copy.game.tower).toEqual(source.game.tower)
})

it('holds the first learning timer through a swipe and records the long delay for replay', () => {
  const game = new Game(ENDLESS_RULES)
  game.start({ seed: 109, mode: 'normal', pressure: 'standard', grace: true })
  const recorder = new Recorder(game.session)
  game.onAim = (x, at) => recorder.aim(x, at)
  game.onDrop = (x, at, timing) => recorder.drop(x, at, timing)
  game.tick(15_000)
  game.aimBy(18)
  game.touchAim()
  game.tick(15_000)
  expect(game.phase).toBe('AIMING')
  expect(game.aimTimer).toMatchObject({ remaining: AIM_WINDOWS[0], grace: true })
  game.drop()
  game.tick(game.fallDuration + game.cameraMs + 1)
  expect(game.aimTimer).toMatchObject({ block: 2, remaining: AIM_WINDOWS[0] - 1, grace: false })
  const replay = recorder.confirmed(game)
  expect(validReplay(replay)).toBe(true)
  const copy = new Playback(replay)
  copy.advance(game.time)
  expect(copy.game.tower).toEqual(game.tower)
})

it('follows the same wind curve in Cloud, Aurora, Space and Galaxy', () => {
  const game = new Game(ENDLESS_RULES)
  game.start({ seed: 107, mode: 'normal', pressure: 'standard' })
  const gusts = new Set<number>()
  for (let n = 1; n <= 60; n++) {
    const aim = compensatedAim(game)
    game.aimBy(aim - game.active!.x)
    const flight = game.active!.flight!
    game.drop()
    if (flight.wind) gusts.add(game.progressionBand)
    game.tick(flight.duration / 2)
    expect(game.active!.x - aim).toBeCloseTo(flight.wind / 4, 8)
    game.tick(flight.duration / 2 + game.cameraMs + 1e-6)
    expect(game.score).toBe(n)
  }
  expect([...gusts]).toEqual([2, 3, 4, 5])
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
