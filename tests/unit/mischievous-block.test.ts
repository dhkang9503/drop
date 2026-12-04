import { expect, it, vi } from 'vitest'
import { randomAt } from '../../src/engine/random'
import { CAMEO_KEY, CAMEO_POLICY, createCameoRoll } from '../../src/storage/cameo'

it('excludes records and draws again only after ten resolved games, even after restart', () => {
  const storage = new Map<string, string>()
  const driver = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value) },
  }
  const random = vi.fn(() => .05).mockReturnValueOnce(.04999)
  let show = createCameoRoll(driver, undefined, random)
  expect(show(true)).toBe(false)
  expect(random).not.toHaveBeenCalled()
  expect(show(false)).toBe(true)
  expect(storage.get(CAMEO_KEY)).toBe('10')
  for (let round = 0; round < 10; round++) {
    show = createCameoRoll(driver, undefined, random)
    expect(show(round === 5)).toBe(false)
    expect(storage.get(CAMEO_KEY)).toBe(String(9 - round))
  }
  expect(random).toHaveBeenCalledTimes(1)
  expect(show(false)).toBe(false)
  expect(random).toHaveBeenCalledTimes(2)
})

it('uses 5% of eligible failures in a reproducible large sample', () => {
  let draws = 0
  const roll = createCameoRoll(undefined, undefined, () => randomAt(0x574a21, ++draws))
  let shows = 0
  let last = -Infinity
  for (let round = 0; round < 300_000; round++) {
    const newBest = round % 17 === 0
    if (!roll(newBest)) continue
    if (newBest || round - last <= CAMEO_POLICY.cooldownGames) throw new Error('Invalid cameo round')
    last = round
    shows++
  }
  expect(draws).toBeGreaterThan(150_000)
  expect(shows / draws).toBeCloseTo(.05, 3)
})

it('tolerates corrupt or unavailable storage without interrupting play', () => {
  const show = createCameoRoll({
    getItem: () => 'corrupt',
    setItem: () => { throw new Error('Quota exceeded') },
  }, 1)
  expect(show(false)).toBe(true)
  expect(show(false)).toBe(false)
})
