import { describe, expect, it } from 'vitest'
import { playBot } from '../../src/bots/bots'
import { Playback, stats, validReplay } from '../../src/replay/replay'
describe('legacy replay compatibility', () => {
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

})
