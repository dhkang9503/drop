import { type Experiment, experimentKey } from './experiments'
import type { Grade } from '../engine/rules'
import type { Mode } from '../engine/game'
import type { Choice } from '../engine/journey'

type Timed = { mode: Mode; ms: number }
type Event = { kind: 'first' | 'aim'; block: number; stage?: number } & Timed |
  { kind: 'stage-start' | 'stage-clear' | 'stage-fail' | 'retry' | 'stage-followed'; stage: number } |
  { kind: 'choice'; stage: number; choice: Choice } | { kind: 'collection' } |
  { kind: 'land'; zone: number; automatic: boolean; grade: Grade; bonus: boolean; used: boolean } & Timed |
  { kind: 'run-end'; outcome: 'failed' | 'cleared' | 'abandoned' } & Timed |
  { kind: 'retry-run'; mode: Mode }
type Source = 'person' | 'automation'
type UsageData = { events: Event[]; time: Record<Mode, number> }
type Driver = Pick<Storage, 'getItem' | 'setItem'>
const KEY = 'drop.usage.v2'
const LIMIT = 2200
const empty = (): UsageData => ({ events: [], time: { normal: 0, daily: 0, journey: 0 } })

export class Usage {
  private readonly history: Record<Source, UsageData> = { person: empty(), automation: empty() }

  private readonly key: string

  constructor(readonly source: Source, private readonly driver?: Driver, private readonly experiment?: Experiment) {
    this.key = experiment ? `${KEY}.${experimentKey(experiment)}` : KEY
    try {
      const data = JSON.parse(driver?.getItem(this.key) ?? 'null')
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
    try { this.driver?.setItem(this.key, JSON.stringify(this.history)) } catch { /* Optional local diagnostics. */ }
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
      const drops = data.events.filter(e => e.kind === 'land')
      const times = drops.map(e => e.ms).sort((a, b) => a - b)
      const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
      const middle = Math.floor(times.length / 2)
      const ratio = (count: number, total: number) => total ? count / total : null
      const automatic = drops.filter(e => e.automatic)
      const bonus = drops.filter(e => e.bonus)
      const ends = data.events.filter(e => e.kind === 'run-end')
      const failures = ends.filter(e => e.outcome === 'failed')
      const pressure = {
        samples: drops.length, meanAimMs: mean(times),
        medianAimMs: times.length ? times.length % 2 ? times[middle] : (times[middle] + times[middle - 1]) / 2 : null,
        p90AimMs: times[Math.ceil(times.length * .9) - 1] ?? null,
        automaticRate: ratio(automatic.length, drops.length),
        automaticSuccess: ratio(automatic.filter(e => e.grade !== 'FAIL').length, automatic.length),
        perfectRate: ratio(drops.filter(e => e.grade === 'PERFECT').length, drops.length),
        bonusUseRate: ratio(bonus.filter(e => e.used).length, bonus.length),
        failuresByWorld: Array.from({ length: 6 }, (_, zone) => {
          const entries = drops.filter(e => e.zone === zone)
          return ratio(entries.filter(e => e.grade === 'FAIL').length, entries.length)
        }),
        meanRunMs: mean(ends.map(e => e.ms)),
        retryRate: ratio(data.events.filter(e => e.kind === 'retry-run').length, failures.length),
        abandonRate: ratio(ends.filter(e => e.outcome === 'abandoned').length, ends.length),
      }
      return { ...data, pressure, stages, choices: { small, large, smallShare: small + large ? small / (small + large) : null },
        collectionViews: data.events.filter(e => e.kind === 'collection').length }
    }
    return { version: 2, experiment: this.experiment, eventWindow: LIMIT, person: summary(this.history.person), automation: summary(this.history.automation) }
  }
}
