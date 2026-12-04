export const WIDTH = 360
export const HEIGHT = 640
export const GRAVITY = 3000
export const RULE_VERSION = 2
export const FIRST_ENDLESS_VERSION = 5
export const ENDLESS_VERSION = 6
const EPSILON = 1e-9

export type Grade = 'PERFECT' | 'GREAT' | 'OK' | 'FAIL'
export type EndlessVersion = typeof FIRST_ENDLESS_VERSION | typeof ENDLESS_VERSION
export type RuleVersion = 1 | 2 | 3 | 4 | EndlessVersion
export const isEndlessVersion = (version: unknown): version is EndlessVersion =>
  version === FIRST_ENDLESS_VERSION || version === ENDLESS_VERSION
export type Size = 'normal' | 'narrow' | 'wide'
export type Weight = 'normal' | 'heavy' | 'light'
export type Flight = { gravity: number; duration: number; wind: number; inertial: boolean; weight: Weight }
export type Block = { n: number; x: number; bottom: number; width: number; height: number; size?: Size; flight?: Flight }
export type Rules = { overlap: number; decay: number; version?: RuleVersion }
export const DEFAULT_RULES: Readonly<Rules> = Object.freeze({ overlap: .6, decay: .975, version: RULE_VERSION })
export const V1_RULES: Readonly<Rules> = Object.freeze({ ...DEFAULT_RULES, version: 1 })
export const FIRST_ENDLESS_RULES: Readonly<Rules> = Object.freeze({ ...DEFAULT_RULES, version: FIRST_ENDLESS_VERSION })
export const ENDLESS_RULES: Readonly<Rules> = Object.freeze({ ...DEFAULT_RULES, version: ENDLESS_VERSION })

export const PROGRESSION_BAND_LABELS = ['GROUND', 'CITY', 'CLOUDS', 'AURORA', 'SPACE', 'GALAXY'] as const
export const endlessBand = (score: number) => Math.min(PROGRESSION_BAND_LABELS.length - 1, Math.floor(score / 8))

export const ZONES = [
  { start: 1, name: '지상', label: 'GROUND', hint: '좌우로 움직이고, 탭해서 떨어뜨리세요.' },
  { start: 11, name: '도시', label: 'CITY', hint: '블록마다 너비가 달라집니다.' },
  { start: 26, name: '구름', label: 'CLOUDS', hint: '낙하할 때 바람 방향으로 밀립니다.' },
  { start: 46, name: '성층권', label: 'STRATOSPHERE', hint: '바람이 강해지고 블록의 무게가 달라집니다.' },
  { start: 71, name: '우주', label: 'SPACE', hint: '중력이 낮아지고 바람이 일정하게 밉니다.' },
  { start: 101, name: '은하', label: 'GALAXY', hint: '바람과 블록의 무게를 함께 살펴보세요.' },
] as const
export const comboMilestone = (streak: number) => streak === 3 || streak === 5 || streak === 10 || (streak >= 20 && streak % 10 === 0)
export const zoneFor = (n: number) => Math.max(0, ZONES.findLastIndex(zone => n >= zone.start))

export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))
export const widthFor = (n: number, rules = DEFAULT_RULES) => Math.max(24, Math.round(1440 * rules.decay ** (n - 1)) / 10)
export const heightFor = (n: number) => n <= 10 ? 26 : n <= 25 ? 24 : n <= 45 ? 22 : n <= 70 ? 20 : 18
export const distanceFor = (n: number) => Math.min(380, 280 + 2 * (n - 1))
export const fallMs = (distance: number, gravity = GRAVITY) => Math.sqrt(2 * distance / gravity) * 1000
export const fallDistance = (ms: number, gravity = GRAVITY) => gravity * (ms / 1000) ** 2 / 2
export const topOf = (block?: Block) => block ? block.bottom + block.height : 0
export const keepInBounds = (x: number, width: number) => clamp(x, width / 2, WIDTH - width / 2)
export const aimInBounds = (x: number, width: number, rules = DEFAULT_RULES) =>
  rules.version === 1 ? keepInBounds(x, width) : clamp(x, 0, WIDTH)

const OVERLAPS = [[10, 0], [25, .05], [45, .10], [70, .15], [100, .20]] as const
export function overlapFor(n: number, rules = DEFAULT_RULES) {
  if (rules.version === 1 || n <= OVERLAPS[0][0]) return rules.overlap
  for (let i = 1; i < OVERLAPS.length; i++) {
    const [end, next] = OVERLAPS[i]
    if (n <= end) {
      const [start, previous] = OVERLAPS[i - 1]
      return rules.overlap + previous + (next - previous) * (n - start) / (end - start)
    }
  }
  return rules.overlap + OVERLAPS.at(-1)![1]
}

export function landingWindow(under: Block | undefined, width: number, threshold: number): [number, number] {
  if (!under) return [width / 2, WIDTH - width / 2]
  const offset = Math.min(under.width / 2, (under.width + width) / 2 - width * threshold)
  return [Math.max(width / 2, under.x - offset), Math.min(WIDTH - width / 2, under.x + offset)]
}

export const overlapWidth = (a: Block, b: Block) =>
  Math.max(0, Math.min(a.x + a.width / 2, b.x + b.width / 2) - Math.max(a.x - a.width / 2, b.x - b.width / 2))

export function judge(under: Block | undefined, falling: Block, rules = DEFAULT_RULES) {
  const minimum = overlapFor(falling.n, rules)
  const ratio = under ? overlapWidth(under, falling) / falling.width : 1
  const outside = rules.version !== 1 &&
    (falling.x - falling.width / 2 < -EPSILON || falling.x + falling.width / 2 > WIDTH + EPSILON)
  let grade: Grade = 'FAIL'
  if (!outside) {
    if (!under) grade = 'OK'
    else {
      const dx = Math.abs(under.x - falling.x)
      if (dx <= under.width / 2 + EPSILON && ratio + EPSILON >= minimum) {
        if (dx <= Math.min(4, under.width * .08) + EPSILON) grade = 'PERFECT'
        else grade = ratio + EPSILON >= .85 ? 'GREAT' : 'OK'
      }
    }
  }
  const near = rules.version === 1
    ? grade === 'OK' && ratio + EPSILON < .7
    : grade !== 'FAIL' && ratio - minimum <= .05 + EPSILON
  return { grade, ratio, minimum, near, outside }
}
