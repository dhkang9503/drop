import { HEIGHT, WIDTH } from '../engine/rules'

export function sceneLayout(width: number, height: number, playHeight: number, safeTop = 0) {
  // The full viewport determines scale. The play area determines placement and clipping.
  const scale = Math.min(width / WIDTH, height / HEIGHT)
  const left = (width - WIDTH * scale) / 2
  const top = Math.max(safeTop, (playHeight - HEIGHT * scale) / 2)
  const coveredBottom = Math.max(0, HEIGHT - (playHeight - top) / scale)
  return { width, height, playHeight, scale, left, top, coveredBottom }
}

export type SceneLayout = ReturnType<typeof sceneLayout>

export function logicalPoint(layout: SceneLayout, x: number, y: number) {
  return { x: (x - layout.left) / layout.scale, y: (y - layout.top) / layout.scale }
}
