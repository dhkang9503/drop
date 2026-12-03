import { clamp, type Weight } from '../engine/rules'

export type Color = readonly [number, number, number]
export const mix = (a: Color, b: Color, t: number): Color =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const rgb = (c: Color) => `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])})`
export const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t) }

const BLOCKS: readonly Color[] = [
  [232, 116, 126], [247, 146, 120], [252, 189, 117], [251, 226, 157],
  [179, 218, 190], [119, 197, 201], [134, 169, 225], [180, 153, 228], [236, 150, 190],
]
type Material = { face: string; dark: string; lip: string; highlight: string }
const materials: Record<Weight, Material[]> = { normal: [], heavy: [], light: [] }
for (let i = 0; i < 72; i++) {
  const index = i / 8
  const base = mix(BLOCKS[Math.floor(index)], BLOCKS[Math.ceil(index) % BLOCKS.length], index % 1)
  for (const weight of ['normal', 'heavy', 'light'] as const) {
    const face = weight === 'heavy' ? mix(base, [46, 53, 74], .58) : weight === 'light' ? mix(base, [211, 243, 253], .55) : base
    materials[weight].push({
      face: rgb(face),
      dark: rgb(mix(face, [65, 51, 104], weight === 'heavy' ? .6 : .33)),
      lip: rgb(mix(face, [255, 249, 220], weight === 'heavy' ? .25 : .55)),
      highlight: rgb(mix(face, [255, 251, 239], .81)),
    })
  }
}
export const material = (n: number, weight: Weight = 'normal') => materials[weight][((n - 1) * 2) % materials[weight].length]
