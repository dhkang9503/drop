import { randomAt } from './random'
import { blockPlan } from './flight'
import { type Block, type Rules, DEFAULT_RULES, WIDTH, aimInBounds, distanceFor, fallDistance, fallMs, heightFor, judge, topOf, widthFor, zoneFor } from './rules'

export type Phase = 'HOME' | 'AIMING' | 'FALLING' | 'RESOLVING' | 'GAME_OVER_ANIMATION' | 'RESULT' | 'PAUSED'
export type Mode = 'normal' | 'daily'
export type Session = { seed: number; mode: Mode; day?: string; best?: number }
export type Landing = ReturnType<typeof judge> & { block: Block; streak: number; at: number; id: number; newRecord: boolean; zoneUp: boolean; aimX: number }
export const CAMERA_MS = 150
const V1_CAMERA_MS = 220
const V1_GRAVITY = 1200
export const FAILURE_RESOLVE_MS = 90
export const RESULT_CAMERA_MS = 1000

export class Game {
  session: Session = { seed: 0, mode: 'normal' }
  phase: Phase = 'HOME'
  phaseTime = 0
  time = 0
  tower: Block[] = []
  active?: Block
  landing?: Landing
  style = 0
  perfect = 0
  streak = 0
  maxStreak = 0
  onLanding?: (landing: Landing) => void
  onAim?: (x: number, time: number) => void
  onDrop?: (x: number, time: number) => void
  private previousPhase: Phase = 'HOME'
  private nextLandingId = 0
  private dropX = 0

  constructor(readonly rules: Readonly<Rules> = DEFAULT_RULES) {}

  get score() { return this.tower.length }
  get top() { return this.tower.at(-1) }
  get height() { return topOf(this.top) }
  get zone() { return zoneFor(this.score + 1) }
  get cameraMs() { return this.rules.version === 1 ? V1_CAMERA_MS : CAMERA_MS }
  get nearRecord() {
    const best = this.session.best ?? 0
    return this.rules.version !== 1 && best >= 10 && this.score <= best && best - this.score <= 5
  }
  get fallDuration() {
    return this.active?.flight?.duration ?? fallMs(distanceFor(this.active?.n ?? 1), V1_GRAVITY)
  }
  get scenePhase() { return this.phase === 'PAUSED' ? this.previousPhase : this.phase }

  start(session: Session) {
    this.session = session
    this.tower = []
    this.active = undefined
    this.landing = undefined
    this.style = 0
    this.perfect = 0
    this.streak = 0
    this.maxStreak = 0
    this.time = 0
    this.nextLandingId = 0
    this.spawn()
  }

  home() {
    this.change('HOME')
  }

  aimBy(dx: number) {
    if (this.phase !== 'AIMING' || !this.active || !Number.isFinite(dx)) return
    const next = aimInBounds(this.active.x + dx, this.active.width, this.rules)
    if (this.active.x === next) return
    this.active.x = next
    this.onAim?.(next, this.time)
  }

  drop() {
    if (this.phase !== 'AIMING' || !this.active) return
    this.dropX = this.active.x
    this.change('FALLING')
    this.onDrop?.(this.active.x, this.time)
  }

  pause() {
    if (this.phase === 'PAUSED' || this.phase === 'HOME' || this.phase === 'RESULT') return
    this.previousPhase = this.phase
    this.phase = 'PAUSED'
  }

  resume() {
    if (this.phase === 'PAUSED') this.phase = this.previousPhase
  }

  tick(ms: number) {
    if (!Number.isFinite(ms) || ms <= 0) return
    let remaining = ms
    while (remaining > 0) {
      if (this.phase === 'HOME' || this.phase === 'PAUSED' || this.phase === 'RESULT') return
      const duration = this.duration()
      const step = Math.min(remaining, Math.max(0, duration - this.phaseTime))
      this.phaseTime += step
      this.time += step
      remaining -= step
      if (this.phase === 'FALLING' && this.active) {
        const { flight, n } = this.active
        this.active.bottom = this.height + Math.max(0, distanceFor(n) - fallDistance(this.phaseTime, flight?.gravity ?? V1_GRAVITY))
        if (flight) {
          const progress = Math.min(1, this.phaseTime / duration)
          this.active.x = this.dropX + flight.wind * (flight.inertial ? progress : progress ** 2)
        }
      }
      if (this.phaseTime + 1e-9 < duration) return
      if (this.phase === 'FALLING') this.land()
      else if (this.phase === 'RESOLVING') {
        if (this.landing?.grade === 'FAIL') this.change('GAME_OVER_ANIMATION')
        else this.spawn()
      } else if (this.phase === 'GAME_OVER_ANIMATION') this.change('RESULT')
      else return
    }
  }

  private duration() {
    switch (this.phase) {
      case 'FALLING': return this.fallDuration
      case 'RESOLVING': return this.landing?.grade === 'FAIL' ? FAILURE_RESOLVE_MS : this.cameraMs
      case 'GAME_OVER_ANIMATION': return RESULT_CAMERA_MS
      default: return Infinity
    }
  }

  private change(phase: Phase) {
    this.phase = phase
    this.phaseTime = 0
  }

  private spawn() {
    const n = this.score + 1
    const plan = this.rules.version === 1 ? { width: widthFor(n, this.rules) }
      : blockPlan(this.session.seed, n, this.top, this.rules)
    const x = n === 1 ? WIDTH / 2 : plan.width / 2 + randomAt(this.session.seed, n) * (WIDTH - plan.width)
    this.active = { ...plan, n, x, height: heightFor(n), bottom: this.height + distanceFor(n) }
    this.change('AIMING')
  }

  private land() {
    const block = this.active
    if (!block) return
    if (block.flight) block.x = this.dropX + block.flight.wind
    block.bottom = this.height
    const result = judge(this.top, block, this.rules)
    this.active = undefined
    this.streak = result.grade === 'PERFECT' ? this.streak + 1 : 0
    if (result.grade === 'PERFECT') {
      this.perfect++
      if (block.flight) this.style += 100 + (block.flight.wind ? 50 : 0) + (block.flight.weight !== 'normal' ? 50 : 0)
      this.maxStreak = Math.max(this.maxStreak, this.streak)
    }
    const success = result.grade !== 'FAIL'
    const previousZone = this.zone
    if (success) this.tower.push(block)
    const best = this.session.best ?? 0
    this.landing = { ...result, block, streak: this.streak, at: this.time, id: ++this.nextLandingId, aimX: this.dropX,
      newRecord: success && best >= 10 && this.score === best + 1, zoneUp: success && this.zone !== previousZone }
    this.change('RESOLVING')
    this.onLanding?.(this.landing)
  }
}
