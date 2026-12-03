import { planFlight, sizedWidth } from './flight'
import { Game } from './game'
import { PRESSURE_RULES } from './pressure'
import { overlapFor, widthFor, type Weight } from './rules'

export const LESSONS = [
  { title: '밀고 떨어뜨리기', copy: '블록을 좌우로 움직인 뒤 가볍게 탭하세요.', block: 1 },
  { title: '착지와 PERFECT', copy: '겹치면 쌓이고, 두 블록의 중심을 맞추면 PERFECT예요.', block: 2 },
  { title: 'PERFECT의 1초', copy: '빛이 사라지면 블록이 떨어져요. PERFECT는 다음 블록에 1초를 더해요.', block: 2 },
  { title: '넓이의 차이', copy: '넓은 블록은 다음 층의 발판을 넓혀요. 좁은 블록은 지금 자리를 잡기 쉬워요.', block: 12 },
  { title: '흐르는 바람', copy: '흐름과 화살표 쪽으로 블록이 밀려요. 바람이 강할수록 선이 길어져요.', block: 21 },
  { title: '무게의 차이', copy: '돌은 빨리 떨어지고 바람에 덜 밀려요. 유리는 더 오래 떨어지고 바람을 더 타요.', block: 27 },
  { title: '우주의 낙하', copy: '우주는 중력이 낮아 낙하가 느려요. 바람은 일정하게 블록을 옆으로 밀어요.', block: 35 },
] as const

export const OPTIONS: Readonly<Record<number, readonly string[]>> = {
  3: ['넓은 블록', '좁은 블록'],
  4: ['약한 바람', '강한 바람', '반대 방향'],
  5: ['일반 블록', '무거운 돌', '가벼운 유리'],
  6: ['우주', '지상 비교'],
}

export function preparePractice(lesson: number, option: number) {
  const game = new Game(PRESSURE_RULES)
  game.start({ seed: 107, mode: 'journey', pressure: 'control' })
  for (let n = 1; n < LESSONS[lesson].block; n++) {
    if (game.phase === 'STAGE_CLEAR') game.skipClear()
    if (game.phase === 'CHOOSING') game.choose('large')
    game.aimBy((game.top?.x ?? 180) - (game.active!.flight?.wind ?? 0) - game.active!.x)
    game.drop()
    game.tick(game.fallDuration + game.cameraMs + .000001)
  }
  if (game.phase === 'STAGE_CLEAR') game.skipClear()
  if (game.phase === 'CHOOSING') game.choose('large')
  const block = game.active!
  const minimum = overlapFor(block.n, game.rules)
  let world = game.zone
  if (lesson === 3) {
    block.size = option === 0 ? 'wide' : 'narrow'
    block.width = sizedWidth(widthFor(block.n, game.rules) * (option === 0 ? 1.12 : .8), game.top, minimum)
  } else if (lesson === 4) {
    const magnitude = option === 0 ? 8 : 21
    const directionSeed = option === 2 ? 1 : 5
    block.flight = planFlight(directionSeed, block.n, game.top, block.width, minimum, 3, 4, 'normal', true, [magnitude, magnitude, 1])
    world = option === 0 ? 2 : 3
  } else if (lesson === 5) {
    const weights: Weight[] = ['normal', 'heavy', 'light']
    block.flight = planFlight(107, block.n, game.top, block.width, minimum, 3, 4, weights[option], true, [13, 13, 1])
  } else if (lesson === 6) {
    world = option === 0 ? 4 : 0
    block.flight = planFlight(107, block.n, game.top, block.width, minimum, world, 4, 'normal', true, [15, 15, 1])
  }
  const offset = lesson === 1 || lesson === 2 ? 24 : 0
  game.aimBy((game.top?.x ?? 180) + offset - block.x)
  return { game, world }
}
