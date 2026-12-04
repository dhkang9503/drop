import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ACCURACY, type Accuracy, type Bot, playBot } from '../src/bots/bots'
import { blockPlan } from '../src/engine/flight'
import { seedFrom } from '../src/engine/random'
import { DEFAULT_RULES, V1_RULES, ZONES, distanceFor, fallMs, judge, zoneFor } from '../src/engine/rules'

const runs = 1000
const cap = 250
const output = process.env.DROP_REPORT_DIR ?? 'work/reports'
await mkdir(output, { recursive: true })
const models: { name: string; bot: Bot; accuracy?: Accuracy }[] = [
  { name: '초보 · 방향 추정', bot: 'wind-direction', accuracy: ACCURACY.beginner },
  { name: '중급 · 세기 오차', bot: 'wind-inexact', accuracy: ACCURACY.intermediate },
  { name: '숙련 · 정확한 바람 보정', bot: 'wind-exact', accuracy: ACCURACY.skilled },
  { name: '특수 블록 이해', bot: 'special', accuracy: ACCURACY.skilled },
  { name: '왼쪽 화면 끝', bot: 'left-edge' }, { name: '오른쪽 화면 끝', bot: 'right-edge' },
  { name: 'Perfect Bot', bot: 'perfect' },
]

const rate = (num: number, den: number) => den ? Number((num / den * 100).toFixed(2)) : null
type Causes = { attempts: number; failures: number; caused: number; causedPercent: number | null }
type Row = {
  version: number; model: string; accuracy?: Accuracy; median: number
  zones: { zone: string; reachedPercent: number | null; introFailurePercent: number | null; introAttempts: number }[]
  cappedPercent: number | null; perfectPercent: number | null; fallMs: number; playSeconds: number
  edgeFirstPercent: number | null; edgeTenPercent: number | null; wind: Causes; special: Causes
}
const rows: Row[] = []
for (const [version, rules] of [[1, V1_RULES], [2, DEFAULT_RULES]] as const) {
  for (const model of models) {
    const scores: number[] = []
    const reached = Array<number>(ZONES.length).fill(0)
    const introAttempts = Array<number>(ZONES.length).fill(0)
    const introFailures = Array<number>(ZONES.length).fill(0)
    let blocks = 0, perfect = 0, flightMs = 0, gameMs = 0
    let windAttempts = 0, specialAttempts = 0, windFailures = 0, specialFailures = 0
    let windCaused = 0, specialCaused = 0
    for (let index = 0; index < runs; index++) {
      const seed = seedFrom(`v2-study/${index}`)
      const { game, events } = playBot({ ...model, seed, limit: cap, rules, observe: true, thinkMs: 320 })
      scores.push(game.score)
      gameMs += game.time
      for (let zone = 0; zone <= game.progressionBand; zone++) reached[zone]++
      for (const event of events) {
        const { block } = event
        const zone = zoneFor(block.n)
        const special = block.flight !== undefined && block.flight.weight !== 'normal'
        const wind = Boolean(block.flight?.wind)
        blocks++
        flightMs += block.flight?.duration ?? fallMs(distanceFor(block.n), 1200)
        perfect += Number(event.grade === 'PERFECT')
        windAttempts += Number(wind)
        specialAttempts += Number(special)
        if (block.n < ZONES[zone].start + 3) {
          introAttempts[zone]++
          introFailures[zone] += Number(event.grade === 'FAIL')
        }
        if (event.grade !== 'FAIL') continue
        const under = game.top
        if (wind) {
          windFailures++
          windCaused += Number(judge(under, { ...block, x: event.aimX }, rules).grade !== 'FAIL')
        }
        if (special) {
          specialFailures++
          const neutral = blockPlan(seed, block.n, under, rules, 'normal')
          specialCaused += Number(judge(under, { ...block, x: event.aimX + neutral.flight.wind }, rules).grade !== 'FAIL')
        }
      }
    }
    scores.sort((a, b) => a - b)
    rows.push({
      version, model: model.name, accuracy: model.accuracy,
      median: (scores[runs / 2 - 1] + scores[runs / 2]) / 2,
      zones: reached.map((n, i) => ({ zone: ZONES[i].name, reachedPercent: rate(n, runs),
        introFailurePercent: rate(introFailures[i], introAttempts[i]), introAttempts: introAttempts[i] })),
      cappedPercent: rate(scores.filter(n => n === cap).length, runs),
      perfectPercent: rate(perfect, blocks),
      fallMs: Number((flightMs / blocks).toFixed(1)), playSeconds: Number((gameMs / runs / 1000).toFixed(1)),
      edgeFirstPercent: model.bot.endsWith('-edge') ? rate(scores.filter(n => n >= 1).length, runs) : null,
      edgeTenPercent: model.bot.endsWith('-edge') ? rate(scores.filter(n => n >= 10).length, runs) : null,
      wind: { attempts: windAttempts, failures: windFailures, caused: windCaused, causedPercent: rate(windCaused, windAttempts) },
      special: { attempts: specialAttempts, failures: specialFailures, caused: specialCaused, causedPercent: rate(specialCaused, specialAttempts) },
    })
  }
}
const table = (name: string) => rows.find(row => row.version === 2 && row.model === name)!
if (table('Perfect Bot').median !== cap || table('왼쪽 화면 끝').edgeFirstPercent !== 0 || table('오른쪽 화면 끝').edgeFirstPercent !== 0) {
  throw new Error('A compensated run failed or an edge-only run landed')
}
await writeFile(join(output, 'difficulty-v2.json'), JSON.stringify({ runsPerModelAndVersion: runs, cap,
  assumptions: 'Same 1000 seeds per row. 320 ms aim time plus 2 ms/logical px travelled. Fall timing includes all attempts; percentages use attempts as denominators.', rows }, null, 2))
const lines = [
  '# DROP v0.2 시뮬레이션',
  '',
  '모델·버전별 동일 Seed 1,000개로 실행했습니다. 각 라운드는 250개에서 상한 처리했습니다. 조준은 320ms에 이동 논리 픽셀당 2ms를 더한 가정입니다. 환경 도달은 해당 환경의 첫 블록이 조준 가능해지는 시점입니다.',
  '',
  '| 버전 | 모델 | 중앙값 | 도시 / 구름 / 성층권 / 우주 / 은하 도달 % | PERFECT % | 평균 낙하 ms | 평균 플레이 초 |',
  '|---:|---|---:|---|---:|---:|---:|',
  ...rows.map(r => `| v${r.version} | ${r.model} | ${r.median} | ${r.zones.slice(1).map(z => z.reachedPercent).join(' / ')} | ${r.perfectPercent} | ${r.fallMs} | ${r.playSeconds} |`),
  '',
  '각 환경의 첫 세 블록에 대한 조건부 실패율은 difficulty-v2.json에 있습니다. 바람 원인 실패는 같은 입력에서 변위를 없앴을 때 성공하는 경우, 특수 블록 원인 실패는 같은 입력에서 일반 무게로 바꿨을 때 성공하는 경우입니다. 두 조건은 겹칠 수 있습니다.',
  '',
  '| 모델 | 풍속 원인 실패 / 바람 시도 | 무게 원인 실패 / 특수 시도 | 화면 끝 1개 / 10개 성공률 % |',
  '|---|---:|---:|---:|',
  ...rows.map(r => `| v${r.version} ${r.model} | ${r.wind.caused}/${r.wind.attempts} | ${r.special.caused}/${r.special.attempts} | ${r.edgeFirstPercent ?? '–'} / ${r.edgeTenPercent ?? '–'} |`),
  '',
  '실기기에서 플레이한 사람의 점수, 재미 및 재방문율은 이 결과로 추정하지 않습니다.',
]
await writeFile(join(output, 'difficulty-v2.md'), lines.join('\n') + '\n')
console.table(rows.map(({ version, model, median, fallMs, playSeconds }) => ({ version, model, median, fallMs, playSeconds })))
