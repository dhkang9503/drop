import { randomAt } from './random'
import { type Block, type Rules, DEFAULT_RULES, WIDTH, distanceFor, fallDistance, fallMs, heightFor, judge, keepInBounds, topOf, widthFor } from './rules'

export type Phase = 'HOME' | 'AIMING' | 'FALLING' | 'RESOLVING' | 'GAME_OVER_ANIMATION' | 'RESULT' | 'PAUSED'
export type Mode = 'normal' | 'daily'
export type Session = { seed: number; mode: Mode; day?: string }
export type Landing = ReturnType<typeof judge> & { block: Block; streak: number; at: number; id: number }
export const CAMERA_MS = 220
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
  perfect = 0
  streak = 0
  maxStreak = 0
  onLanding?: (landing: Landing) => void
  onAim?: (x: number, time: number) => void
  onDrop?: (x: number, time: number) => void
  private previousPhase: Phase = 'HOME'
  private nextLandingId = 0

  constructor(readonly rules: Readonly<Rules> = DEFAULT_RULES) {}

  get score() { return this.tower.length }
  get top() { return this.tower.at(-1) }
  get height() { return topOf(this.top) }
  get scenePhase() { return this.phase === 'PAUSED' ? this.previousPhase : this.phase }

  start(session: Session) {
    this.session = session
    this.tower = []
    this.active = undefined
    this.landing = undefined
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
    const next = keepInBounds(this.active.x + dx, this.active.width)
    if (this.active.x === next) return
    this.active.x = next
    this.onAim?.(next, this.time)
  }

  drop() {
    if (this.phase !== 'AIMING' || !this.active) return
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
        this.active.bottom = this.height + Math.max(0, distanceFor(this.active.n) - fallDistance(this.phaseTime))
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
      case 'FALLING': return fallMs(distanceFor(this.active?.n ?? 1))
      case 'RESOLVING': return this.landing?.grade === 'FAIL' ? FAILURE_RESOLVE_MS : CAMERA_MS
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
    const width = widthFor(n, this.rules)
    const x = n === 1 ? WIDTH / 2 : width / 2 + randomAt(this.session.seed, n) * (WIDTH - width)
    this.active = { n, width, x, height: heightFor(n), bottom: this.height + distanceFor(n) }
    this.change('AIMING')
  }

  private land() {
    const block = this.active
    if (!block) return
    block.bottom = this.height
    const result = judge(this.top, block, this.rules)
    this.active = undefined
    this.streak = result.grade === 'PERFECT' ? this.streak + 1 : 0
    if (result.grade === 'PERFECT') {
      this.perfect++
      this.maxStreak = Math.max(this.maxStreak, this.streak)
    }
    if (result.grade !== 'FAIL') this.tower.push(block)
    this.landing = { ...result, block, streak: this.streak, at: this.time, id: ++this.nextLandingId }
    this.change('RESOLVING')
    this.onLanding?.(this.landing)
  }
}
