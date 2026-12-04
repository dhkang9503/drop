import { ENDLESS_VERSION, FIRST_ENDLESS_VERSION, endlessBand, isEndlessVersion, type EndlessVersion } from '../engine/rules'
import type { Replay } from '../replay/replay'

type Driver = Pick<Storage, 'getItem' | 'setItem'>
export type RecordDriver = Driver & Pick<Storage, 'key' | 'length' | 'removeItem'>
const EARLIER_RECORDS_KEY = 'drop.records.v5'
export const RECORDS_KEY = 'drop.records.v6'
export const PREFERENCES_KEY = 'drop.preferences.v5'
const DRAFT_PREFIX = 'drop.landing.v6.'
const EARLIER_DRAFT_PREFIX = 'drop.landing.v5.'
export const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

export function read(driver: Driver | undefined, key: string) {
  try {
    const value: unknown = JSON.parse(driver?.getItem(key) ?? 'null')
    return object(value) ? value : undefined
  } catch { return undefined }
}

export function localDay(date: Date) {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const validDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) &&
  new Date(day).toISOString().slice(0, 10) === day
const validScore = (score: unknown): score is number => typeof score === 'number' && Number.isSafeInteger(score) && score >= 0

export type DayRecord = { day: string; score: number; world: number; rules: EndlessVersion }
type ConfirmedLanding = { day: string; score: number }

export class Records {
  private readonly days = new Map<string, DayRecord>()
  private draft?: string
  private releaseDraft?: () => void
  private highest = 0
  revision = 0

  constructor(private readonly driver?: RecordDriver, private readonly now = () => new Date(),
    private readonly locks?: Pick<LockManager, 'request'>) {
    this.refresh()
    try {
      const drafts = Array.from({ length: driver?.length ?? 0 }, (_, index) => driver?.key(index))
      for (const key of drafts) if (key && (key.startsWith(DRAFT_PREFIX) || key.startsWith(EARLIER_DRAFT_PREFIX))) {
        if (locks) void locks.request(key, { ifAvailable: true }, lock => lock ? this.recover(key) : undefined).catch(() => undefined)
        else this.recover(key)
      }
    } catch { /* Storage can be disabled. */ }
  }

  refresh() {
    for (const [key, version] of [[EARLIER_RECORDS_KEY, FIRST_ENDLESS_VERSION], [RECORDS_KEY, ENDLESS_VERSION]] as const) {
      const saved = read(this.driver, key)
      if (saved?.version !== version || !Array.isArray(saved.days)) continue
      for (const row of saved.days) {
        if (object(row) && isEndlessVersion(row.rules) && typeof row.day === 'string' && validDay(row.day) && validScore(row.score)) {
          this.include(row.day, row.score, row.rules)
        }
      }
    }
  }

  get best() { return this.highest }
  get hasRecords() { return this.days.size > 0 }
  get(day: string) { return this.days.get(day) }

  monthBest(month: string) {
    let best: number | undefined
    for (const record of this.days.values()) if (record.day.startsWith(`${month}-`)) best = Math.max(best ?? 0, record.score)
    return best
  }

  landing(score: number) {
    if (!validScore(score)) return
    this.saveDraft(this.draftKey(), { day: localDay(this.now()), score })
  }

  private draftKey() {
    if (!this.draft) {
      const id = [...crypto.getRandomValues(new Uint32Array(4))].map(value => value.toString(16).padStart(8, '0')).join('')
      const key = `${DRAFT_PREFIX}${id}`
      this.draft = key
      // A new tab can recover an abandoned journal without consuming an open tab's run.
      if (this.locks) {
        const holding = new Promise<void>(resolve => { this.releaseDraft = resolve })
        void this.locks.request(key, () => holding).catch(() => undefined)
      }
    }
    return this.draft
  }

  finish(score: number) {
    if (!validScore(score)) return
    const key = this.draftKey()
    const release = this.releaseDraft
    this.releaseDraft = this.draft = undefined
    const day = localDay(this.now())
    this.include(day, score)
    // Persist the finishing date before publishing the daily result.
    if (this.saveDraft(key, { day, score })) void this.commit(key, release)
    else release?.()
  }

  private include(day: string, score: number, rules: EndlessVersion = ENDLESS_VERSION) {
    if ((this.days.get(day)?.score ?? -1) >= score) return
    this.days.set(day, { day, score, world: endlessBand(score), rules })
    this.highest = Math.max(this.highest, score)
    this.revision++
  }

  private saveDraft(key: string, draft: ConfirmedLanding) {
    try { this.driver?.setItem(key, JSON.stringify(draft)); return true }
    catch { return false }
  }

  private recover(key: string) {
    const draft = read(this.driver, key)
    if (draft && typeof draft.day === 'string' && validDay(draft.day) && validScore(draft.score)) {
      this.include(draft.day, draft.score, key.startsWith(EARLIER_DRAFT_PREFIX) ? FIRST_ENDLESS_VERSION : ENDLESS_VERSION)
      return this.commit(key)
    }
  }

  private commit(key: string, release?: () => void) {
    const finalize = () => { if (this.save()) this.removeDraft(key) }
    if (this.locks) return this.locks.request(RECORDS_KEY, finalize).catch(() => undefined).finally(release)
    try { finalize() } finally { release?.() }
  }

  private removeDraft(key: string) {
    try { this.driver?.removeItem(key) } catch { /* Repeating a committed draft leaves the day's maximum intact. */ }
  }

  private save() {
    try {
      this.refresh()
      this.driver?.setItem(RECORDS_KEY, JSON.stringify({ version: ENDLESS_VERSION, days: [...this.days.values()] }))
      return true
    } catch { return false }
  }
}

export function saveReplay(driver: Driver | undefined, replay: Replay, best: boolean) {
  try {
    const data = JSON.stringify(replay)
    driver?.setItem(`drop.replay.v${replay.version}.recent`, data)
    if (best) driver?.setItem(`drop.replay.v${replay.version}.best`, data)
  } catch { /* Play and date records can continue when a replay exceeds storage quota. */ }
}
