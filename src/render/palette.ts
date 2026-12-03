import { clamp } from '../engine/rules'

export type Color = readonly [number, number, number]
const THEMES = [
  { at: 0, sky: [252, 214, 166], high: [44, 41, 72], low: [107, 83, 114] },
  { at: 10, sky: [250, 179, 158], high: [42, 37, 72], low: [91, 69, 117] },
  { at: 25, sky: [227, 175, 216], high: [37, 49, 98], low: [98, 95, 151] },
  { at: 45, sky: [129, 175, 229], high: [21, 33, 78], low: [53, 64, 123] },
  { at: 70, sky: [84, 106, 177], high: [12, 17, 47], low: [28, 42, 85] },
  { at: 100, sky: [152, 94, 173], high: [17, 13, 39], low: [48, 35, 83] },
] as const

export const mix = (a: Color, b: Color, t: number): Color =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const rgb = (c: Color) => `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])})`
export const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t) }

export function themeAt(score: number) {
  let i = THEMES.findLastIndex(theme => score >= theme.at)
  i = Math.max(0, i)
  const low = THEMES[i]
  const next = THEMES[i + 1] ?? low
  const t = i === THEMES.length - 1 ? 0 : smooth((score - low.at) / (next.at - low.at))
  return { high: rgb(mix(low.high, next.high, t)), sky: rgb(mix(low.sky, next.sky, t)), low: rgb(mix(low.low, next.low, t)) }
}

const BLOCKS: readonly Color[] = [
  [232, 116, 126], [247, 146, 120], [252, 189, 117], [251, 226, 157],
  [179, 218, 190], [119, 197, 201], [134, 169, 225], [180, 153, 228], [236, 150, 190],
]
type Material = { face: string; dark: string; lip: string; highlight: string }
const materials: Material[] = []
for (let i = 0; i < 72; i++) {
  const index = i / 8
  const base = mix(BLOCKS[Math.floor(index)], BLOCKS[Math.ceil(index) % BLOCKS.length], index % 1)
  materials.push({
    face: rgb(base),
    dark: rgb(mix(base, [92, 54, 112], .37)),
    lip: rgb(mix(base, [255, 249, 204], .41)),
    highlight: rgb(mix(base, [255, 251, 226], .72)),
  })
}
export const material = (n: number) => materials[((n - 1) * 2) % materials.length]
