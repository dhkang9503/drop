import type { Mode } from '../engine/game'
import type { Choice } from '../engine/journey'

type Timed = { mode: Mode; ms: number }
type Event = { kind: 'first' | 'aim'; block: number; stage?: number } & Timed |
  { kind: 'stage-start' | 'stage-clear' | 'stage-fail' | 'retry' | 'stage-followed'; stage: number } |
  { kind: 'choice'; stage: number; choice: Choice } | { kind: 'collection' }
type Source = 'person' | 'automation'
type UsageData = { events: Event[]; time: Record<Mode, number> }
type Driver = Pick<Storage, 'getItem' | 'setItem'>
const KEY = 'drop.usage.v1'
const LIMIT = 2200
const empty = (): UsageData => ({ events: [], time: { normal: 0, daily: 0, journey: 0 } })

export class Usage {
  private readonly history: Record<Source, UsageData> = { person: empty(), automation: empty() }

  constructor(readonly source: Source, private readonly driver?: Driver) {
    try {
      const data = JSON.parse(driver?.getItem(KEY) ?? 'null')
      for (const key of ['person', 'automation'] as const) {
        const value = data?.[key]
        if (!Array.isArray(value?.events)) continue
        this.history[key].events = value.events.filter((event: unknown) =>
          event !== null && typeof event === 'object' && 'kind' in event).slice(-LIMIT)
        for (const mode of ['normal', 'daily', 'journey'] as const) {
          const ms = value.time?.[mode]
          if (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0) this.history[key].time[mode] = ms
        }
      }
    } catch { /* Optional local diagnostics. */ }
  }

  add(event: Event) {
    const events = this.history[this.source].events
    events.push(event)
    if (events.length > LIMIT) events.shift()
    this.save()
  }

  stageFollowed(stage: number) { this.add({ kind: 'stage-followed', stage }) }

  elapsed(mode: Mode, ms: number) {
    this.history[this.source].time[mode] += ms
  }

  save() {
    try { this.driver?.setItem(KEY, JSON.stringify(this.history)) } catch { /* Optional local diagnostics. */ }
  }

  export() {
    const summary = (data: UsageData) => {
      const stages = Array.from({ length: 6 }, (_, stage) => {
        const count = (kind: string) => data.events.filter(e => e.kind === kind && 'stage' in e && e.stage === stage).length
        const starts = count('stage-start')
        return { stage: stage + 1, starts, clears: count('stage-clear'), failures: count('stage-fail'), retries: count('retry'), followed: count('stage-followed') }
      }).map(row => ({
        ...row,
        completionPerStart: row.starts ? row.clears / row.starts : null,
        successAmongResolved: row.clears + row.failures ? row.clears / (row.clears + row.failures) : null,
        nextStageStartsPerClear: row.clears && row.stage < 6 ? row.followed / row.clears : null,
      }))
      const small = data.events.filter(e => e.kind === 'choice' && e.choice === 'small').length
      const large = data.events.filter(e => e.kind === 'choice' && e.choice === 'large').length
      return { ...data, stages, choices: { small, large, smallShare: small + large ? small / (small + large) : null },
        collectionViews: data.events.filter(e => e.kind === 'collection').length }
    }
    return { version: 1, eventWindow: LIMIT, person: summary(this.history.person), automation: summary(this.history.automation) }
  }
}
