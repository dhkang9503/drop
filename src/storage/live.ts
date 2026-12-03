import { Playback, type LiveReplay } from '../replay/replay'
import type { Game } from '../engine/game'
import { experimentKey, type Experiment } from './experiments'

type Driver = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export class LiveStore {
  private readonly key: string
  private live?: LiveReplay

  constructor(private readonly driver: Driver | undefined, experiment: Experiment) {
    this.key = `drop.live.v4.${experimentKey(experiment)}`
    try {
      const saved = JSON.parse(driver?.getItem(this.key) ?? 'null') as LiveReplay | null
      if (saved?.replay?.session?.pressure === experiment.preset) this.live = saved
    } catch { /* Optional storage. */ }
  }

  get available() { return Boolean(this.live) }
  get mode() { return this.live?.replay.session.mode }

  restore(): { game: Game; live: LiveReplay } | undefined {
    if (!this.live) return
    try { return { game: Playback.restoreLive(this.live), live: this.live } }
    catch { this.clear() }
  }

  save(live: LiveReplay) {
    this.live = live
    try { this.driver?.setItem(this.key, JSON.stringify(live)) } catch { /* Keep playing without persistence. */ }
  }

  clear() {
    this.live = undefined
    try { this.driver?.removeItem(this.key) } catch { /* Storage can be disabled. */ }
  }
}
