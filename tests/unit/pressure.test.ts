import { expect, it } from 'vitest'
import { compensatedAim, playBot } from '../../src/bots/bots'
import { Game, type Session } from '../../src/engine/game'
import { stageFor } from '../../src/engine/journey'
import { AIM_WINDOWS, PERFECT_BONUS, PRESSURE_RULES, aimLimit } from '../../src/engine/pressure'
import { zoneFor } from '../../src/engine/rules'
import { Playback, Recorder, stats, validReplay } from '../../src/replay/replay'

const session: Session = { seed: 1, mode: 'normal', pressure: 'standard' }
function setup(overrides: Partial<Session> = {}) {
  const game = new Game(PRESSURE_RULES)
  game.start({ ...session, ...overrides })
  const tape = new Recorder(game.session)
  game.onAim = (x, at) => tape.aim(x, at)
  game.onDrop = (x, at, timing) => tape.drop(x, at, timing)
  game.onGate = (kind, at) => tape.gate(kind, at)
  game.onLanding = () => tape.confirmed(game)
  return { game, tape }
}

function autoAim(game: Game, x = compensatedAim(game)) {
  game.aimBy(x - game.active!.x)
  game.drop()
  game.tick(game.fallDuration + game.cameraMs + 1e-6)
}

it('uses the configured environment limits for the real next block in both progressions', () => {
  expect(AIM_WINDOWS.map((_, zone) => aimLimit(zone, 'standard', false))).toEqual([6000, 5000, 4500, 4000, 3500, 3000])
  for (const journey of [true, false]) {
    const { events } = playBot({ seed: 5, bot: 'perfect', limit: journey ? 48 : 104, journey, pressure: 'standard', observe: true })
    expect(events).toHaveLength(journey ? 48 : 104)
    for (const { at, block, timing } of events) {
      const total = at - block.flight!.duration - timing!.aimAt + timing!.remaining!
      const zone = journey ? stageFor(block.n) : zoneFor(block.n)
      expect(total).toBeCloseTo(AIM_WINDOWS[zone] + (block.n >= 3 ? PERFECT_BONUS : 0), 7)
    }
  }
})

it('starts after a touch or three seconds, and does not restart while moving or paused', () => {
  const { game } = setup({ grace: true })
  expect(game.aimTimer).toMatchObject({ remaining: 6000, grace: true })
  game.tick(2880)
  expect(game.aimTimer?.remaining).toBe(6000)
  game.touchAim()
  game.tick(2000)
  game.aimBy(17)
  game.pause()
  game.tick(15_000)
  expect(game.aimTimer).toMatchObject({ remaining: 4000, grace: false })
  game.resume()
  game.tick(3999)
  expect(game.phase).toBe('AIMING')
  game.tick(1)
  expect(game.phase).toBe('FALLING')
  expect(game.lastDropTiming).toEqual({ aimAt: 2880, remaining: 0, automatic: true, bonus: false })
  const locked = game.active!.x
  game.drop()
  game.aimBy(-150)
  expect(game.active?.x).toBe(locked)

  const idle = setup({ grace: true }).game
  idle.tick(3001)
  expect(idle.aimTimer).toMatchObject({ remaining: 5999, grace: false })
})

it('resolves at the deadline exactly once under different frame schedules', () => {
  const results = [33.33, 16.67, 8.33, 7401].map(interval => {
    const { game, tape } = setup()
    for (let elapsed = 0; elapsed < 6000;) {
      const ms = Math.min(interval, 6000 - elapsed)
      game.tick(ms)
      elapsed += ms
    }
    game.drop()
    game.tick(650)
    return tape.capture(game).replay
  })
  for (const result of results) {
    expect(result.result.score).toBe(1)
    expect(result.drops).toHaveLength(1)
    expect(result.drops[0].at).toBeCloseTo(6000, 7)
    expect(result.drops[0].timing).toMatchObject({ automatic: true, remaining: 0 })
    expect(result.drops[0].x).toBe(180)
  }
})

it('accepts an automatic PERFECT and limits the gain to one second without consuming the next timer during fall', () => {
  const { game } = setup()
  autoAim(game)
  expect(game.aimTimer?.limit).toBe(6000)
  game.aimBy(compensatedAim(game) - game.active!.x)
  game.tick(6000)
  expect(game.aimTimer).toBeUndefined()
  game.tick(game.fallDuration + game.cameraMs + 1e-6)
  expect(game.landing).toMatchObject({ grade: 'PERFECT', timing: { automatic: true } })
  expect(game.aimTimer).toMatchObject({ limit: 7000, bonus: true })
  autoAim(game)
  expect(game.aimTimer?.limit).toBe(7000)
})

it('preserves timed and automatic replay input across restored aiming and falling', () => {
  const { game, tape } = setup({ grace: true })
  game.tick(900)
  game.touchAim()
  game.aimBy(30)
  game.tick(1433.25)
  const saved = JSON.parse(JSON.stringify(tape.capture(game)))
  const restored = Playback.restoreLive(saved)
  expect(restored.aimTimer).toEqual(game.aimTimer)
  expect(restored.active).toEqual(game.active)
  game.tick(4566.75)
  game.tick(110)
  const falling = JSON.parse(JSON.stringify(tape.capture(game)))
  const restoredFall = Playback.restoreLive(falling)
  expect(restoredFall.phase).toBe('FALLING')
  expect(restoredFall.active!.x).toBe(game.active!.x)
  game.tick(600)
  const result = tape.capture(game).replay
  expect(validReplay(result)).toBe(true)
  const player = new Playback(result)
  player.advance(game.time + 1)
  expect(stats(player.game)).toEqual(result.result)
  expect(player.game.tower).toEqual(game.tower)
})
