import { Game, type Session } from '../engine/game'
import { JOURNEY_LENGTH, JOURNEY_RULES, JOURNEY_VERSION, STAGE_CLEAR_MS, STAGE_SIZE, type Choice } from '../engine/journey'
import { CLOCK_EPSILON, PRESSURE_RULES, PRESSURE_VERSION, validPressure, type DropTiming, type Pressure } from '../engine/pressure'
import { RULE_VERSION, V1_RULES, WIDTH, type RuleVersion } from '../engine/rules'

export type Move = { x: number; at: number }
export type Drop = Move & { moves: Move[]; timing?: DropTiming }
export type Result = { score: number; height: number; perfect: number; maxStreak: number; style?: number; failed: boolean }
export type Gate = { kind: Choice | 'skip'; at: number }
export type Replay = { version: RuleVersion; session: Session; drops: Drop[]; result: Result; gates?: Gate[] }

export type LiveReplay = {
  replay: Replay; pending?: Drop; moves: Move[]; at: number; aimAt?: number; x?: number;
  remaining?: number; bonus?: boolean; runOrigin?: number;
}

export const stats = (game: Game): Result => ({
  score: game.score, height: game.height, perfect: game.perfect,
  maxStreak: game.maxStreak, ...(game.rules.version === 1 ? {} : { style: game.style }), failed: game.landing?.grade === 'FAIL',
})

export class Recorder {
  private moves: Move[] = []
  private pending?: Drop
  private readonly drops: Drop[]
  private readonly gates: Gate[]

  constructor(private readonly session: Session, checkpoint?: Replay, live?: LiveReplay) {
    this.drops = checkpoint?.drops.slice() ?? []
    this.gates = checkpoint?.gates?.slice() ?? []
    this.pending = live?.pending
    this.moves = live?.moves.slice() ?? []
  }

  aim(x: number, at: number) { this.moves.push({ x, at }) }

  drop(x: number, at: number, timing?: DropTiming) {
    this.pending = { x, at, moves: this.moves, ...(timing ? { timing } : {}) }
    this.moves = []
  }

  gate(kind: Gate['kind'], at: number) { this.gates.push({ kind, at }) }

  confirmed(game: Game): Replay {
    if (this.pending) this.drops.push(this.pending)
    this.pending = undefined
    return this.replay(game)
  }

  capture(game: Game): LiveReplay {
    const timer = game.aimTimer
    return { replay: this.replay(game), at: game.time, pending: this.pending, moves: this.moves,
      aimAt: timer && !timer.grace ? game.aimStartedAt : undefined, x: game.active?.x,
      remaining: timer?.remaining, bonus: timer?.bonus }
  }

  private replay(game: Game): Replay {
    // Store serializes synchronously, so this recorder can keep appending in O(1).
    return { version: game.rules.version ?? RULE_VERSION, session: this.session, drops: this.drops, result: stats(game), ...(game.isJourney ? { gates: this.gates } : {}) }
  }
}

export class Playback {
  readonly game: Game
  time = 0
  private dropIndex = 0
  private moveIndex = 0
  private gateIndex = 0
  private graceHandled = false
  private observed?: { x: number; at: number; timing?: DropTiming }

  constructor(readonly replay: Replay, private readonly liveAimAt?: number) {
    const timed = replay.version === PRESSURE_VERSION
    if (!timed && (replay.version === JOURNEY_VERSION) !== (replay.session.mode === 'journey')) throw new Error('Replay mode and rules mismatch')
    if (![1, RULE_VERSION, JOURNEY_VERSION, PRESSURE_VERSION].includes(replay.version)) throw new Error('Unsupported replay rules')
    this.game = new Game(timed ? PRESSURE_RULES : replay.version === 1 ? V1_RULES : replay.version === JOURNEY_VERSION ? JOURNEY_RULES : undefined)
    this.game.start(replay.session)
    this.game.onDrop = (x, at, timing) => { this.observed = { x, at, timing } }
  }

  advance(to: number) {
    if (!Number.isFinite(to) || to < this.time) throw new Error('Replay clock must advance')
    while (true) {
      const drop = this.replay.drops[this.dropIndex]
      const sample = drop?.moves[this.moveIndex] ?? drop
      const gate = this.replay.gates?.[this.gateIndex]
      const graceAt = !this.graceHandled && this.replay.session.grace
        ? this.replay.drops[0]?.timing?.aimAt ?? this.liveAimAt : undefined
      if (graceAt !== undefined && graceAt <= to && (!sample || graceAt <= sample.at)) {
        this.step(graceAt)
        this.game.touchAim()
        this.graceHandled = true
        continue
      }
      if (gate && gate.at <= to && (!sample || gate.at <= sample.at)) {
        this.step(gate.at)
        if (gate.kind === 'skip' && this.game.phase === 'STAGE_CLEAR') this.game.skipClear()
        else if (gate.kind !== 'skip' && this.game.phase === 'CHOOSING') this.game.choose(gate.kind)
        else throw new Error('Invalid replay gate')
        this.gateIndex++
        continue
      }
      if (!sample || sample.at > to) break
      this.step(sample.at)
      if (sample === drop && drop.timing?.automatic) {
        this.checkDrop(drop)
      } else {
        if (this.game.phase !== 'AIMING' || !this.game.active) throw new Error('Invalid replay input time')
        this.game.aimBy(sample.x - this.game.active.x)
        if (sample === drop) {
          this.game.drop()
          if (drop.timing) this.checkDrop(drop)
        }
      }
      if (sample === drop) {
        this.dropIndex++
        this.moveIndex = 0
      } else this.moveIndex++
    }
    this.step(to)
  }

  private step(to: number) {
    this.game.tick(Math.max(0, to - this.time))
    this.time = to
  }

  private checkDrop(drop: Drop) {
    const event = this.observed
    const timing = drop.timing!
    if (!event?.timing || Math.abs(event.at - drop.at) > CLOCK_EPSILON || Math.abs(event.x - drop.x) > CLOCK_EPSILON ||
        Math.abs(event.timing.aimAt - timing.aimAt) > CLOCK_EPSILON || event.timing.automatic !== timing.automatic ||
        event.timing.bonus !== timing.bonus || (event.timing.remaining === null) !== (timing.remaining === null) ||
        Math.abs((event.timing.remaining ?? 0) - (timing.remaining ?? 0)) > CLOCK_EPSILON) throw new Error('Replay drop mismatch')
    this.observed = undefined
  }

  static restoreLive(live: LiveReplay) {
    if (!validLive(live)) throw new Error('Invalid live run')
    const replay = live.pending ? { ...live.replay, drops: [...live.replay.drops, live.pending] } : live.replay
    const player = new Playback(replay, live.aimAt)
    player.advance(live.at)
    const { game } = player
    if (live.x !== undefined && game.phase === 'AIMING') {
      if (!game.active) throw new Error('Missing saved block')
      if (live.moves.length) game.aimBy(live.x - game.active.x)
    }
    if (!sameResult(stats(game), live.replay.result) || !near(game.active?.x, live.x) ||
        !near(game.aimTimer?.remaining, live.remaining) || game.aimTimer?.bonus !== live.bonus) throw new Error('Live run mismatch')
    return game
  }

  static restore(replay: Replay) {
    if (replay.result.failed || replay.result.score !== replay.drops.length) throw new Error('Invalid checkpoint')
    const player = new Playback(replay)
    const lastDrop = replay.drops.at(-1)
    if (lastDrop) {
      player.advance(lastDrop.at)
      const lastGate = replay.gates?.at(-1)
      const staged = player.game.isJourney && (!player.game.isTimed || replay.result.score % STAGE_SIZE === 0)
      const end = lastDrop.at + player.game.fallDuration + player.game.cameraMs + (staged ? STAGE_CLEAR_MS : 0)
      player.advance(Math.max(end, lastGate?.at ?? 0) + 1e-6)
      if (player.game.isJourney && player.game.phase === 'AIMING') {
        player.game.time -= player.game.phaseTime
        player.game.phaseTime = 0
      }
    }
    const result = stats(player.game)
    if ((player.game.phase !== 'AIMING' && !(player.game.isJourney && result.score === JOURNEY_LENGTH && player.game.phase === 'RESULT')) || !sameResult(result, replay.result)) throw new Error('Checkpoint result mismatch')
    return player.game
  }
}

export function sameResult(a: Result, b: Result) {
  return a.score === b.score && a.height === b.height && a.perfect === b.perfect &&
    a.maxStreak === b.maxStreak && a.style === b.style && a.failed === b.failed
}

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const uint = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
export function validReplay(value: unknown): value is Replay {
  if (!record(value) || (value.version !== 1 && value.version !== RULE_VERSION && value.version !== JOURNEY_VERSION && value.version !== PRESSURE_VERSION) || !record(value.session) ||
      !record(value.result) || !Array.isArray(value.drops)) return false
  const { session, result, drops } = value
  const timed = value.version === PRESSURE_VERSION
  const journey = session.mode === 'journey'
  if ((journey && value.version !== JOURNEY_VERSION && !timed) || (!journey && value.version === JOURNEY_VERSION) ||
      (timed && (!validPressure(session.pressure) || (session.grace !== undefined && typeof session.grace !== 'boolean') ||
          (session.grace === true && session.mode === 'daily') || (session.historical !== undefined && !uint(session.historical))))) return false
  if ((journey ? session.mode !== 'journey' : session.mode !== 'normal' && session.mode !== 'daily') || !uint(session.seed) || session.seed > 0xffffffff ||
      (session.best !== undefined && !uint(session.best)) ||
      (session.mode === 'daily' && (typeof session.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(session.day)))) return false
  if (![result.score, result.height, result.perfect, result.maxStreak].every(uint) ||
      (value.version !== 1 ? !uint(result.style) : result.style !== undefined) ||
      typeof result.failed !== 'boolean' || drops.length !== Number(result.score) + Number(result.failed)) return false
  if (journey) {
    if (!Array.isArray(value.gates) || Number(result.score) > JOURNEY_LENGTH) return false
    let last = 0
    for (const gate of value.gates as unknown[]) {
      if (!record(gate) || (gate.kind !== 'small' && gate.kind !== 'large' && gate.kind !== 'skip') ||
          typeof gate.at !== 'number' || !Number.isFinite(gate.at) || gate.at < last) return false
      last = gate.at
    }
  } else if (value.gates !== undefined) return false
  let clock = 0
  for (const drop of drops as unknown[]) {
    if (!record(drop) || !Array.isArray(drop.moves)) return false
    const moves: unknown[] = drop.moves
    if (!isMove(drop)) return false
    for (const sample of moves) {
      if (!isMove(sample) || sample.at < clock || sample.at > drop.at) return false
      clock = sample.at
    }
    if (drop.at < clock || !validTiming(drop.timing, timed, drop.at)) return false
    clock = drop.at
  }
  return true
}

function isMove(value: unknown): value is Move & Record<string, unknown> {
  return record(value) && typeof value.x === 'number' && value.x >= 0 && value.x <= WIDTH &&
    typeof value.at === 'number' && Number.isFinite(value.at) && value.at >= 0
}

const near = (a: number | undefined, b: number | undefined) => a === b ||
  (a !== undefined && b !== undefined && Math.abs(a - b) <= CLOCK_EPSILON)

function validTiming(value: unknown, timed: boolean, at: number): value is DropTiming | undefined {
  if (!timed) return value === undefined
  return record(value) && typeof value.aimAt === 'number' && Number.isFinite(value.aimAt) &&
    value.aimAt >= -CLOCK_EPSILON && value.aimAt <= at + CLOCK_EPSILON &&
    (value.remaining === null || (typeof value.remaining === 'number' && Number.isFinite(value.remaining) && value.remaining >= 0)) &&
    typeof value.automatic === 'boolean' && typeof value.bonus === 'boolean' && (!value.automatic || value.remaining === 0)
}

function validLive(value: unknown): value is LiveReplay {
  if (!record(value) || !validReplay(value.replay) || value.replay.version !== PRESSURE_VERSION ||
      typeof value.at !== 'number' || !Number.isFinite(value.at) || value.at < 0 ||
      !Array.isArray(value.moves) || !value.moves.every(isMove)) return false
  const end = value.at
  const previous = Math.max(value.replay.drops.at(-1)?.at ?? 0, value.replay.gates?.at(-1)?.at ?? 0)
  if (end < previous || (value.aimAt !== undefined && (typeof value.aimAt !== 'number' || !Number.isFinite(value.aimAt) || value.aimAt > end + CLOCK_EPSILON)) ||
      (value.runOrigin !== undefined && (typeof value.runOrigin !== 'number' || !Number.isFinite(value.runOrigin) || value.runOrigin < 0 || value.runOrigin > end)) ||
      (value.x !== undefined && (typeof value.x !== 'number' || !Number.isFinite(value.x))) ||
      (value.remaining !== undefined && (typeof value.remaining !== 'number' || !Number.isFinite(value.remaining) || value.remaining < 0)) ||
      (value.bonus !== undefined && typeof value.bonus !== 'boolean')) return false
  const pending = value.pending
  return pending === undefined || (record(pending) && isMove(pending) && pending.at >= previous && pending.at <= end &&
    validTiming(pending.timing, true, pending.at) && Array.isArray(pending.moves) && pending.moves.every(isMove))
}

// Historical placements retain their original rules and positions before the first timed block.
export function migrateCheckpoint(old: Replay, pressure: Pressure) {
  if (old.result.failed || old.version === PRESSURE_VERSION) throw new Error('Invalid historical checkpoint')
  const session = { ...old.session, pressure, historical: old.result.score }
  const game = new Game(PRESSURE_RULES)
  const recorder = new Recorder(session)
  game.start(session)
  game.onDrop = (x, at, timing) => recorder.drop(x, at, timing)
  game.onGate = (kind, at) => recorder.gate(kind, at)
  const choices = (old.gates ?? []).filter(gate => gate.kind !== 'skip')
  let choice = 0
  let replay = recorder.confirmed(game)
  game.onLanding = () => { replay = recorder.confirmed(game) }
  for (const drop of old.drops) {
    if (game.phase === 'STAGE_CLEAR') game.skipClear()
    if (game.phase === 'CHOOSING') {
      const gate = choices[choice++]
      if (!gate || gate.kind === 'skip') throw new Error('Missing historical choice')
      game.choose(gate.kind)
    }
    if (game.phase !== 'AIMING' || !game.active) throw new Error('Invalid historical placement')
    game.aimBy(drop.x - game.active.x)
    game.drop()
    game.tick(game.fallDuration + game.cameraMs + 1e-7)
  }
  if (!sameResult(replay.result, old.result)) throw new Error('Historical result mismatch')
  return replay
}
