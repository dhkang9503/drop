import { describe, expect, it } from 'vitest'
import { CROSSFADE_SECONDS, MUSIC_BPM } from '../../src/audio/music'
import { preparePractice } from '../../src/engine/practice'
import { windPalette, windSignal } from '../../src/render/wind'

describe('sound and clarity', () => {
  it('shows and plays the same wind strength and direction without changing the flight', () => {
    const flights = [0, 1, 2].map(option => preparePractice(4, option).game.active!.flight!)
    const winds = flights.map(windSignal)
    expect(windSignal({ ...flights[0], wind: 0 })).toBeUndefined()
    expect(winds.map(wind => wind?.direction)).toEqual([1, 1, -1])
    expect(winds.map(wind => wind?.duration)).toEqual([.2, .45, .45])
    expect(windSignal({ ...flights[0], wind: 17 })?.duration).toBe(.3)
    for (const cue of ['count', 'speed', 'length'] as const) expect(winds[1]![cue]).toBeGreaterThan(winds[0]![cue])
    expect(windPalette(5).alpha).toBeGreaterThan(windPalette(2).alpha)
    flights.forEach((flight, option) => {
      const { game } = preparePractice(4, option)
      const before = game.active!.x
      game.drop()
      game.tick(game.fallDuration / 2)
      expect(Math.sign(game.active!.x - before)).toBe(Math.sign(flight.wind))
    })
  })

  it('runs untimed practice with real sizes, weights and space inertia', () => {
    const wide = preparePractice(3, 0).game
    const narrow = preparePractice(3, 1).game
    expect(wide.active!.width).toBeGreaterThan(narrow.active!.width)
    const weights = [1, 0, 2].map(option => preparePractice(5, option).game)
    expect(weights.map(game => game.active!.flight!.weight)).toEqual(['heavy', 'normal', 'light'])
    expect(weights[0].fallDuration).toBeLessThan(weights[1].fallDuration)
    expect(weights[1].fallDuration).toBeLessThan(weights[2].fallDuration)
    const space = preparePractice(6, 0).game
    const ground = preparePractice(6, 1).game
    expect(space.fallDuration).toBeGreaterThan(ground.fallDuration)
    for (const game of [space, ground]) {
      expect(game.aimTimer).toBeUndefined()
      game.tick(25_000)
      expect(game.phase).toBe('AIMING')
      const center = game.active!.x
      game.drop()
      game.tick(game.fallDuration * .5)
      expect(game.active!.x - center).toBeCloseTo(space === game ? 7.5 : 3.75)
    }
    expect(MUSIC_BPM).toBeGreaterThanOrEqual(60)
    expect(MUSIC_BPM).toBeLessThanOrEqual(75)
    expect(CROSSFADE_SECONDS).toBeGreaterThanOrEqual(1)
    expect(CROSSFADE_SECONDS).toBeLessThanOrEqual(2)
  })

})
