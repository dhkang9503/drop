import { describe, expect, it } from 'vitest'
import { compensatedAim, playBot } from '../../src/bots/bots'
import { blockPlan } from '../../src/engine/flight'
import { CAMERA_MS, Game } from '../../src/engine/game'
import { dailySeed } from '../../src/engine/random'
import { DEFAULT_RULES, type Block, V1_RULES, WIDTH, distanceFor, judge, landingWindow, overlapFor, zoneFor } from '../../src/engine/rules'
import { Playback, validReplay } from '../../src/replay/replay'
import { Store } from '../../src/storage/store'

const block = (x: number, width = 100, n = 1): Block => ({ x, width, n, bottom: 0, height: 26 })
function start(seed = 24, best?: number) {
  const game = new Game()
  game.start({ seed, mode: 'normal', best })
  return game
}
function move(game: Game, x = compensatedAim(game)) {
  game.aimBy(x - game.active!.x)
}
function place(game: Game, x = compensatedAim(game)) {
  move(game, x)
  game.drop()
  game.tick(game.fallDuration + game.cameraMs + 1e-6)
}
function reach(game: Game, n: number) {
  while (game.score < n - 1 && game.phase === 'AIMING') place(game)
  expect(game.active?.n).toBe(n)
  return game.active!
}

describe('DROP v2 rules', () => {
  it('ramps six zones, overlap and tempo at the specified boundaries', () => {
    expect([1, 10, 11, 25, 26, 45, 46, 70, 71, 100, 101].map(zoneFor)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5])
    for (const [n, target] of [[1, .6], [10, .6], [25, .65], [35, .675], [45, .7], [70, .75], [100, .8], [200, .8]]) {
      expect(overlapFor(n)).toBeCloseTo(target, 10)
    }
    const game = start()
    expect(game.fallDuration).toBeCloseTo(432.049, 3)
    expect(game.cameraMs).toBe(150)
    game.drop()
    game.tick(game.fallDuration - .01)
    expect(game.phase).toBe('FALLING')
    game.tick(.01)
    expect(game.phase).toBe('RESOLVING')
    game.tick(CAMERA_MS)
    expect(game.active?.n).toBe(2)
    expect(distanceFor(100)).toBe(380)
  })

  it.each([0, WIDTH])('can aim at X=%s but fails the offstage landing', edge => {
    const game = start()
    move(game, edge)
    expect(game.active?.x).toBe(edge)
    game.drop()
    game.tick(1800)
    expect(game.score).toBe(0)
    expect(game.landing?.outside).toBe(true)
    expect(game.phase).toBe('RESULT')
    const legal = start()
    place(legal, edge === 0 ? 72 : 288)
    expect(legal.score).toBe(1)
  })

  it('keeps predictable wind fixed while aiming and interpolates quadratic or inertial drift in flight', () => {
    const clouds = start()
    reach(clouds, 26)
    const cloudWind = clouds.active!.flight!.wind
    expect(Math.abs(cloudWind)).toBe(6)
    move(clouds)
    const aim = clouds.active!.x
    clouds.tick(1000)
    expect(clouds.active!.x).toBe(aim)
    clouds.drop()
    clouds.tick(clouds.fallDuration / 2)
    expect(clouds.active!.x - aim).toBeCloseTo(cloudWind / 4, 8)
    clouds.tick(clouds.fallDuration / 2)
    expect(clouds.top!.x - aim).toBeCloseTo(cloudWind, 8)

    const space = start()
    reach(space, 71)
    while (!space.active!.flight!.wind) place(space)
    expect(space.zone).toBe(4)
    const flight = space.active!.flight!
    const x = compensatedAim(space)
    move(space, x)
    space.drop()
    space.tick(flight.duration / 2)
    expect(space.active!.x - x).toBeCloseTo(flight.wind / 2, 8)
    space.aimBy(100)
    expect(space.active!.x - x).toBeCloseTo(flight.wind / 2, 8)
    space.tick(flight.duration / 2)
    expect(space.top!.x - x).toBeCloseTo(flight.wind, 8)
  })

  it('caps size, wind and time while keeping a reachable landing from both sides', () => {
    const weights = new Set<string>()
    const sizes = new Set<string>()
    for (const n of [11, 16, 25, 26, 35, 46, 50, 65, 71, 85, 101, 126, 250]) {
      for (let seed = 0; seed < 100; seed++) {
        const priorWidth = n >= 65 ? 24 + seed % 12 : 24 + seed % 95
        for (const x of [priorWidth / 2, WIDTH / 2, WIDTH - priorWidth / 2]) {
          const under = block(x, priorWidth, n - 1)
          const plan = blockPlan(seed, n, under, DEFAULT_RULES)
          weights.add(plan.flight.weight)
          sizes.add(plan.size)
          expect(plan.width).toBeGreaterThanOrEqual(24)
          expect(plan.width).toBeLessThanOrEqual(priorWidth * 1.1 + 1e-7)
          expect(Math.abs(plan.flight.wind)).toBeLessThanOrEqual(plan.width * .6)
          expect(plan.flight.duration).toBeLessThanOrEqual(700)
          const base = { normal: 3000, heavy: 4200, light: 2400 }[plan.flight.weight]
          expect(plan.flight.gravity).toBeCloseTo(base * (n >= 71 ? .7 : 1), 8)
          const [left, right] = landingWindow(under, plan.width, overlapFor(n))
          const finalLeft = Math.max(left, plan.flight.wind)
          const finalRight = Math.min(right, WIDTH + plan.flight.wind)
          expect(finalRight).toBeGreaterThan(finalLeft)
          expect(judge(under, block((finalLeft + finalRight) / 2, plan.width, n)).grade).not.toBe('FAIL')
        }
      }
    }
    expect([...weights].sort()).toEqual(['heavy', 'light', 'normal'])
    expect([...sizes].sort()).toEqual(['narrow', 'normal', 'wide'])
  })

  it('calculates style and combo using the final position, and marks a record only on the crossing', () => {
    const run = playBot({ bot: 'perfect', seed: 55, best: 10, limit: 150, record: true })
    expect(run.game.score).toBe(150)
    expect(run.game.maxStreak).toBe(149)
    const score = run.events.filter(event => event.grade === 'PERFECT').reduce((total, event) =>
      total + 100 + (event.block.flight?.wind ? 50 : 0) + (event.block.flight?.weight !== 'normal' ? 50 : 0), 0)
    expect(run.game.style).toBe(score)
    expect(run.events.filter(event => event.newRecord).map(event => event.block.n)).toEqual([11])
    expect(run.events.filter(event => event.zoneUp).map(event => event.block.n)).toEqual([10, 25, 45, 70, 100])
    const game = start(55, 10)
    expect(game.nearRecord).toBe(false)
    reach(game, 6)
    expect(game.nearRecord).toBe(true)
    const window = landingWindow(game.top, game.active!.width, overlapFor(6))
    place(game, window[1] - .012 * game.active!.width)
    expect(game.landing?.near).toBe(true)
    expect(game.streak).toBe(0)
    expect(game.style).toBe(400)
    expect(start(55, 9).nearRecord).toBe(false)
  })

  it('replays legacy rules explicitly and keeps v1 local records out of the v2 leaderboard', () => {
    const old = playBot({ bot: 'left-edge', rules: V1_RULES, seed: 9, limit: 35, record: true }).replay!
    const stored = JSON.stringify({ version: 1, best: 35, checkpoint: old, bestReplay: old, settings: { sound: false } })
    const data = new Map([['drop.profile', stored]])
    const driver = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) } }
    const store = new Store(driver)
    expect(store.legacy.checkpoint).toEqual(old)
    expect(store.profile.settings.sound).toBe(false)
    expect(store.profile.best).toBe(0)
    expect(store.profile.checkpoint).toBeUndefined()
    expect(validReplay(old)).toBe(true)
    expect(Playback.restore(old).rules.version).toBe(1)

    const current = playBot({ bot: 'perfect', seed: 9, limit: 106, record: true }).replay!
    store.confirmed(current)
    expect(data.get('drop.profile')).toBe(stored)
    expect(new Store(driver).profile.zoneRecord).toBe(5)
    expect(new Store(driver).profile.best).toBe(106)
    expect(Playback.restore(current).rules.version).toBe(2)
    expect(validReplay({ ...old, version: 2 })).toBe(false)
  })

  it('makes versioned Daily layouts deterministic through all six environments', () => {
    const day = '2026-12-03'
    const seed = dailySeed(day)
    expect(seed).not.toBe(dailySeed(day, 1))
    const games = [new Game(), new Game()]
    for (const game of games) {
      game.start({ seed, mode: 'daily', day })
      reach(game, 105)
    }
    expect(games[0].tower).toEqual(games[1].tower)
    expect(games[0].active).toEqual(games[1].active)
  })
})
