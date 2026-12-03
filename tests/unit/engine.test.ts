import { describe, expect, it } from 'vitest'
import { Game } from '../../src/engine/game'
import { dailySeed, utcDay } from '../../src/engine/random'
import { type Block, V1_RULES, distanceFor, fallDistance, fallMs, heightFor, judge, widthFor } from '../../src/engine/rules'

const make = (x: number, width = 100): Block => ({ n: 1, x, width, height: 26, bottom: 0 })
function start(x = 180, seed = 42) {
  const game = new Game(V1_RULES)
  game.start({ seed, mode: 'normal' })
  game.aimBy(x - 180)
  return game
}
function place(game: Game, x: number, ms = 2000) {
  game.aimBy(x - game.active!.x)
  game.drop()
  game.tick(ms)
}

describe('DROP v1 compatibility rules', () => {
  it('accepts every legal first placement, including both edges', () => {
    for (let x = 72; x <= 288; x++) {
      const game = start(x)
      game.drop()
      game.tick(2000)
      expect([game.score, game.top?.x, game.perfect]).toEqual([1, x, 0])
    }
  })

  it('clamps relative movement to the full block width', () => {
    const game = start()
    game.aimBy(-2000)
    expect(game.active?.x).toBe(72)
    game.aimBy(2000)
    expect(game.active?.x).toBe(288)
  })

  it('follows the size and distance schedules through their floors and ceiling', () => {
    expect([1, 10, 11, 25, 26, 45, 46, 70, 71].map(heightFor)).toEqual([26, 26, 24, 24, 22, 22, 20, 20, 18])
    for (let n = 2; n <= 200; n++) {
      expect(widthFor(n)).toBeLessThanOrEqual(widthFor(n - 1))
      expect(widthFor(n)).toBeGreaterThanOrEqual(24)
    }
    expect([widthFor(1), widthFor(10), widthFor(75)]).toEqual([144, 114.7, 24])
    expect([distanceFor(1), distanceFor(50), distanceFor(51), distanceFor(10000)]).toEqual([280, 378, 380, 380])
  })

  it('locks position and resolves at analytical contact regardless of frame size', () => {
    const game = start()
    const time = fallMs(280, 1200)
    expect(time).toBeCloseTo(683.13005)
    expect(fallDistance(time, 1200)).toBeCloseTo(280)
    game.drop()
    game.drop()
    game.aimBy(50)
    game.tick(time - .01)
    expect(game.phase).toBe('FALLING')
    expect(game.active?.x).toBe(180)
    game.tick(.01)
    expect(game.phase).toBe('RESOLVING')
    expect(game.score).toBe(1)
    game.tick(game.cameraMs)
    expect(game.phase).toBe('AIMING')
  })

  it.each([[0, 'FAIL'], [.599, 'FAIL'], [.6, 'OK'], [.601, 'OK'], [.7, 'OK'], [.85, 'GREAT'], [1, 'PERFECT']])(
    'judges overlap %s symmetrically as %s', (ratio, grade) => {
      for (const sign of [-1, 1]) {
        const hit = judge(make(180), make(180 + sign * 100 * (1 - Number(ratio))), V1_RULES)
        expect(hit.grade).toBe(grade)
        expect(hit.near).toBe(grade === 'OK' && Number(ratio) < .7)
        expect(hit.ratio).toBeCloseTo(Number(ratio))
      }
    },
  )

  it('requires the center even in a study with a lower ratio and grades PERFECT at both width thresholds', () => {
    expect(judge(make(150, 40), make(171), { overlap: .3, decay: .975 }).grade).toBe('FAIL')
    expect(judge(make(150, 40), make(170), { overlap: .3, decay: .975 }).grade).toBe('OK')
    expect(judge(make(180), make(184)).grade).toBe('PERFECT')
    expect(judge(make(180), make(184.001)).grade).toBe('GREAT')
    expect(judge(make(180, 24), make(181.92, 24)).grade).toBe('PERFECT')
    expect(judge(make(180, 24), make(181.921, 24)).grade).toBe('GREAT')
  })

  it('preserves width and aim, resets streak, rejects older layers, and freezes on pause', () => {
    const game = start()
    place(game, 180)
    place(game, 182)
    expect(game.streak).toBe(1)
    place(game, 236)
    expect(game.streak).toBe(0)
    expect([game.top?.x, game.top?.width, game.maxStreak]).toEqual([236, widthFor(3), 1])
    game.aimBy(160 - game.active!.x)
    game.drop()
    game.tick(200)
    const before = game.active?.bottom
    game.pause()
    game.tick(10000)
    expect(game.active?.bottom).toBe(before)
    game.resume()
    game.tick(3000)
    expect([game.phase, game.score, game.landing?.grade]).toEqual(['RESULT', 3, 'FAIL'])
  })

  it('produces daily spawns from UTC date and seed', () => {
    const day = utcDay(new Date('2026-12-03T01:00:00+09:00'))
    expect(day).toBe('2026-12-02')
    const a = start(180, dailySeed(day))
    const b = start(180, dailySeed(day))
    const c = start(180, dailySeed('2026-12-03'))
    for (const game of [a, b, c]) place(game, 180)
    expect(a.active?.x).toBe(b.active?.x)
    expect(a.active?.x).not.toBe(c.active?.x)
  })
})
