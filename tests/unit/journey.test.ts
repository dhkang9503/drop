import { describe, expect, it } from 'vitest'
import { Game } from '../../src/engine/game'
import { JOURNEY_RULES, STAGE_CLEAR_MS, STAGE_SIZE, stageFor } from '../../src/engine/journey'
import { landingWindow, overlapFor, type Block } from '../../src/engine/rules'
import { Playback, stats, validReplay } from '../../src/replay/replay'
import { compensatedAim, playBot } from '../../src/bots/bots'
import { windSignal } from '../../src/render/wind'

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
