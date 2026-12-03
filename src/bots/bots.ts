import { CAMERA_MS, FAILURE_RESOLVE_MS, Game, RESULT_CAMERA_MS } from '../engine/game'
import { randomAt } from '../engine/random'
import { type Landing } from '../engine/game'
import { type Rules, DEFAULT_RULES, WIDTH, distanceFor, fallMs, keepInBounds } from '../engine/rules'
import { type Replay, Recorder, stats } from '../replay/replay'

export type Bot = 'perfect' | 'skilled' | 'casual' | 'edge' | 'fail' | 'random'
export type Accuracy = { sigma: number; lapse: number; outlier: number }
type Options = {
  bot: Bot; seed: number; limit: number; failAt?: number; rules?: Readonly<Rules>;
  accuracy?: Accuracy; record?: boolean; frameSteps?: readonly number[];
}

export const ACCURACY = {
  beginner: { sigma: 18, lapse: .12, outlier: 95 },
  intermediate: { sigma: 11, lapse: .04, outlier: 65 },
  skilled: { sigma: 5.5, lapse: .008, outlier: 45 },
} satisfies Record<string, Accuracy>

function errorFor(seed: number, n: number, model: Accuracy) {
  const a = randomAt(seed, n * 4)
  const b = randomAt(seed, n * 4 + 1)
  if (a < model.lapse) return (b * 2 - 1) * model.outlier
  const u = Math.max(1e-12, randomAt(seed, n * 4 + 2))
  const v = randomAt(seed, n * 4 + 3)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * model.sigma
}

function target(game: Game, options: Options) {
  const block = game.active!
  const top = game.top
  if (options.bot === 'random') return block.width / 2 + randomAt(options.seed ^ 17362, block.n) * (WIDTH - block.width)
  if (!top) return WIDTH / 2
  if (options.failAt === game.score) return top.x > WIDTH / 2 ? block.width / 2 : WIDTH - block.width / 2
  if (options.bot === 'edge') {
    const offset = (top.width + block.width) / 2 - (game.rules.overlap + .012) * block.width
    const sign = block.n % 2 === 0 ? 1 : -1
    const desired = top.x + sign * offset
    return keepInBounds(desired, block.width) === desired ? desired : top.x - sign * offset
  }
  if (options.bot === 'skilled' || options.bot === 'casual') {
    const accuracy = options.accuracy ?? (options.bot === 'skilled' ? ACCURACY.skilled : ACCURACY.intermediate)
    return top.x + errorFor(options.seed ^ 0x93cdc232, block.n, accuracy)
  }
  return top.x
}

export function playBot(options: Options): { game: Game; replay?: Replay; events: Landing[] } {
  const game = new Game(options.rules ?? DEFAULT_RULES)
  const session = { seed: options.seed >>> 0, mode: 'normal' as const }
  const events: Landing[] = []
  const recorder = options.record ? new Recorder(session) : undefined
  let replay: Replay | undefined
  let frame = 0
  game.start(session)
  if (recorder) {
    game.onAim = (x, at) => recorder.aim(x, at)
    game.onDrop = (x, at) => recorder.drop(x, at)
    game.onLanding = landing => { events.push(landing); replay = recorder.confirmed(game) }
  }

  while (game.phase === 'AIMING' && (game.score < options.limit || game.score === options.failAt)) {
    const block = game.active!
    const aim = keepInBounds(target(game, options), block.width)
    const start = block.x
    if (recorder) {
      game.tick(block.n === 1 ? 350 : 35)
      for (let step = 1; step <= 9; step++) {
        game.tick(11)
        const fraction = step / 9
        const eased = fraction * fraction * (3 - 2 * fraction)
        game.aimBy(start + (aim - start) * eased - block.x)
      }
      game.tick(28)
    }
    game.aimBy(aim - block.x)
    game.drop()
    if (!options.frameSteps) game.tick(fallMs(distanceFor(block.n)) + CAMERA_MS + 1e-6)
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
  if (replay) replay.result = stats(game)
  return { game, replay, events }
}
