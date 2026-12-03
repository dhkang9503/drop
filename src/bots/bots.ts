import { FAILURE_RESOLVE_MS, Game, RESULT_CAMERA_MS, type Landing } from '../engine/game'
import { type Choice, JOURNEY_RULES, STAGE_CLEAR_MS } from '../engine/journey'
import { PRESSURE_RULES, type Pressure } from '../engine/pressure'
import { randomAt } from '../engine/random'
import { type Rules, DEFAULT_RULES, WIDTH, aimInBounds, clamp, keepInBounds, landingWindow, overlapFor, zoneFor } from '../engine/rules'
import { type Replay, Recorder, stats } from '../replay/replay'

export type Bot = 'perfect' | 'skilled' | 'casual' | 'edge' | 'fail' | 'random' | 'left-edge' | 'right-edge'
  | 'sculpt' | 'wind-exact' | 'wind-direction' | 'wind-inexact' | 'special'
export type Accuracy = { sigma: number; lapse: number; outlier: number }
export type AimPlan = (game: Game, target: number) => { aim: number; think: number; wait?: number }
type Options = {
  bot: Bot; seed: number; limit: number; failAt?: number; rules?: Readonly<Rules>;
  pressure?: Pressure; plan?: AimPlan; journey?: boolean; choice?: Choice; accuracy?: Accuracy; record?: boolean; observe?: boolean; frameSteps?: readonly number[]; best?: number; thinkMs?: number;
}

export const ACCURACY = {
  beginner: { sigma: 18, lapse: .12, outlier: 95 },
  intermediate: { sigma: 11, lapse: .04, outlier: 65 },
  skilled: { sigma: 5.5, lapse: .008, outlier: 45 },
} satisfies Record<string, Accuracy>

export function errorFor(seed: number, n: number, model: Accuracy) {
  const a = randomAt(seed, n * 4)
  const b = randomAt(seed, n * 4 + 1)
  if (a < model.lapse) return (b * 2 - 1) * model.outlier
  const u = Math.max(1e-12, randomAt(seed, n * 4 + 2))
  const v = randomAt(seed, n * 4 + 3)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * model.sigma
}

export function compensatedAim(game: Game, margin = .001) {
  const block = game.active!
  const [left, right] = landingWindow(game.top, block.width, overlapFor(block.n, game.rules))
  const wind = block.flight?.wind ?? 0
  const center = game.top?.x ?? WIDTH / 2
  const edgeMargin = Math.min(margin, (right - left) / 2)
  return clamp(center, left + edgeMargin, right - edgeMargin) - wind
}

function target(game: Game, options: Options) {
  const block = game.active!
  const top = game.top
  if (options.bot === 'left-edge') return 0
  if (options.bot === 'right-edge') return WIDTH
  if (!top && options.bot !== 'random') return WIDTH / 2
  if (options.bot === 'random') {
    return block.width / 2 + randomAt(options.seed ^ 17362, block.n) * (WIDTH - block.width)
  }
  if (top && options.failAt === game.score) return top.x > WIDTH / 2 ? 0 : WIDTH
  if (top && options.bot === 'sculpt') {
    const [left, right] = landingWindow(top, block.width, overlapFor(block.n, game.rules))
    const span = Math.sin(block.n * .19) > 0 ? right - top.x : left - top.x
    return clamp(top.x + span * .34, left + .02, right - .02) - (block.flight?.wind ?? 0)
  }
  if (top && options.bot === 'edge') {
    const minimum = overlapFor(block.n, game.rules)
    const offset = (top.width + block.width) / 2 - (minimum + .012) * block.width
    const direction = block.n % 2 === 0 ? 1 : -1
    const candidate = top.x + direction * offset
    const wind = block.flight?.wind ?? 0
    const desired = keepInBounds(candidate, block.width) === candidate ? candidate : top.x - direction * offset
    return desired - wind
  }
  const wind = block.flight?.wind ?? 0
  const exact = compensatedAim(game)
  const fallback = options.bot === 'wind-direction' ? ACCURACY.beginner
    : options.bot === 'wind-inexact' || options.bot === 'casual' ? ACCURACY.intermediate : ACCURACY.skilled
  const accuracy = options.accuracy ?? fallback
  const isHuman = ['casual', 'skilled', 'wind-exact', 'wind-direction', 'wind-inexact', 'special'].includes(options.bot)
  if (!isHuman && !options.accuracy) return exact

  const error = errorFor(options.seed ^ 0x93cdc232, block.n, accuracy)
  if (options.bot === 'wind-direction') {
    const estimates = [0, 0, 8, 13, 12, 15]
    return exact + wind - Math.sign(wind) * estimates[game.isJourney ? game.zone : zoneFor(block.n)] + error
  }
  if (options.bot === 'wind-inexact') {
    const factor = .35 + .90 * randomAt(options.seed ^ 0xa171724, block.n)
    return exact + wind * (1 - factor) + error
  }
  if (options.bot === 'special' && block.flight && block.flight.weight !== 'normal') return exact + error * .75
  if (options.bot === 'casual') return exact + wind + error
  return exact + error
}

export function playBot(options: Options): { game: Game; replay?: Replay; events: Landing[] } {
  const game = new Game(options.rules ?? (options.pressure ? PRESSURE_RULES : options.journey ? JOURNEY_RULES : DEFAULT_RULES))
  const session = { seed: options.seed >>> 0, mode: options.journey ? 'journey' as const : 'normal' as const, best: options.best, ...(options.pressure ? { pressure: options.pressure } : {}) }
  const events: Landing[] = []
  const recorder = options.record ? new Recorder(session) : undefined
  let replay: Replay | undefined
  let frame = 0
  game.start(session)
  if (recorder) {
    game.onAim = (x, at) => recorder.aim(x, at)
    game.onDrop = (x, at, timing) => recorder.drop(x, at, timing)
    game.onGate = (kind, at) => recorder.gate(kind, at)
  }
  if (recorder || options.observe) game.onLanding = landing => {
    events.push(landing)
    replay = recorder?.confirmed(game)
  }

  while ((game.score < options.limit || game.score === options.failAt) && game.phase !== 'RESULT') {
    if (game.phase === 'STAGE_CLEAR') game.tick(STAGE_CLEAR_MS)
    if (game.phase === 'CHOOSING') {
      game.tick(recorder ? 380 : 0)
      game.choose(options.choice ?? 'large')
    }
    if (game.phase !== 'AIMING') break
    const block = game.active!
    const aim = aimInBounds(target(game, options), block.width, game.rules)
    const start = block.x
    if (options.plan) {
      const plan = options.plan(game, aim)
      const destination = aimInBounds(plan.aim, block.width, game.rules)
      const wait = Math.min(plan.think, plan.wait ?? 0)
      game.tick(Math.min(wait, game.aimTimer?.remaining ?? Infinity))
      const moves = 12
      for (let step = 1; step <= moves && game.phase === 'AIMING'; step++) {
        game.tick(Math.min((plan.think - wait) / moves, game.aimTimer?.remaining ?? Infinity))
        if (game.phase === 'AIMING') game.aimBy(start + (destination - start) * step / moves - block.x)
      }
    } else if (recorder) {
      game.tick(block.n === 1 ? 350 : 35)
      for (let step = 1; step <= 9; step++) {
        game.tick(11)
        const fraction = step / 9
        const eased = fraction * fraction * (3 - 2 * fraction)
        game.aimBy(start + (aim - start) * eased - block.x)
      }
      game.tick(28)
    } else if (options.thinkMs !== undefined) game.tick(options.thinkMs + Math.abs(aim - start) * 2)
    if (!options.plan) game.aimBy(aim - block.x)
    game.drop()
    if (!options.frameSteps) game.tick(game.fallDuration + game.cameraMs + 1e-6)
    else {
      while ((game.phase as string) === 'FALLING' || (game.phase as string) === 'RESOLVING') {
        game.tick(options.frameSteps[frame++ % options.frameSteps.length])
      }
    }
    if (game.landing?.grade === 'FAIL') {
      game.tick(RESULT_CAMERA_MS + FAILURE_RESOLVE_MS)
      break
    }
  }
  if (game.phase === 'STAGE_CLEAR') game.tick(STAGE_CLEAR_MS)
  if (replay) replay.result = stats(game)
  return { game, replay, events }
}
