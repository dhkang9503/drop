import { describe, expect, it } from 'vitest'
import { playBot } from '../../src/bots/bots'
import { Playback, stats, validReplay } from '../../src/replay/replay'
import { Store } from '../../src/storage/store'

function storage(initial = '') {
  const values = new Map([['drop.profile', initial]])
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
}

describe('replay and persistence', () => {
  it('replays every movement and drop with the same results at different frame intervals', () => {
    const source = playBot({ bot: 'edge', seed: 55, limit: 35, failAt: 35, record: true })
    const replay = source.replay!
    expect(validReplay(replay)).toBe(true)
    for (const step of [8.33, 16.667, 49, 4500]) {
      const playback = new Playback(replay)
      const end = replay.drops.at(-1)!.at + 3000
      for (let t = 0; t < end; t += step) playback.advance(t)
      playback.advance(end)
      expect(stats(playback.game)).toEqual(replay.result)
      expect(playback.game.tower).toEqual(source.game.tower)
    }
  })

  it('restores the confirmed tower and the next random spawn', () => {
    const source = playBot({ bot: 'perfect', seed: 14, limit: 31, record: true })
    const restored = Playback.restore(source.replay!)
    expect(restored.phase).toBe('AIMING')
    expect(restored.tower).toEqual(source.game.tower)
    expect(restored.active).toEqual(source.game.active)
    expect(stats(restored)).toEqual(source.replay!.result)
    expect(() => Playback.restore({ ...source.replay!, result: { ...source.replay!.result, height: 100 } })).toThrow()
  })

  it('saves records, ongoing and recent replays, and independent preferences', () => {
    const driver = storage()
    const store = new Store(driver)
    store.begin()
    store.profile.settings.sound = false
    store.profile.tutorial = false
    const run = playBot({ bot: 'perfect', seed: 45, limit: 4, record: true }).replay!
    store.confirmed(run)
    const copy = new Store(driver)
    expect(copy.profile).toMatchObject({ best: 4, plays: 1, tutorial: false, settings: { sound: false, vibration: true } })
    expect(copy.profile.checkpoint).toEqual(run)
    expect(copy.profile.bestReplay).toEqual(run)
    const final = playBot({ bot: 'fail', seed: 45, limit: 4, failAt: 4, record: true }).replay!
    copy.confirmed(final)
    const after = new Store(driver)
    expect(after.profile.checkpoint).toBeUndefined()
    expect(after.profile.recent).toEqual(final)
    expect(after.profile.bestReplay).toEqual(final)
  })

  it('migrates preferences, expires daily scores and recovers from corruption and disabled storage', () => {
    const driver = storage(JSON.stringify({ version: 0, settings: { muted: true },
      daily: { '2026-12-03': 13, '2026-11-04': 5, '2026-11-03': 7, '2026-12-04': 9 }, checkpoint: { drops: false } }))
    const store = new Store(driver, () => '2026-12-03')
    expect(store.profile.settings).toEqual({ sound: false, vibration: true })
    expect(store.legacy.daily).toEqual({ '2026-12-03': 13, '2026-11-04': 5 })
    expect(store.profile.daily).toEqual({})
    expect(store.profile.checkpoint).toBeUndefined()
    expect(new Store(storage('{corrupt')).profile.best).toBe(0)
    const blocked = new Store({ getItem: () => { throw new Error() }, setItem: () => { throw new Error() } })
    expect(() => blocked.begin()).not.toThrow()
    expect(blocked.profile.plays).toBe(1)
  })
})
