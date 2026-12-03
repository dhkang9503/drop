import type { Settings } from '../audio/sound'
import { utcDay } from '../engine/random'
import { type Replay, validReplay } from '../replay/replay'

const KEY = 'drop.profile'
const VERSION = 1
const DAY_MS = 86_400_000
type Driver = Pick<Storage, 'getItem' | 'setItem'>
export type Profile = {
  version: number
  settings: Settings
  best: number
  daily: Record<string, number>
  plays: number
  tutorial: boolean
  checkpoint?: Replay
  recent?: Replay
  bestReplay?: Replay
}

const defaults = (): Profile => ({
  version: VERSION, settings: { sound: true, vibration: true }, best: 0, daily: {}, plays: 0, tutorial: true,
})
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const count = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0

function last30(entries: unknown, today: string) {
  const earliest = utcDay(new Date(Date.parse(today) - 29 * DAY_MS))
  const kept: Record<string, number> = {}
  if (record(entries)) {
    for (const [day, score] of Object.entries(entries)) {
      const ms = Date.parse(day)
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(ms) && utcDay(new Date(ms)) === day &&
          day >= earliest && day <= today) kept[day] = count(score)
    }
  }
  return kept
}

function read(driver: Driver | undefined, today: string) {
  const profile = defaults()
  try {
    const input: unknown = JSON.parse(driver?.getItem(KEY) ?? 'null')
    // The migration accepts a legacy muted preference and preserves score counters.
    if (!record(input) || (input.version !== VERSION && input.version !== 0)) return profile
    if (record(input.settings)) {
      if (typeof input.settings.sound === 'boolean') profile.settings.sound = input.settings.sound
      else if (input.version === 0 && typeof input.settings.muted === 'boolean') profile.settings.sound = !input.settings.muted
      if (typeof input.settings.vibration === 'boolean') profile.settings.vibration = input.settings.vibration
    }
    profile.best = count(input.best)
    profile.plays = count(input.plays)
    profile.tutorial = typeof input.tutorial === 'boolean' ? input.tutorial : profile.plays === 0
    profile.daily = last30(input.daily, today)
    if (validReplay(input.checkpoint) && !input.checkpoint.result.failed) profile.checkpoint = input.checkpoint
    if (validReplay(input.recent) && input.recent.result.failed) profile.recent = input.recent
    if (validReplay(input.bestReplay)) profile.bestReplay = input.bestReplay
  } catch { /* Storage can be disabled or corrupted. */ }
  return profile
}

export class Store {
  readonly profile: Profile

  constructor(private readonly driver?: Driver, private readonly today = utcDay) {
    this.profile = read(driver, today())
  }

  static browser() {
    try { return new Store(window.localStorage) } catch { return new Store() }
  }

  bestFor(mode: 'normal' | 'daily', day?: string) {
    return mode === 'daily' ? this.profile.daily[day ?? this.today()] ?? 0 : this.profile.best
  }

  begin() {
    this.profile.plays++
    this.save()
  }

  confirmed(replay: Replay) {
    const { profile } = this
    const { result, session } = replay
    if (session.mode === 'normal' && result.score >= profile.best) {
      profile.best = result.score
      if (!result.failed && result.score > 0) profile.bestReplay = replay
      else if (result.failed && result.score > 0 &&
        profile.bestReplay?.session.seed === session.seed) profile.bestReplay = replay
    } else if (session.mode === 'daily' && session.day) {
      profile.daily[session.day] = Math.max(result.score, profile.daily[session.day] ?? 0)
    }
    if (result.failed) {
      profile.checkpoint = undefined
      profile.recent = replay
    } else profile.checkpoint = replay
    this.save()
  }

  save() {
    try {
      this.profile.daily = last30(this.profile.daily, this.today())
      this.driver?.setItem(KEY, JSON.stringify(this.profile))
    } catch { /* The active run and preferences stay usable in memory. */ }
  }
}
