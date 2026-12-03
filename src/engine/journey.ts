import { aimInBounds, DEFAULT_RULES, keepInBounds, landingWindow, overlapFor, widthFor, WIDTH,
  type Block, type Rules, type Size } from './rules'
import { planFlight, sizedWidth } from './flight'
import { randomAt } from './random'

export const JOURNEY_VERSION = 3
export const JOURNEY_RULES: Readonly<Rules> = Object.freeze({ ...DEFAULT_RULES, version: JOURNEY_VERSION })
export const STAGE_SIZE = 8
export const STAGE_CLEAR_MS = 1350
export const WORLDS = [
  { label: 'GROUND', name: '지상', postcard: 'Sunset', hint: '좌우로 움직이고, 탭해서 떨어뜨리세요.' },
  { label: 'CITY', name: '도시', postcard: 'City Lights', hint: '블록마다 너비가 달라집니다.' },
  { label: 'CLOUDS', name: '구름', postcard: 'Sea of Clouds', hint: '블록 주변의 바람이 낙하 방향을 바꿔요.' },
  { label: 'AURORA', name: '오로라', postcard: 'Aurora', hint: '무거운 돌은 바람에 덜 밀려요.' },
  { label: 'SPACE', name: '우주', postcard: 'Pale Blue Dot', hint: '낮은 중력으로 블록이 천천히 떨어져요.' },
  { label: 'GALAXY', name: '은하', postcard: 'Milky Way', hint: '바람과 재질을 함께 살펴보세요.' },
] as const
export const JOURNEY_LENGTH = STAGE_SIZE * WORLDS.length
export type Choice = 'small' | 'large'
const CALM = [0, 0, 0] as const
const WINDS = [CALM, CALM, [4, 11, .38], [7, 19, .52], [6, 20, .58], [9, 26, .72]] as const
export type Candidates = { small: Block; large: Block }

export const stageFor = (n: number) => Math.min(WORLDS.length - 1, Math.floor((Math.max(1, n) - 1) / STAGE_SIZE))
export const starsFor = (perfect: number) => perfect >= 5 ? 3 : perfect >= 3 ? 2 : 1

export function journeyPlan(seed: number, n: number, under: Block | undefined, rules: Readonly<Rules>) {
  const zone = stageFor(n)
  const step = (n - 1) % STAGE_SIZE
  const minimum = overlapFor(n, rules)
  const base = widthFor(n, rules)
  const sizeRoll = randomAt(seed, n * 8 + 1)
  const size: Size = zone === 0 || step === 0 || sizeRoll < .65 ? 'normal' : sizeRoll < .85 ? 'narrow' : 'wide'
  const width = sizedWidth(base * (size === 'wide' ? 1.12 : size === 'narrow' ? .8 : 1), under, minimum)
  const roll = randomAt(seed, n * 8 + 2)
  const weight = zone < 3 || step === 0 || roll < .7 ? 'normal' : roll < .85 ? 'heavy' : 'light'
  // Try the same weather for both choices. The wider block's legal aim interval governs both.
  const small = sizedWidth(base * .85, under, minimum)
  const large = sizedWidth(base * 1.10, under, minimum)
  const offer = zone > 0 && step === 4 && large - small >= Math.max(4, base * .08)
  const flight = planFlight(seed, n, under, offer ? large : width, minimum, zone, step, weight, zone === 2 && step === 1, step === 0 ? CALM : WINDS[zone])
  const feasible = (w: number) => {
    const [left, right] = landingWindow(under, w, minimum)
    return Math.max(left, flight.wind) <= Math.min(right, WIDTH + flight.wind)
  }
  return { width, size, flight, choices: offer && feasible(small) && feasible(large) ? { small, large } : undefined }
}

export function choiceBlock(block: Block, width: number, level: Choice, rules: Readonly<Rules>) {
  const x = aimInBounds(keepInBounds(block.x, width), width, rules)
  return { ...block, x, width, size: level === 'small' ? 'narrow' : 'wide' } satisfies Block
}

