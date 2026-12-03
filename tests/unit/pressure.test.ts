import { expect, it } from 'vitest'
import { compensatedAim, playBot } from '../../src/bots/bots'
import { Game, type Session } from '../../src/engine/game'
import { STAGE_CLEAR_MS, STAGE_SIZE, stageFor } from '../../src/engine/journey'
import { AIM_WINDOWS, PERFECT_BONUS, PRESSURE_RULES, PRESETS, aimLimit } from '../../src/engine/pressure'
import { zoneFor } from '../../src/engine/rules'
import { dailySeed } from '../../src/engine/random'
import { Playback, Recorder, migrateCheckpoint, stats, validReplay } from '../../src/replay/replay'
import { JourneyStore } from '../../src/storage/journey'
import { Store } from '../../src/storage/store'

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

it('recovers the next Journey bonus and leaves selection and the transition untimed', () => {
  const values = new Map<string, string>()
  const driver = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
  const experiment = { preset: 'standard', lab: false } as const
  const store = new JourneyStore(driver, experiment)
  const { game, tape } = setup({ mode: 'journey' })
  game.onLanding = () => {
    const replay = tape.confirmed(game)
    if (game.cleared) store.complete(game, replay)
  }
  for (let n = 1; n <= STAGE_SIZE; n++) autoAim(game)
  expect(game.phase).toBe('STAGE_CLEAR')
  expect(game.aimTimer).toBeUndefined()
  const saved = JSON.parse(values.get('drop.journey.v4.standard')!)
  expect(saved.checkpoints[1].nextBonus).toBe(true)
  const resumed = new JourneyStore(driver, experiment).restore(1)!.game
  expect(resumed.aimTimer).toMatchObject({ limit: 6000, bonus: true })
  game.tick(STAGE_CLEAR_MS)
  for (let n = 9; n <= 12; n++) autoAim(game)
  expect(game.phase).toBe('CHOOSING')
  game.tick(8000)
  expect(game.aimTimer).toBeUndefined()
  game.choose('large')
  expect(game.aimTimer).toMatchObject({ remaining: 6000 })
})

it('keeps DAILY deterministic, modes separated and historical towers intact', () => {
  const day = '2026-12-03'
  const first = setup({ mode: 'daily', seed: dailySeed(day), day, grace: false })
  const second = setup({ mode: 'daily', seed: dailySeed(day), day, grace: false })
  expect(first.game.active).toEqual(second.game.active)
  expect(first.game.aimTimer?.grace).toBe(false)
  const values = new Map<string, string>()
  const driver = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
  const v2 = new Store(driver)
  const old = playBot({ seed: 24, bot: 'perfect', limit: 14, record: true })
  v2.confirmed(old.replay!)
  const original = values.get('drop.profile.v2')
  const migrated = migrateCheckpoint(old.replay!, 'standard')
  expect(Playback.restore(migrated).tower).toEqual(old.game.tower)
  const standard = new Store(driver, undefined, { preset: 'standard', lab: false })
  standard.confirmed(migrated)
  expect(standard.profile.best).toBe(0)
  expect(values.get('drop.profile.v2')).toBe(original)
  const { replay } = playBot({ seed: 2, bot: 'perfect', limit: 7, pressure: 'intense', record: true })
  standard.confirmed(replay!)
  expect(standard.profile.best).toBe(0)
  const intense = new Store(driver, undefined, { preset: 'intense', lab: true })
  intense.confirmed(replay!)
  expect(intense.profile.best).toBe(7)
  expect(Object.keys(PRESETS)).toHaveLength(4)
})
