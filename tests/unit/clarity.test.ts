import { describe, expect, it } from 'vitest'
import { CROSSFADE_SECONDS, MUSIC_BPM } from '../../src/audio/music'
import { blockPlan } from '../../src/engine/flight'
import { ENDLESS_RULES, FIRST_ENDLESS_RULES, GRAVITY, distanceFor, fallMs } from '../../src/engine/rules'
import { windPalette, windSignal } from '../../src/render/wind'
import { sceneryAt } from '../../src/render/scenery'

describe('sound and clarity', () => {
  it('uses the same strength and direction for the wind graphics and sound', () => {
    const flight = blockPlan(107, 18, undefined, ENDLESS_RULES).flight
    const [light, strong, reverse] = [5, 24, -24].map(wind => windSignal({ ...flight, wind })!)
    expect(windSignal({ ...flight, wind: 0 })).toBeUndefined()
    expect([light.direction, strong.direction, reverse.direction]).toEqual([1, 1, -1])
    expect([light.duration, strong.duration, reverse.duration]).toEqual([.2, .45, .45])
    for (const cue of ['count', 'speed', 'length'] as const) expect(strong[cue]).toBeGreaterThan(light[cue])
    expect(windPalette(sceneryAt(190)).alpha).toBeGreaterThan(windPalette(sceneryAt(50)).alpha)
    expect(MUSIC_BPM).toBeGreaterThanOrEqual(60)
    expect(MUSIC_BPM).toBeLessThanOrEqual(75)
    expect(CROSSFADE_SECONDS).toBeGreaterThanOrEqual(1)
    expect(CROSSFADE_SECONDS).toBeLessThanOrEqual(2)
  })

  it('keeps seeded width and gust patterns while standardizing every flight', () => {
    const weights = new Set()
    const sizes = new Set()
    let gusts = 0
    for (let seed = 1; seed <= 15; seed++) for (let n = 1; n <= 60; n++) {
      const legacy = blockPlan(seed, n, undefined, FIRST_ENDLESS_RULES)
      const current = blockPlan(seed, n, undefined, ENDLESS_RULES)
      weights.add(legacy.flight.weight)
      sizes.add(current.size)
      expect(current.width).toBe(legacy.width)
      expect(current.flight.weight).toBe('normal')
      expect(current.flight.inertial).toBe(false)
      expect(current.flight.gravity).toBe(GRAVITY)
      expect(current.flight.duration).toBe(fallMs(distanceFor(n)))
      expect(Math.sign(current.flight.wind)).toBe(Math.sign(legacy.flight.wind))
      if (legacy.flight.weight === 'normal') expect(current.flight.wind).toBe(legacy.flight.wind)
      if (current.flight.wind) gusts++
    }
    expect([...weights].sort()).toEqual(['heavy', 'light', 'normal'])
    expect([...sizes].sort()).toEqual(['narrow', 'normal', 'wide'])
    expect(gusts).toBeGreaterThan(100)
  })
})
