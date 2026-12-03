import { mkdir, writeFile } from 'node:fs/promises'
import { errorFor, playBot, type AimPlan } from '../src/bots/bots'
import { stageFor, STAGE_SIZE, WORLDS } from '../src/engine/journey'
import { PERFECT_BONUS, PRESETS, type Pressure } from '../src/engine/pressure'
import { randomAt, seedFrom } from '../src/engine/random'
import { zoneFor } from '../src/engine/rules'

const profiles = [
  { name: 'fast-accurate', think: 1280, variation: 740, sigma: 3.5, sensitivity: .35 },
  { name: 'slow-accurate', think: 4660, variation: 1600, sigma: 3.5, sensitivity: .55 },
  { name: 'fast-inaccurate', think: 1390, variation: 950, sigma: 16, sensitivity: .35 },
  { name: 'pressure-sensitive', think: 2800, variation: 1900, sigma: 8, sensitivity: 1.1 },
  { name: 'uses-bonus', think: 3900, variation: 1200, sigma: 6, sensitivity: .3 },
  { name: 'intentional-timeout', think: 4300, variation: 900, sigma: 9, sensitivity: .55 },
] as const
const seeds = 1000
const presets = Object.keys(PRESETS) as Pressure[]
const output = process.env.DROP_REPORT_DIR ?? 'work/reports'
const rows = []
const fraction = (num: number, den: number) => den ? num / den : null

for (const mode of ['classic', 'journey'] as const) {
  for (const preset of presets) {
    const ideal = playBot({ seed: 73, bot: 'perfect', limit: mode === 'journey' ? 48 : 150, journey: mode === 'journey', pressure: preset })
    if (ideal.game.score !== (mode === 'journey' ? 48 : 150)) throw new Error(`Perfect Bot failed in ${mode} ${preset}`)
    for (const profile of profiles) for (const pressureError of [false, true]) {
      const times: number[] = []
      const scores: number[] = []
      const zones = WORLDS.map(w => ({ world: w.label, attempts: 0, failures: 0 }))
      const clears = [0, 0, 0, 0, 0, 0]
      let auto = 0
      let autoSuccess = 0
      let perfect = 0
      let bonus = 0
      let bonusUsed = 0
      let totalMs = 0
      for (let i = 0; i < seeds; i++) {
        const seed = seedFrom(`time-pressure/${mode}/${i}`)
        const plan: AimPlan = (game, target) => {
          const n = game.active!.n
          const timer = game.aimTimer
          const thinkBase = profile.think + (randomAt(seed ^ 7361, n) - .5) * profile.variation
          const timeLeft = timer?.remaining
          const think = profile.name === 'intentional-timeout' && timeLeft !== undefined ? timeLeft + 550
            : profile.name === 'uses-bonus' && timer?.bonus ? timer.limit - 110 : thinkBase
          const pressure = pressureError && timeLeft !== undefined ? Math.max(0, 1 - timeLeft / (think + 800)) : 0
          const error = errorFor(seed ^ 0xf365, n, { sigma: profile.sigma * (1 + pressure * profile.sensitivity), lapse: .012, outlier: 42 })
          return { aim: target + error, think, wait: Math.min(1140, think * .32) }
        }
        const cap = mode === 'journey' ? 48 : 150
        const { game, events } = playBot({ seed, bot: 'perfect', limit: cap, journey: mode === 'journey', pressure: preset, plan, observe: true })
        totalMs += game.time
        scores.push(game.score)
        for (const landing of events) {
          const { timing, block, grade } = landing
          if (!timing) throw new Error('Missing timed landing')
          const world = zones[mode === 'journey' ? stageFor(block.n) : zoneFor(block.n)]
          world.attempts++
          const dropAt = landing.at - block.flight!.duration
          times.push(Math.max(0, dropAt - timing.aimAt))
          if (timing.automatic) {
            auto++
            if (grade !== 'FAIL') autoSuccess++
          }
          if (timing.bonus) {
            bonus++
            if ((timing.remaining ?? Infinity) < PERFECT_BONUS) bonusUsed++
          }
          if (grade === 'PERFECT') perfect++
          if (grade === 'FAIL') world.failures++
          else if (mode === 'journey' && block.n % STAGE_SIZE === 0) clears[stageFor(block.n)]++
        }
      }
      times.sort((a, b) => a - b)
      scores.sort((a, b) => a - b)
      rows.push({ mode, preset, profile: profile.name, errorModel: pressureError ? 'timed-error' : 'fixed-error', seeds,
        medianScore: (scores[499] + scores[500]) / 2,
        aimMeanMs: times.reduce((a, b) => a + b, 0) / times.length,
        aimMedianMs: times[Math.floor(times.length * .5)], aimP90Ms: times[Math.floor(times.length * .9)],
        drops: times.length, automaticRate: fraction(auto, times.length), automaticSuccess: fraction(autoSuccess, auto),
        perfectRate: fraction(perfect, times.length), bonusUseRate: fraction(bonusUsed, bonus),
        averagePlayMs: totalMs / seeds, stageClearRates: mode === 'journey' ? clears.map(n => n / seeds) : undefined,
        environments: zones.map(world => ({ ...world, failureRate: fraction(world.failures, world.attempts) })),
      })
    }
  }
}

await mkdir(output, { recursive: true })
await writeFile(`${output}/time-pressure-simulation.json`, JSON.stringify({
  methodology: 'Same deterministic seeds. Fixed error holds aim distribution constant. Timed error scales uncertainty as time shrinks. Bot outcomes do not measure fun or repeat-play intent.',
  programmedRetryAndAbandon: 'Not simulated. The browser measures these in distinct person and automation records.',
  perfectBot: { classic: 150, journey: 48, presets }, rows,
}, null, 2))
console.log(`${rows.length} groups × ${seeds} seeds. Perfect Bot completed all configurations.`)
