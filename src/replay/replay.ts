import { Game, type Session } from '../engine/game'
import { JOURNEY_LENGTH, JOURNEY_RULES, JOURNEY_VERSION, STAGE_CLEAR_MS, type Choice } from '../engine/journey'
import { RULE_VERSION, V1_RULES, WIDTH, type RuleVersion } from '../engine/rules'

export type Move = { x: number; at: number }
export type Drop = Move & { moves: Move[] }
export type Result = { score: number; height: number; perfect: number; maxStreak: number; style?: number; failed: boolean }
export type Gate = { kind: Choice | 'skip'; at: number }
export type Replay = { version: RuleVersion; session: Session; drops: Drop[]; result: Result; gates?: Gate[] }

export const stats = (game: Game): Result => ({
  score: game.score, height: game.height, perfect: game.perfect,
  maxStreak: game.maxStreak, ...(game.rules.version === 1 ? {} : { style: game.style }), failed: game.landing?.grade === 'FAIL',
})

export class Recorder {
  private moves: Move[] = []
  private pending?: Drop
  private readonly drops: Drop[]
  private readonly gates: Gate[]

  constructor(private readonly session: Session, checkpoint?: Replay) {
    this.drops = checkpoint?.drops.slice() ?? []
    this.gates = checkpoint?.gates?.slice() ?? []
  }

  aim(x: number, at: number) { this.moves.push({ x, at }) }

  drop(x: number, at: number) {
    this.pending = { x, at, moves: this.moves }
    this.moves = []
  }

  gate(kind: Gate['kind'], at: number) { this.gates.push({ kind, at }) }

  confirmed(game: Game): Replay {
    if (this.pending) this.drops.push(this.pending)
    this.pending = undefined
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

  constructor(readonly replay: Replay) {
    if ((replay.version === JOURNEY_VERSION) !== (replay.session.mode === 'journey')) throw new Error('Replay mode and rules mismatch')
    if (![1, RULE_VERSION, JOURNEY_VERSION].includes(replay.version)) throw new Error('Unsupported replay rules')
    this.game = new Game(replay.version === 1 ? V1_RULES : replay.version === JOURNEY_VERSION ? JOURNEY_RULES : undefined)
    this.game.start(replay.session)
  }

  advance(to: number) {
    if (!Number.isFinite(to) || to < this.time) throw new Error('Replay clock must advance')
    while (true) {
      const drop = this.replay.drops[this.dropIndex]
      const sample = drop?.moves[this.moveIndex] ?? drop
      const gate = this.replay.gates?.[this.gateIndex]
      if (gate && gate.at <= to && (!sample || gate.at <= sample.at)) {
        this.game.tick(gate.at - this.time)
        this.time = gate.at
        if (gate.kind === 'skip' && this.game.phase === 'STAGE_CLEAR') this.game.skipClear()
        else if (gate.kind !== 'skip' && this.game.phase === 'CHOOSING') this.game.choose(gate.kind)
        else throw new Error('Invalid replay gate')
        this.gateIndex++
        continue
      }
      if (!sample || sample.at > to) break
      this.game.tick(Math.max(0, sample.at - this.time))
      this.time = sample.at
      if (this.game.phase !== 'AIMING' || !this.game.active) throw new Error('Invalid replay input time')
      this.game.aimBy(sample.x - this.game.active.x)
      if (sample === drop) {
        this.game.drop()
        this.dropIndex++
        this.moveIndex = 0
      } else this.moveIndex++
    }
    this.game.tick(to - this.time)
    this.time = to
  }

  static restore(replay: Replay) {
    if (replay.result.failed || replay.result.score !== replay.drops.length) throw new Error('Invalid checkpoint')
    const player = new Playback(replay)
    const lastDrop = replay.drops.at(-1)
    if (lastDrop) {
      player.advance(lastDrop.at)
      const lastGate = replay.gates?.at(-1)
      const end = lastDrop.at + player.game.fallDuration + player.game.cameraMs + (player.game.isJourney ? STAGE_CLEAR_MS : 0)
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
  if (!record(value) || (value.version !== 1 && value.version !== RULE_VERSION && value.version !== JOURNEY_VERSION) || !record(value.session) ||
      !record(value.result) || !Array.isArray(value.drops)) return false
  const { session, result, drops } = value
  const journey = value.version === JOURNEY_VERSION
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
    if (drop.at < clock) return false
    clock = drop.at
  }
  return true
}

function isMove(value: unknown): value is Move {
  return record(value) && typeof value.x === 'number' && value.x >= 0 && value.x <= WIDTH &&
    typeof value.at === 'number' && Number.isFinite(value.at) && value.at >= 0
}
