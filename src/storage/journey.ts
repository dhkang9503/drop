import { Game, type Mode } from '../engine/game'
import { JOURNEY_RULES, JOURNEY_VERSION, JOURNEY_LENGTH, STAGE_SIZE, WORLDS } from '../engine/journey'
import { type Block, WIDTH, heightFor, topOf } from '../engine/rules'
import { type Replay, Playback, validReplay } from '../replay/replay'

export const GALLERY_LIMIT = 20
const KEY = 'drop.journey.v3'
type Driver = Pick<Storage, 'getItem' | 'setItem'>
type Checkpoint = {
  seed: number; nextBlock: number; completed: number; tower: Block[]; stars: number[]; unlocked: number[];
  version: typeof JOURNEY_VERSION; next?: Block; replay?: Replay;
}
export type Tower = {
  id: string; tower: Block[]; zone: number; height: number; perfect: number; date: string;
  mode: Mode; version: number;
}

const integer = (value: unknown, max = Number.MAX_SAFE_INTEGER): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object'
const number = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max

function validTower(value: unknown): value is Block[] {
  if (!Array.isArray(value)) return false
  let bottom = 0
  for (const [i, block] of value.entries()) {
    if (!object(block) || block.n !== i + 1 || block.bottom !== bottom || block.height !== heightFor(i + 1) ||
        !number(block.x, 0, WIDTH) || !number(block.width, 24, WIDTH)) return false
    if (block.flight !== undefined) {
      const flight = block.flight
      if (!object(flight) || !number(flight.wind, -WIDTH, WIDTH) || !number(flight.gravity, 1, 10_000) ||
          !number(flight.duration, 1, 1000) || typeof flight.inertial !== 'boolean' ||
          !['normal', 'heavy', 'light'].includes(String(flight.weight))) return false
    }
    bottom += heightFor(i + 1)
  }
  return true
}

function validGallery(value: unknown): value is Tower {
  return object(value) && typeof value.id === 'string' && typeof value.date === 'string' &&
    (value.version === 1 || value.version === 2 || value.version === JOURNEY_VERSION) &&
    (value.mode === 'daily' || value.mode === 'normal' || value.mode === 'journey') &&
    integer(value.zone, WORLDS.length - 1) && validTower(value.tower) && value.tower.length > 0 &&
    integer(value.perfect, value.tower.length) && value.height === topOf(value.tower.at(-1))
}

function validCheckpoint(value: unknown, completed: number): value is Checkpoint {
  return object(value) && value.version === JOURNEY_VERSION && integer(value.seed, 0xffffffff) &&
    value.completed === completed && value.nextBlock === completed * STAGE_SIZE + 1 &&
    validTower(value.tower) && value.tower.length === completed * STAGE_SIZE &&
    (completed === 0 || (validReplay(value.replay) && value.replay.version === JOURNEY_VERSION &&
      !value.replay.result.failed && value.replay.session.seed === value.seed &&
      value.replay.result.score === value.tower.length))
}

export class JourneyStore {
  readonly stars = WORLDS.map(() => 0)
  readonly checkpoints: (Checkpoint | undefined)[] = []
  readonly gallery: Tower[] = []
  music = true
  reducedMotion: boolean | undefined
  windSeen = false
  recent?: Replay

  constructor(private readonly driver?: Driver) {
    try {
      const raw: unknown = JSON.parse(driver?.getItem(KEY) ?? 'null')
      if (!object(raw) || raw.version !== JOURNEY_VERSION) return
      if (Array.isArray(raw.stars)) this.stars.forEach((_, index) => {
        const stars = (raw.stars as unknown[])[index]
        if (integer(stars, 3)) this.stars[index] = stars
      })
      if (Array.isArray(raw.checkpoints)) for (let i = 0; i <= WORLDS.length; i++) {
        const checkpoint: unknown = raw.checkpoints[i]
        if (validCheckpoint(checkpoint, i)) this.checkpoints[i] = checkpoint
      }
      if (Array.isArray(raw.gallery)) this.gallery.push(...raw.gallery.filter(validGallery).slice(0, GALLERY_LIMIT))
      if (typeof raw.music === 'boolean') this.music = raw.music
      if (typeof raw.reducedMotion === 'boolean') this.reducedMotion = raw.reducedMotion
      this.windSeen = raw.windSeen === true
      if (validReplay(raw.recent) && raw.recent.version === JOURNEY_VERSION) this.recent = raw.recent
    } catch { /* Storage is optional. */ }
  }

  get unlocked() { return this.stars.flatMap((value, stage) => value ? [stage] : []) }
  get furthest() { return Math.max(0, this.checkpoints.findLastIndex((checkpoint, index) => Boolean(checkpoint) && index < WORLDS.length)) }

  start(seed: number) {
    const game = new Game(JOURNEY_RULES)
    game.start({ seed, mode: 'journey' })
    this.checkpoints[0] = this.snapshot(game)
    this.save()
    return game
  }

  restore(stage: number) {
    const checkpoint = this.checkpoints[stage]
    if (!checkpoint) return
    try {
      const game = checkpoint.replay ? Playback.restore(checkpoint.replay) : new Game(JOURNEY_RULES)
      if (!checkpoint.replay) game.start({ seed: checkpoint.seed, mode: 'journey' })
      if (game.tower.length !== checkpoint.tower.length || game.tower.some((block, i) => {
        const stored = checkpoint.tower[i]
        return block.x !== stored.x || block.width !== stored.width
      }) || game.active?.x !== checkpoint.next?.x || game.active?.width !== checkpoint.next?.width) return
      return { game, replay: checkpoint.replay }
    } catch { /* Ignore invalid checkpoint input. */ }
  }

  complete(game: Game, replay: Replay) {
    if (!game.cleared) return
    const { stage, stars } = game.cleared
    this.stars[stage] = Math.max(this.stars[stage], stars)
    const recorded = structuredClone(replay)
    const next = Playback.restore(recorded)
    this.checkpoints[stage + 1] = this.snapshot(next, recorded)
    if (game.score === JOURNEY_LENGTH) this.recent = recorded
    this.save()
  }

  saveTower(game: Game) {
    const date = new Date().toISOString()
    const id = `${game.session.mode}/${game.session.seed}/${game.score}/${game.time}`
    if (this.gallery.some(tower => tower.id === id)) return 'saved'
    if (!game.score || this.gallery.length >= GALLERY_LIMIT) return 'full'
    this.gallery.unshift({
      id, tower: structuredClone(game.tower), zone: game.zone, height: game.height,
      perfect: game.perfect, date, mode: game.session.mode, version: game.rules.version ?? 2,
    })
    return this.save() ? 'saved' : 'memory'
  }

  removeTower(id: string) {
    const index = this.gallery.findIndex(tower => tower.id === id)
    if (index >= 0) this.gallery.splice(index, 1)
    this.save()
  }

  save() {
    try {
      if (!this.driver) return false
      const { stars, checkpoints, gallery, music, reducedMotion, windSeen, recent } = this
      this.driver.setItem(KEY, JSON.stringify({ version: JOURNEY_VERSION, stars, checkpoints, gallery, music, reducedMotion, windSeen, recent }))
      return true
    } catch { return false }
  }

  private snapshot(game: Game, replay?: Replay): Checkpoint {
    return { seed: game.session.seed, nextBlock: game.score + 1, completed: game.score / STAGE_SIZE,
      tower: structuredClone(game.tower), stars: this.stars.slice(), unlocked: this.unlocked, version: JOURNEY_VERSION, next: game.active && structuredClone(game.active), replay }
  }
}
