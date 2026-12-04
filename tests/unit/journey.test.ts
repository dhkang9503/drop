import { describe, expect, it } from 'vitest'
import { Game } from '../../src/engine/game'
import { JOURNEY_RULES, STAGE_CLEAR_MS, STAGE_SIZE, stageFor, starsFor } from '../../src/engine/journey'
import { PRESSURE_RULES } from '../../src/engine/pressure'
import { judge, landingWindow, overlapFor, type Block } from '../../src/engine/rules'
import { Playback, Recorder, stats, validReplay } from '../../src/replay/replay'
import { JourneyStore, GALLERY_LIMIT } from '../../src/storage/journey'
import { Store } from '../../src/storage/store'
import { compensatedAim, playBot } from '../../src/bots/bots'
import { windSignal } from '../../src/render/wind'

function driver() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, raw: string) => values.set(key, raw) }
}

function land(game: Game, aim = compensatedAim(game), settle = true) {
  game.aimBy(aim - game.active!.x)
  game.drop()
  game.tick(game.fallDuration + game.cameraMs + 1e-6)
  if (settle && game.phase === 'STAGE_CLEAR') game.skipClear()
}

describe('Journey rules and replay', () => {
  it('completes all six stages with real engine rules and replays gated choices at arbitrary time steps', () => {
    for (let seed = 0; seed < 50; seed++) {
      const { game, replay, events } = playBot({ seed, bot: 'perfect', limit: 48, journey: true, record: true })
      expect(game.phase).toBe('RESULT')
      expect(game.score).toBe(48)
      expect(game.perfect).toBe(47)
      expect(events.filter(event => event.zoneUp)).toHaveLength(5)
      expect(validReplay(replay)).toBe(true)
      const playback = new Playback(replay!)
      for (let t = 0; t < game.time + STAGE_CLEAR_MS; t += 138.5) playback.advance(t)
      expect(playback.game.tower).toEqual(game.tower)
      expect(stats(playback.game)).toEqual(stats(game))
    }
  })

  it('introduces each environment with calm, normal-sized blocks, lower space gravity and cumulative overlap', () => {
    const { events } = playBot({ seed: 29, bot: 'perfect', limit: 48, journey: true, observe: true })
    for (const stage of [0, 1, 2, 3, 4, 5]) {
      const { block, minimum } = events[stage * STAGE_SIZE]
      expect(stageFor(block.n)).toBe(stage)
      expect(block.flight?.wind).toBe(0)
      expect(block.flight?.weight).toBe('normal')
      expect(block.size).toBe('normal')
      expect(block.flight?.inertial).toBe(stage >= 4)
      expect(minimum).toBe(overlapFor(block.n))
    }
    expect(events[32].block.flight!.gravity).toBeLessThan(events[24].block.flight!.gravity)
  })

  it('offers two feasible widths with identical physics and trades current for subsequent landing room', () => {
    const game = new Game(JOURNEY_RULES)
    game.start({ mode: 'journey', seed: 1 })
    for (let i = 0; i < 12; i++) land(game)
    expect(game.phase).toBe('CHOOSING')
    const { small, large } = game.choices!
    expect(large.width).toBeGreaterThan(small.width)
    expect(small.flight).toEqual(large.flight)
    const threshold = overlapFor(13)
    const span = (block: Block | undefined, width: number, min: number) => {
      const [left, right] = landingWindow(block, width, min)
      return right - left
    }
    expect(span(game.top, small.width, threshold)).toBeGreaterThan(span(game.top, large.width, threshold))
    expect(span(large, small.width, overlapFor(14))).toBeGreaterThan(span(small, small.width, overlapFor(14)))
    game.choose('large')
    land(game)
    expect(game.top!.width).toBe(large.width)
  })

  it('keeps both candidate landings reachable even when a narrow tower drifts near the screen edge', () => {
    for (let seed = 0; seed < 100; seed++) {
      const { events, game } = playBot({ seed, bot: 'edge', limit: 48, journey: true, observe: true, choice: seed % 2 ? 'small' : 'large' })
      expect(events.at(-1)?.grade).not.toBe('FAIL')
      expect(game.score).toBe(48)
    }
  })

  it('classifies the actual signed drift after weight and edge constraints', () => {
    const seen = new Set<number>()
    for (let seed = 0; seed < 10; seed++) {
      for (const event of playBot({ seed, bot: 'perfect', limit: 48, journey: true, observe: true }).events) {
        const wind = event.block.x - event.aimX
        const signal = windSignal(event.block.flight)
        if (!wind) expect(signal).toBeUndefined()
        else {
          expect(signal?.direction).toBe(Math.sign(wind))
          expect(event.block.flight?.wind).toBeCloseTo(wind, 8)
          seen.add(signal!.strength)
        }
      }
    }
    expect([...seen].sort()).toEqual([1, 2, 3])
  })
})

describe('Journey checkpoint and archival boundaries', () => {
  it.each([false, true])('replays a timed stage transition and preserves a full checkpoint timer (automatic continuation: %s)', immediate => {
    const store = new JourneyStore(driver())
    const game = new Game(PRESSURE_RULES)
    game.start({ mode: 'journey', seed: 107, pressure: 'standard' })
    const recorder = new Recorder(game.session)
    game.onAim = (x, at) => recorder.aim(x, at)
    game.onDrop = (x, at, timing) => recorder.drop(x, at, timing)
    game.onGate = (kind, at) => recorder.gate(kind, at)
    game.onLanding = () => {
      const replay = recorder.confirmed(game)
      if (game.cleared) store.complete(game, replay)
    }
    for (let n = 1; n <= STAGE_SIZE; n++) land(game, 180, false)
    expect(game.lastStageClear).toMatchObject({ stage: 0, stars: 3 })
    if (immediate) {
      // Even if the resolving frame ran long, starting the next block uses this frame's clock.
      game.tick(40)
      game.skipClear()
      expect(game.aimStartedAt - game.lastStageClear!.at).toBeCloseTo(game.cameraMs + 40, 4)
    }
    else game.tick(STAGE_CLEAR_MS - game.phaseTime)
    const timer = game.aimTimer!
    expect(timer.block).toBe(9)
    expect(timer.remaining).toBeCloseTo(timer.limit, 4)
    expect(store.restore(1)?.game.aimTimer).toEqual({ ...timer, remaining: timer.limit })
    expect(Playback.restoreLive(recorder.capture(game)).active).toEqual(game.active)
    land(game, 180)
    const replay = new Playback(recorder.confirmed(game))
    replay.advance(game.time)
    expect(replay.game.tower).toEqual(game.tower)
  })

  it('persists unlocks, recovers the exact next block, retries a failed segment and retains better stars', () => {
    const storage = driver()
    const store = new JourneyStore(storage)
    const classic = playBot({ seed: 934, bot: 'perfect', limit: 16, record: true }).replay!
    new Store(storage).confirmed(classic)
    const rawClassic = storage.getItem('drop.profile.v2')
    const game = store.start(21)
    const recorder = new Recorder(game.session)
    game.onDrop = (x, at) => recorder.drop(x, at)
    game.onGate = (kind, at) => recorder.gate(kind, at)
    game.onLanding = () => { if (game.cleared) store.complete(game, recorder.confirmed(game)); else recorder.confirmed(game) }
    for (let n = 1; n <= 16; n++) {
      if (game.phase === 'CHOOSING') game.choose('large')
      land(game)
    }
    const loaded = new JourneyStore(storage)
    expect(loaded.stars.slice(0, 2)).toEqual([3, 3])
    expect(loaded.unlocked).toEqual([0, 1])
    expect(loaded.furthest).toBe(2)
    const resumed = loaded.restore(2)!.game
    expect(resumed.active).toEqual(game.active)
    expect(resumed.tower).toEqual(game.tower)
    land(resumed, 0)
    expect(resumed.landing?.grade).toBe('FAIL')
    expect(loaded.restore(2)!.game.active).toEqual(game.active)
    const retry = loaded.restore(1)!
    const retryRecorder = new Recorder(retry.game.session, retry.replay)
    retry.game.onDrop = (x, at) => retryRecorder.drop(x, at)
    retry.game.onGate = (kind, at) => retryRecorder.gate(kind, at)
    retry.game.onLanding = () => {
      const replay = retryRecorder.confirmed(retry.game)
      if (retry.game.cleared) loaded.complete(retry.game, replay)
    }
    for (let n = 9; n <= 16; n++) {
      if (retry.game.phase === 'CHOOSING') retry.game.choose('small')
      const block = retry.game.active!
      const x = compensatedAim(retry.game) + (n % 2 ? -12 : 12)
      expect(judge(retry.game.top, { ...block, x }, retry.game.rules).grade).not.toBe('FAIL')
      land(retry.game, x)
    }
    expect(loaded.stars[1]).toBe(3)
    expect(storage.getItem('drop.profile.v2')).toBe(rawClassic)
    expect([0, 2, 3, 4, 5, 8].map(starsFor)).toEqual([1, 1, 2, 2, 3, 3])
  })

  it('allows exactly twenty explicitly saved towers and tolerates corrupt or full storage', () => {
    const storage = driver()
    const store = new JourneyStore(storage)
    for (let i = 0; i < GALLERY_LIMIT + 1; i++) {
      const { game } = playBot({ seed: i, bot: 'perfect', limit: 4 })
      expect(store.saveTower(game)).toBe(i < GALLERY_LIMIT ? 'saved' : 'full')
    }
    expect(new JourneyStore(storage).gallery).toHaveLength(GALLERY_LIMIT)
    storage.setItem('drop.journey.v3', '{"version":3,"gallery":[false,{"tower":[null]}],"checkpoints":[null]}')
    expect(new JourneyStore(storage).gallery).toEqual([])
    expect(new JourneyStore({ getItem: () => null, setItem: () => { throw new Error('quota') } }).start(4).phase).toBe('AIMING')
  })
})
