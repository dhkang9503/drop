import { mkdir, writeFile } from 'node:fs/promises'
import { ACCURACY, compensatedAim, errorFor, playBot } from '../src/bots/bots'
import { Game } from '../src/engine/game'
import { JOURNEY_RULES, STAGE_CLEAR_MS, STAGE_SIZE, WORLDS, type Choice } from '../src/engine/journey'
import { randomAt, seedFrom } from '../src/engine/random'
import { landingWindow, overlapFor } from '../src/engine/rules'
import { Playback, sameResult, stats } from '../src/replay/replay'

const seeds = 1500
const output = process.env.DROP_REPORT_DIR ?? 'work/reports'
const aimModels = Object.entries(ACCURACY)
const choices = ['small', 'large'] as const
const outcomes = aimModels.flatMap(([player, accuracy]) => choices.map(choice => ({
  player, choice, stages: WORLDS.map(world => ({ name: world.label, attempts: 0, clears: 0, stars: [0, 0, 0], failAt: Array.from({ length: 8 }, () => 0),
    choices: 0, failsOnChoice: 0, attemptsAfterChoice: 0, failsAfterChoice: 0, exactWindClears: 0 })), accuracy,
})))
let minimumWindows = Infinity
let spans = 0
let windows = 0

function aimAndLand(game: Game, x: number) {
  game.aimBy(x - game.active!.x)
  game.drop()
  game.tick(game.fallDuration + game.cameraMs + 1e-6)
}

for (let i = 0; i < seeds; i++) {
  const seed = seedFrom(`journey/analysis/${i}`)
  const ideal = playBot({ seed, bot: 'perfect', journey: true, limit: 48, record: true })
  if (ideal.game.score !== 48 || !ideal.replay) throw new Error(`Unsolvable full Journey ${seed}`)
  const replay = new Playback(ideal.replay)
  replay.advance(ideal.game.time + STAGE_CLEAR_MS)
  if (!sameResult(stats(replay.game), stats(ideal.game))) throw new Error(`Replay mismatch ${seed}`)

  for (const outcome of outcomes) {
    for (let stage = 0; stage < WORLDS.length; stage++) {
      // Isolate each stage with a feasible entry tower from the same seed.
      const row = outcome.stages[stage]
      const entry = playBot({ seed, bot: 'perfect', journey: true, limit: stage * STAGE_SIZE, record: true })
      const cutoff = entry.replay
      for (const exactWind of [false, true]) {
        const game = cutoff ? Playback.restore(cutoff) : new Game(JOURNEY_RULES)
        if (!cutoff) game.start({ mode: 'journey', seed })
        if (!exactWind) row.attempts++
        let chose: Choice | undefined
        for (let step = 0; step < STAGE_SIZE; step++) {
          if (game.phase === 'CHOOSING') {
            chose = outcome.choice
            if (!exactWind) row.choices++
            game.choose(chose)
          }
          const block = game.active!
          const [left, right] = landingWindow(game.top, block.width, overlapFor(block.n))
          const window = right - left
          if (!exactWind) {
            minimumWindows = Math.min(minimumWindows, window)
            spans += window
            windows++
          }
          const wind = block.flight!.wind
          const estimated = exactWind ? wind : outcome.player === 'beginner'
            ? Math.sign(wind) * [0, 8, 16][Math.abs(wind) < 12 ? 0 : Math.abs(wind) < 20 ? 1 : 2]
            : wind * (.58 + .73 * randomAt(seed ^ 37, block.n))
          const noise = errorFor(seed ^ 0x61f03035, block.n, outcome.accuracy)
          if (!exactWind && step === 5 && chose) row.attemptsAfterChoice++
          aimAndLand(game, compensatedAim(game) + wind - estimated + noise)
          if (game.landing?.grade === 'FAIL') {
            if (exactWind) break
            row.failAt[step]++
            if (step === 4 && chose) row.failsOnChoice++
            if (step === 5 && chose) row.failsAfterChoice++
            break
          }
        }
        if (game.cleared) {
          if (exactWind) row.exactWindClears++
          else {
            row.clears++
            row.stars[game.cleared.stars - 1]++
          }
        }
      }
    }
  }
}

const report = {
  samplesPerStagePerModel: seeds,
  scope: 'Synthetic aim errors and static wind estimates, independent attempts from an ideal checkpoint. Not observed player behavior.',
  windows: { mean: spans / windows, minimum: minimumWindows },
  outcomes: outcomes.map(({ player, choice, stages, accuracy }) => ({ player, choice, accuracy, stages: stages.map(row => ({
    ...row, success: row.clears / row.attempts, exactWindSuccess: row.exactWindClears / row.attempts, failOnChoiceRate: row.choices ? row.failsOnChoice / row.choices : null,
    failAfterChoiceRate: row.attemptsAfterChoice ? row.failsAfterChoice / row.attemptsAfterChoice : null,
  })) })),
}
await mkdir(output, { recursive: true })
await writeFile(`${output}/journey-difficulty.json`, JSON.stringify(report, null, 2))
console.table(report.outcomes.map(row => Object.fromEntries([
  ['model', row.player], ['choice', row.choice],
  ...row.stages.map(stage => [stage.name, `${(stage.success * 100).toFixed(1)}%`]),
])))
