import { randomAt } from './random'
import { blockPlan } from './flight'
import { choiceBlock, journeyPlan, JOURNEY_LENGTH, STAGE_CLEAR_MS, STAGE_SIZE, stageFor, type Candidates, type Choice } from './journey'
import { aimLimit, CLOCK_EPSILON, PRESSURE_VERSION, TUTORIAL_GRACE, type Pressure, type AimTimer, type DropTiming } from './pressure'
import { type Block, type Rules, DEFAULT_RULES, ENDLESS_VERSION, endlessBand, WIDTH, aimInBounds, distanceFor, fallDistance, fallMs, heightFor, isEndlessVersion, judge, topOf, widthFor, zoneFor } from './rules'

export type Phase = 'HOME' | 'AIMING' | 'FALLING' | 'RESOLVING' | 'GAME_OVER_ANIMATION' | 'RESULT' | 'PAUSED' | 'CHOOSING' | 'STAGE_CLEAR'
export type ClassicMode = 'normal' | 'daily'
export type Mode = ClassicMode | 'journey'
export type Session = { seed: number; mode: Mode; day?: string; best?: number; pressure?: Pressure; grace?: boolean; historical?: number }
export type Landing = ReturnType<typeof judge> & { block: Block; streak: number; at: number; id: number; newRecord: boolean; zoneUp: boolean; aimX: number; timing?: DropTiming }
type StageClear = { final: boolean }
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
  private cleared?: StageClear
  bandChange?: { from: number; at: number }
  choices?: Candidates
  onGate?: (kind: 'skip' | Choice, at: number) => void
  onLanding?: (landing: Landing) => void
  onAim?: (x: number, time: number) => void
  onDrop?: (x: number, time: number, timing?: DropTiming) => void
  private previousPhase: Phase = 'HOME'
  private nextLandingId = 0
  private dropX = 0
  private dropTiming?: DropTiming
  private graceDelay = 0

  constructor(readonly rules: Readonly<Rules> = DEFAULT_RULES) {}

  get score() { return this.tower.length }
  get top() { return this.tower.at(-1) }
  get height() { return topOf(this.top) }
  get isEndless() { return isEndlessVersion(this.rules.version) }
  get isJourney() { return !this.isEndless && this.session.mode === 'journey' }
  get progressionBand() { return this.isEndless ? endlessBand(this.score) : this.isJourney ? stageFor(this.score + 1) : zoneFor(this.score + 1) }
  get cameraMs() { return this.rules.version === 1 ? V1_CAMERA_MS : CAMERA_MS }
  get nearRecord() {
    const best = this.session.best ?? 0
    return !this.isJourney && this.rules.version !== 1 && best >= 10 && this.score <= best && best - this.score <= 5
  }
  get fallDuration() {
    return this.active?.flight?.duration ?? fallMs(distanceFor(this.active?.n ?? 1), V1_GRAVITY)
  }
  get isTimed() { return this.isEndless || this.rules.version === PRESSURE_VERSION }
  get timerLimit() {
    return this.isTimed && this.score >= (this.session.historical ?? 0) ? aimLimit(this.progressionBand, this.session.pressure ?? 'standard', this.streak > 0) : undefined
  }
  get lastDropTiming() { return this.dropTiming }
  get aimStartedAt() { return this.time - this.phaseTime + this.graceDelay }
  private get teachingFirstBlock() {
    return this.rules.version === ENDLESS_VERSION && this.session.grace && this.active?.n === 1
  }
  get aimTimer(): AimTimer | undefined {
    const limit = this.timerLimit
    if (limit === undefined || this.scenePhase !== 'AIMING' || !this.active) return
    return {
      block: this.active.n, limit, remaining: this.teachingFirstBlock ? limit : Math.max(0, limit - Math.max(0, this.phaseTime - this.graceDelay)),
      grace: Boolean(this.teachingFirstBlock) || this.phaseTime < this.graceDelay, bonus: this.streak > 0,
    }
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
    this.dropTiming = undefined
    this.nextLandingId = 0
    this.cleared = this.choices = undefined
    this.bandChange = undefined
    this.spawn()
  }

  choose(choice: Choice) {
    if (this.phase !== 'CHOOSING' || !this.choices) return
    this.active = this.choices[choice]
    this.choices = undefined
    this.beginAim()
    this.onGate?.(choice, this.time)
  }

  skipClear() {
    if (this.phase !== 'STAGE_CLEAR') return
    this.onGate?.('skip', this.time)
    this.nextStage()
  }

  private nextStage() {
    const final = this.cleared?.final
    this.cleared = undefined
    if (final) {
      this.change('RESULT')
      return
    }
    this.spawn()
  }

  home() {
    this.change('HOME')
  }

  touchAim() {
    if (this.phase === 'AIMING' && this.phaseTime < this.graceDelay) this.graceDelay = this.phaseTime
  }

  aimBy(dx: number) {
    if (this.phase !== 'AIMING' || !this.active || !Number.isFinite(dx)) return
    this.touchAim()
    const next = aimInBounds(this.active.x + dx, this.active.width, this.rules)
    if (this.active.x === next) return
    this.active.x = next
    this.onAim?.(next, this.time)
  }

  drop() {
    if (this.phase !== 'AIMING' || !this.active) return
    this.touchAim()
    this.launch((this.aimTimer?.remaining ?? Infinity) <= CLOCK_EPSILON)
  }

  private launch(automatic: boolean) {
    const timer = this.aimTimer
    this.dropX = this.active!.x
    this.dropTiming = this.isTimed ? {
      aimAt: this.aimStartedAt,
      remaining: automatic ? 0 : timer?.remaining ?? null,
      automatic,
      bonus: timer?.bonus ?? false,
    } : undefined
    this.change('FALLING')
    this.onDrop?.(this.dropX, this.time, this.dropTiming)
  }

  pause() {
    if (this.phase === 'PAUSED' || this.phase === 'HOME' || this.phase === 'RESULT') return
    this.previousPhase = this.phase
    this.phase = 'PAUSED'
  }

  resume() {
    if (this.phase === 'PAUSED') this.phase = this.previousPhase
  }

  tick(ms: number, presentNewWorld = false) {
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
      if (this.phase === 'AIMING') this.launch(true)
      else if (this.phase === 'FALLING') this.land()
      else if (this.phase === 'RESOLVING') {
        if (this.landing?.grade === 'FAIL') this.change('GAME_OVER_ANIMATION')
        else if (this.cleared) this.change('STAGE_CLEAR')
        else {
          this.spawn()
          // The live clock begins with a full timer on the first frame of a new difficulty band.
          if (presentNewWorld && this.isEndless && (this.landing?.zoneUp ||
            (this.rules.version === ENDLESS_VERSION && this.active?.flight?.wind))) return
        }
      } else if (this.phase === 'STAGE_CLEAR') this.nextStage()
      else if (this.phase === 'GAME_OVER_ANIMATION') this.change('RESULT')
      else return
    }
  }

  private duration() {
    switch (this.phase) {
      case 'AIMING': return this.teachingFirstBlock ? Infinity : (this.timerLimit ?? Infinity) + this.graceDelay
      case 'FALLING': return this.fallDuration
      case 'RESOLVING': return this.landing?.grade === 'FAIL' ? FAILURE_RESOLVE_MS : this.cameraMs
      case 'GAME_OVER_ANIMATION': return RESULT_CAMERA_MS
      case 'STAGE_CLEAR': return STAGE_CLEAR_MS
      default: return Infinity
    }
  }

  private change(phase: Phase) {
    this.phase = phase
    this.phaseTime = 0
  }

  private spawn() {
    const n = this.score + 1
    const journey = this.isJourney ? journeyPlan(this.session.seed, n, this.top, this.rules) : undefined
    const plan = journey ?? (this.rules.version === 1 ? { width: widthFor(n, this.rules) }
      : blockPlan(this.session.seed, n, this.top, this.rules))
    const x = n === 1 ? WIDTH / 2 : plan.width / 2 + randomAt(this.session.seed, n) * (WIDTH - plan.width)
    const block = { width: plan.width, ...('size' in plan ? { size: plan.size } : {}),
      ...('flight' in plan ? { flight: plan.flight } : {}), n, x, height: heightFor(n), bottom: this.height + distanceFor(n) }
    if (journey?.choices) {
      this.active = undefined
      this.choices = {
        small: choiceBlock(block, journey.choices.small, 'small', this.rules),
        large: choiceBlock(block, journey.choices.large, 'large', this.rules),
      }
      this.change('CHOOSING')
    } else {
      this.active = block
      this.beginAim()
    }
  }

  private beginAim() {
    this.graceDelay = this.rules.version !== ENDLESS_VERSION && this.active?.n === 1 && this.session.mode !== 'daily' && this.session.grace && this.timerLimit !== undefined
      ? TUTORIAL_GRACE : 0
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
      if (!this.isEndless && block.flight) this.style += 100 + (block.flight.wind ? 50 : 0) + (block.flight.weight !== 'normal' ? 50 : 0)
      this.maxStreak = Math.max(this.maxStreak, this.streak)
    }
    const success = result.grade !== 'FAIL'
    const previousBand = this.progressionBand
    if (success) {
      this.tower.push(block)
      if (this.progressionBand !== previousBand) this.bandChange = { from: previousBand, at: this.time }
      if (this.isJourney && this.score % STAGE_SIZE === 0) this.cleared = { final: this.score === JOURNEY_LENGTH }
    }
    const best = this.session.best ?? 0
    this.landing = { ...result, block, streak: this.streak, at: this.time, id: ++this.nextLandingId, aimX: this.dropX, timing: this.dropTiming,
      newRecord: success && (this.isEndless || best >= 10) && this.score === best + 1, zoneUp: success && this.progressionBand !== previousBand }
    this.change('RESOLVING')
    this.onLanding?.(this.landing)
  }
}
