import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { ACCURACY, playBot, type Bot } from '../src/bots/bots'
import { randomAt, seedFrom } from '../src/engine/random'
import { ENDLESS_RULES, FIRST_ENDLESS_RULES, PROGRESSION_BAND_LABELS, endlessBand } from '../src/engine/rules'

const folder = process.env.DROP_REPORT_DIR ?? 'work/reports'
const rules = { rules: process.argv.includes('--v7') ? FIRST_ENDLESS_RULES : ENDLESS_RULES, pressure: 'standard' } as const
for (let i = 0; i < 100; i++) {
  const seed = seedFrom(`endless/ideal/${i}`)
  const perfect = playBot({ ...rules, seed, bot: 'perfect', limit: 150 })
  assert.equal(perfect.game.score, 150)
  assert.equal(perfect.game.maxStreak, 149)
  const edge = playBot({ ...rules, seed, bot: 'edge', limit: 150, observe: true })
  assert.equal(edge.game.score, 150)
  assert.ok(edge.events.slice(1).every(event => event.near))
  for (const bot of ['left-edge', 'right-edge'] as const) {
    const miss = playBot({ ...rules, seed, bot, limit: 150 })
    assert.equal(miss.game.score, 0)
    assert.equal(miss.game.landing?.outside, true)
  }
}
const extended = playBot({ ...rules, seed: 155, bot: 'perfect', limit: 10_000 })
assert.equal(extended.game.score, 10_000)

const samples = 300
const ceiling = 150
const models = [
  { name: 'beginner', bot: 'wind-direction', time: 2550, jitter: 2150 },
  { name: 'intermediate', bot: 'wind-inexact', time: 1550, jitter: 1400 },
  { name: 'skilled', bot: 'skilled', time: 800, jitter: 800 },
] satisfies { name: keyof typeof ACCURACY; bot: Bot; time: number; jitter: number }[]
const results = models.map(({ name, bot, time, jitter }) => {
  const scores: number[] = []
  const attempts = Array.from({ length: ceiling + 1 }, () => ({ seen: 0, failed: 0, automatic: 0 }))
  const arrival = PROGRESSION_BAND_LABELS.map(() => 0)
  for (let i = 0; i < samples; i++) {
    const seed = seedFrom(`endless/players/${i}`)
    const { game, events } = playBot({ ...rules, bot, accuracy: ACCURACY[name], seed, limit: ceiling, observe: true,
      plan: (game, aim) => {
        const think = time + randomAt(seed ^ 0x149811aa, game.score) * jitter + Math.abs(aim - game.active!.x) * 2
        return { aim, think, wait: Math.min(500, think * .2) }
      },
    })
    scores.push(game.score)
    for (let world = 0; world <= endlessBand(game.score); world++) arrival[world]++
    for (const { block, grade, timing } of events) {
      const attempt = attempts[block.n]
      attempt.seen++
      if (grade === 'FAIL') attempt.failed++
      if (timing?.automatic) attempt.automatic++
    }
  }
  scores.sort((a, b) => a - b)
  const percentile = (q: number) => scores[Math.ceil(q * scores.length) - 1]
  return { name, models: { accuracy: ACCURACY[name], thinkMs: time, jitterMs: jitter }, median: percentile(.5),
    p90: percentile(.9), p99: percentile(.99), ceilingReached: scores.filter(score => score === ceiling).length,
    worldReachPercent: Object.fromEntries(PROGRESSION_BAND_LABELS.map((name, i) => [name, 100 * arrival[i] / samples])),
    perBlock: attempts.flatMap(({ seen, failed, automatic }, block) => seen
      ? [{ block, seen, failureRate: failed / seen, timeoutRate: automatic / seen }] : []),
  }
})
const report = { rules: rules.rules.version, samplesPerModel: samples, maximumSimulatedScore: ceiling,
  perfectSeeds: 100, minimumPerfectBlocks: 150, validatedBothEdges: true, largestSimulatedTower: extended.game.score,
  note: 'Synthetic aim and response-time distributions. Actual player outcomes require playtesting.', results }
await mkdir(folder, { recursive: true })
await writeFile(`${folder}/endless-difficulty.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify({ ...report, results: results.map(result => ({
  name: result.name, median: result.median, p90: result.p90, p99: result.p99, worldReachPercent: result.worldReachPercent,
})) }, null, 2))
