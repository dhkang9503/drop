export const WIDTH = 360
export const HEIGHT = 640
export const GRAVITY = 1200
export const RULE_VERSION = 1
const EPSILON = 1e-9

export type Grade = 'PERFECT' | 'GREAT' | 'OK' | 'FAIL'
export type Block = { n: number; x: number; bottom: number; width: number; height: number }
export type Rules = { overlap: number; decay: number }
export const DEFAULT_RULES: Readonly<Rules> = Object.freeze({ overlap: 0.6, decay: 0.975 })

export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))
export const widthFor = (n: number, rules = DEFAULT_RULES) => Math.max(24, Math.round(1440 * rules.decay ** (n - 1)) / 10)
export const heightFor = (n: number) => n <= 10 ? 26 : n <= 25 ? 24 : n <= 45 ? 22 : n <= 70 ? 20 : 18
export const distanceFor = (n: number) => Math.min(380, 280 + 2 * (n - 1))
export const fallMs = (distance: number) => Math.sqrt(2 * distance / GRAVITY) * 1000
export const fallDistance = (ms: number) => GRAVITY * (ms / 1000) ** 2 / 2
export const topOf = (block?: Block) => block ? block.bottom + block.height : 0
export const keepInBounds = (x: number, width: number) => clamp(x, width / 2, WIDTH - width / 2)
export const overlapWidth = (a: Block, b: Block) =>
  Math.max(0, Math.min(a.x + a.width / 2, b.x + b.width / 2) - Math.max(a.x - a.width / 2, b.x - b.width / 2))

export function judge(under: Block | undefined, falling: Block, rules = DEFAULT_RULES) {
  if (!under) return { grade: 'OK' as Grade, ratio: 1, near: false }
  const ratio = overlapWidth(under, falling) / falling.width
  const dx = Math.abs(under.x - falling.x)
  let grade: Grade = 'FAIL'
  if (dx <= under.width / 2 + EPSILON && ratio + EPSILON >= rules.overlap) {
    if (dx <= Math.min(4, under.width * 0.08) + EPSILON) grade = 'PERFECT'
    else grade = ratio + EPSILON >= 0.85 ? 'GREAT' : 'OK'
  }
  return { grade, ratio, near: grade === 'OK' && ratio + EPSILON < 0.7 }
}
