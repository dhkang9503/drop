import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ACCURACY, playBot } from '../src/bots/bots'
import { V1_RULES } from '../src/engine/rules'
import { seedFrom } from '../src/engine/random'

const runs = 1000
const cap = 250
const output = process.env.DROP_REPORT_DIR ?? 'work/reports'
await mkdir(output, { recursive: true })
const combinations = []
const quantile = (scores: number[], percentile: number) => scores[Math.ceil(scores.length * percentile) - 1]

for (const overlap of [.5, .6, .7]) {
  for (const decay of [.965, .975, .985]) {
    for (const [model, accuracy] of Object.entries(ACCURACY)) {
      const scores = []
      const attempts = Array<number>(cap + 1).fill(0)
      const failures = Array<number>(cap + 1).fill(0)
      for (let n = 0; n < runs; n++) {
        const { game } = playBot({ bot: 'casual', seed: seedFrom(`study-v1/${model}/${n}`), limit: cap, rules: { ...V1_RULES, overlap, decay }, accuracy })
        scores.push(game.score)
        const failed = game.landing?.grade === 'FAIL'
        for (let block = 1; block <= game.score + Number(failed); block++) attempts[block]++
        if (failed) failures[game.score + 1]++
      }
      scores.sort((a, b) => a - b)
      const percent = (n: number) => Number((n / runs * 100).toFixed(2))
      const rates = attempts.slice(1).map((count, i) => ({
        block: i + 1, attempts: count, fails: failures[i + 1],
        rate: count ? Number((failures[i + 1] / count).toFixed(5)) : null,
      }))
      const jumps = rates.flatMap((rate, i) => {
        const prior = rates[i - 1]
        return prior && prior.attempts >= 100 && rate.attempts >= 100 &&
          prior.rate !== null && rate.rate !== null && rate.rate - prior.rate >= .10 ? [rate.block] : []
      })
      combinations.push({ overlap, decay, model, accuracy,
        median: (scores[runs / 2 - 1] + scores[runs / 2]) / 2, p90: quantile(scores, .9), p99: quantile(scores, .99),
        spacePercent: percent(scores.filter(x => x >= 70).length),
        galaxyPercent: percent(scores.filter(x => x >= 100).length),
        cappedPercent: percent(scores.filter(x => x === cap).length),
        jumps, rates,
      })
    }
  }
}

await writeFile(join(output, 'difficulty.json'), JSON.stringify({ runsPerRow: runs, cap, combinations }, null, 2))
const report = [
  '# DROP 난이도 시뮬레이션',
  '',
  '겹침 기준 3종과 너비 감소율 3종을 초보·중급·숙련 모델별로 1,000회씩 비교했습니다. 총 27,000회이며 최대 250개에서 집계를 종료했습니다.',
  '',
  '목표 중심에 가우시안 위치 오차를 적용하고, 일부 입력은 더 넓은 균등분포로 대체했습니다. 오차 표준편차는 각각 18, 11, 5.5 논리 px입니다. 큰 오차 발생 확률은 각각 12%, 4%, 0.8%입니다. 이 값은 연구용 가정입니다.',
  '',
  '| 겹침 | 감소율 | 모델 | 중앙값 | p90 | p99 | 우주 % | 은하 % | 급증 블록 |',
  '|---:|---:|---|---:|---:|---:|---:|---:|---|',
  ...combinations.map(r => `| ${r.overlap} | ${r.decay} | ${r.model} | ${r.median} | ${r.p90} | ${r.p99} | ${r.spacePercent} | ${r.galaxyPercent} | ${r.jumps.join(', ') || '—'} |`),
  '',
  '급증은 인접 블록 두 곳에 각각 100회 이상 도전했고, 조건부 실패율이 10%p 이상 증가한 경우입니다. 블록별 모수와 실패율은 difficulty.json에서 볼 수 있습니다. 기본값 60%와 0.975를 사용합니다.',
  '',
]
await writeFile(join(output, 'difficulty.md'), report.join('\n'))
console.table(combinations.filter(r => r.overlap === .6 && r.decay === .975).map(({ rates, ...row }) => {
  return { ...row, trackedBlocks: rates.length }
}))
