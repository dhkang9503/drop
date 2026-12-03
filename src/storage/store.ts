import { DEFAULT_EFFECTS_VOLUME, DEFAULT_MUSIC_VOLUME, type Settings } from '../audio/sound'
import { utcDay } from '../engine/random'
import { PRESSURE_VERSION } from '../engine/pressure'
import { experimentKey, type Experiment } from './experiments'
import { RULE_VERSION, zoneFor } from '../engine/rules'
import { type Replay, validReplay } from '../replay/replay'

const KEY = 'drop.profile.v2'
const LEGACY_KEY = 'drop.profile'
const DAY_MS = 86_400_000
type Driver = Pick<Storage, 'getItem' | 'setItem'>
export type Profile = {
  version: number
  settings: Settings
  best: number
  daily: Record<string, number>
  plays: number
  tutorial: boolean
  zoneRecord: number
  checkpoint?: Replay
  recent?: Replay
  bestReplay?: Replay
}
export type LegacyRecord = { best: number; daily: Record<string, number>; checkpoint?: Replay }

const defaults = (): Profile => ({
  version: RULE_VERSION, settings: { sound: true, vibration: true }, best: 0, daily: {}, plays: 0, tutorial: true, zoneRecord: 0,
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

function load(driver: Driver | undefined, key: string): Record<string, unknown> | undefined {
  try {
    const input: unknown = JSON.parse(driver?.getItem(key) ?? 'null')
    return record(input) ? input : undefined
  } catch { /* Storage can be disabled or corrupted. */ }
}

function prefs(profile: Profile, input?: Record<string, unknown>) {
  if (!input) return
  if (record(input.settings)) {
    if (typeof input.settings.sound === 'boolean') profile.settings.sound = input.settings.sound
    else if (input.version === 0 && typeof input.settings.muted === 'boolean') profile.settings.sound = !input.settings.muted
    if (typeof input.settings.vibration === 'boolean') profile.settings.vibration = input.settings.vibration
    for (const key of ['musicVolume', 'effectsVolume'] as const) {
      const volume = input.settings[key]
      if (typeof volume === 'number' && Number.isFinite(volume)) profile.settings[key] = Math.min(100, Math.max(0, Math.round(volume)))
    }
  }
  profile.tutorial = typeof input.tutorial === 'boolean' ? input.tutorial : count(input.plays) === 0
}

export class Store {
  readonly profile = defaults()
  readonly legacy: LegacyRecord
  private readonly key: string

  constructor(private readonly driver?: Driver, private readonly today = utcDay, private readonly experiment?: Experiment) {
    this.key = experiment ? `drop.profile.v4.${experimentKey(experiment)}` : KEY
    if (experiment) {
      this.profile.version = PRESSURE_VERSION
      this.profile.settings.musicVolume = DEFAULT_MUSIC_VOLUME
      this.profile.settings.effectsVolume = DEFAULT_EFFECTS_VOLUME
      prefs(this.profile, load(driver, experiment.lab ? 'drop.profile.v4.standard' : KEY) ?? load(driver, LEGACY_KEY))
      this.profile.tutorial = true
    }
    const old = load(driver, LEGACY_KEY)
    const legacy = old?.version === 1 || old?.version === 0 ? old : undefined
    this.legacy = {
      best: count(legacy?.best), daily: last30(legacy?.daily, today()),
      checkpoint: validReplay(legacy?.checkpoint) && legacy.checkpoint.version === 1 ? legacy.checkpoint : undefined,
    }

    const input = load(driver, this.key)
    if (input?.version !== this.profile.version) {
      // Keep the original storage key intact, including v1 checkpoints and replays.
      if (!experiment) prefs(this.profile, legacy)
      return
    }
    const profile = this.profile
    prefs(profile, input)
    profile.best = count(input.best)
    profile.plays = count(input.plays)
    profile.zoneRecord = Math.min(5, count(input.zoneRecord))
    profile.daily = last30(input.daily, today())
    const current = (value: unknown): value is Replay => validReplay(value) && value.version === profile.version && (!experiment || value.session.pressure === experiment.preset)
    if (current(input.checkpoint) && !input.checkpoint.result.failed) profile.checkpoint = input.checkpoint
    if (current(input.recent) && input.recent.result.failed) profile.recent = input.recent
    if (current(input.bestReplay)) profile.bestReplay = input.bestReplay
  }

  static browser() {
    try { return new Store(window.localStorage) } catch { return new Store() }
  }

  bestFor(mode: import('../engine/game').Mode, day?: string) {
    return mode === 'daily' ? this.profile.daily[day ?? this.today()] ?? 0 : mode === 'normal' ? this.profile.best : 0
  }

  begin() {
    this.profile.plays++
    this.save()
  }

  confirmed(replay: Replay) {
    if (replay.version !== this.profile.version || (this.experiment && replay.session.pressure !== this.experiment.preset)) return
    const { profile } = this
    const { result, session } = replay
    profile.zoneRecord = Math.max(profile.zoneRecord, zoneFor(result.score + 1))
    if (session.mode === 'normal' && !session.historical && result.score >= profile.best) {
      profile.best = result.score
      if (!result.failed && result.score > 0) profile.bestReplay = replay
      else if (result.failed && result.score > 0 &&
        profile.bestReplay?.session.seed === session.seed) profile.bestReplay = replay
    } else if (session.mode === 'daily' && session.day && !session.historical) {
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
      this.driver?.setItem(this.key, JSON.stringify(this.profile))
    } catch { /* The active run and preferences stay usable in memory. */ }
  }
}
