import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { playBot } from '../src/bots/bots'
import { seedFrom } from '../src/engine/random'

const output = process.env.DROP_REPORT_DIR ?? 'work/reports'
const started = performance.now()
let edgeLandings = 0
let randomLandings = 0

for (let i = 0; i < 100; i++) {
  const seed = seedFrom(`stress/${i}`)
  const perfect = playBot({ bot: 'perfect', seed, limit: 150 })
  assert.equal(perfect.game.score, 150)
  assert.equal(perfect.game.maxStreak, 149)
  const edge = playBot({ bot: 'edge', seed, limit: 150, record: true })
  assert.equal(edge.game.score, 150)
  for (const landing of edge.events.slice(1)) {
    assert.equal(landing.near, true)
    assert.ok(Math.abs(landing.ratio - landing.minimum - .012) < 1e-8)
    edgeLandings++
  }
}

for (let i = 0; i < 10_000; i++) {
  const result = playBot({ bot: 'random', seed: seedFrom(`random/${i}`), limit: 150 })
  assert.ok(result.game.score >= 1)
  assert.equal(result.game.landing?.grade, 'FAIL')
  randomLandings += result.game.score
}

const tall = playBot({ bot: 'perfect', seed: 155, limit: 10_000 })
assert.equal(tall.game.score, 10_000)
assert.equal(tall.game.maxStreak, 9999)
for (const steps of [[8.333], [16.667], [33.333], [7, 117, 23, 250, 3, 1], [1600]]) {
  const run = playBot({ bot: 'edge', seed: 43, limit: 75, failAt: 75, frameSteps: steps })
  const baseline = playBot({ bot: 'edge', seed: 43, limit: 75, failAt: 75 })
  assert.deepEqual(run.game.tower, baseline.game.tower)
  assert.equal(run.game.landing?.grade, 'FAIL')
}

const memory: { seconds: number; heapMiB: number; rssMiB: number; blocks: number }[] = []
if (process.argv.includes('--soak')) {
  const soakStarted = performance.now()
  let count = 0
  let seed = 0
  do {
    let run = playBot({ bot: 'perfect', seed: seed++, limit: 10_000 })
    count += run.game.score
    run = playBot({ bot: 'random', seed: seed++, limit: 150 })
    count += run.game.score
    if (!memory.length || performance.now() - soakStarted > (memory.length - 1) * 10_000) {
      global.gc?.()
      const bytes = process.memoryUsage()
      memory.push({ seconds: Number(((performance.now() - soakStarted) / 1000).toFixed(2)),
        heapMiB: Number((bytes.heapUsed / 2 ** 20).toFixed(2)), rssMiB: Number((bytes.rss / 2 ** 20).toFixed(2)), blocks: count })
    }
  } while (performance.now() - soakStarted < 60_000)
}
const report = {
  node: process.version, perfectSeeds: 100, perfectBlocksPerSeed: 150, edgeLandings, randomRuns: 10_000, randomLandings,
  longestTower: tall.game.score, height: tall.game.height, frameSchedules: 5, runtimeMs: Math.round(performance.now() - started), memory,
}
await mkdir(output, { recursive: true })
await writeFile(`${output}/stress${memory.length ? '-soak' : ''}.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
