import { blockUnit } from '../ui/messages'
import { type Block, WIDTH, topOf } from '../engine/rules'
import { SHARE_ADDRESS } from '../share-link'
import { paintAtmospherics, paintBackground } from './background'
import { paintBlock } from './block'
import { sceneryAt } from './scenery'

export type ShareResult = {
  score: number
  tower: readonly Block[]
  perfect: number
  maxStreak: number
  newBest: boolean
}

const HEIGHT = 450
const DENSITY = 3
const INSET = 25
const FONT = 'system-ui, sans-serif'
const CREAM = '#ffefd9'
const GOLD = '#ffc58d'
const SOFT = '#e4cfce'

export function towerProjection(tower: readonly Block[]) {
  let left = Infinity
  let right = -Infinity
  let height = 0
  for (const block of tower) {
    left = Math.min(left, block.x - block.width / 2)
    right = Math.max(right, block.x + block.width / 2)
    height = Math.max(height, topOf(block))
  }
  if (!height) return undefined

  const scale = Math.min(240 / (right - left), 190 / height)
  const floor = 334 - Math.min(30, (190 - height * scale) * .25)
  return { scale, floor, offset: (WIDTH - (right + left) * scale) / 2, width: (right - left) * scale }
}

function text(c: CanvasRenderingContext2D, value: string, x: number, y: number, size: number,
  weight: number, color: string, spacing = 0, maxWidth?: number) {
  c.fillStyle = color
  c.font = `${weight} ${size}px ${FONT}`
  c.letterSpacing = `${spacing}px`
  c.fillText(value, x, y, maxWidth)
}

export function paintShareCard(c: CanvasRenderingContext2D, result: ShareResult) {
  c.save()
  c.translate(0, -160)
  const scenery = sceneryAt(result.score)
  paintBackground(c, scenery)
  paintAtmospherics(c, scenery, 620, 1)
  c.restore()

  const contrast = c.createLinearGradient(0, 0, 0, HEIGHT)
  contrast.addColorStop(0, '#20192ee8')
  contrast.addColorStop(.23, '#21192dbd')
  contrast.addColorStop(.29, '#21192d9c')
  contrast.addColorStop(.39, '#22192f05')
  contrast.addColorStop(.70, '#271e3730')
  contrast.addColorStop(.80, '#231e33de')
  contrast.addColorStop(1, '#211c2f')
  c.fillStyle = contrast
  c.fillRect(0, 0, WIDTH, HEIGHT)

  const tower = towerProjection(result.tower)
  if (tower) {
    const base = c.createLinearGradient(WIDTH / 2 - tower.width / 2 - 14, 0, WIDTH / 2 + tower.width / 2 + 14, 0)
    base.addColorStop(0, '#ffddaa00')
    base.addColorStop(.29, '#ffddaa55')
    base.addColorStop(.71, '#ffddaa55')
    base.addColorStop(1, '#ffddaa00')
    c.fillStyle = base
    c.fillRect((WIDTH - tower.width) / 2 - 14, tower.floor, tower.width + 28, 1)
    if (tower.scale * 18 < 5) {
      // Keep the silhouette legible against bright planets and dark space.
      // The outline sits behind the original colored block faces.
      for (const [spread, color] of [[.65, '#e9d6ff50'], [.34, '#1b152ac9']] as const) {
        c.fillStyle = color
        for (const block of result.tower) {
          const x = tower.offset + (block.x - block.width / 2) * tower.scale
          const y = tower.floor - topOf(block) * tower.scale
          c.fillRect(x - spread, y - spread, block.width * tower.scale + 2 * spread, block.height * tower.scale + 2 * spread)
        }
      }
    }
    for (const block of result.tower) {
      paintBlock(c, block, tower.offset + (block.x - block.width / 2) * tower.scale, tower.floor - topOf(block) * tower.scale, tower.scale)
    }
  }

  c.textAlign = 'left'
  text(c, 'DROP', INSET, 42, 33, 950, CREAM, -3.2)
  if (result.newBest) {
    c.textAlign = 'right'
    text(c, 'NEW BEST', WIDTH - INSET, 38, 11, 780, GOLD, 1.6)
    c.textAlign = 'left'
  }
  const score = String(result.score)
  text(c, score, INSET - 3, 106, 65, 900, CREAM, -2.1, 237)
  const units = INSET + Math.min(237, c.measureText(score).width) + 9
  text(c, blockUnit(result.score), units, 104, 13, 780, CREAM, 1.7)
  text(c, scenery.label, INSET, 129, 13, 760, GOLD, 1.8)

  c.fillStyle = '#ffe3c43a'
  c.fillRect(INSET, 349, WIDTH - INSET * 2, 1)
  c.fillRect(WIDTH / 2, 360, 1, 29)
  c.textAlign = 'center'
  text(c, 'PERFECT', 101, 367, 10, 730, SOFT, 1.2)
  text(c, String(result.perfect), 101, 387, 19, 800, CREAM)
  text(c, 'BEST STREAK', 259, 367, 10, 730, SOFT, 1.2)
  text(c, String(result.maxStreak), 259, 387, 19, 800, CREAM)
  text(c, 'HOW HIGH CAN YOU GO?', WIDTH / 2, 409, 10, 760, SOFT, 1.8)
  text(c, SHARE_ADDRESS, WIDTH / 2, 432, 17, 680, CREAM, 0, WIDTH - INSET * 2)
}

export async function resultImage(result: ShareResult) {
  const image = document.createElement('canvas')
  image.width = WIDTH * DENSITY
  image.height = HEIGHT * DENSITY
  try {
    const c = image.getContext('2d', { alpha: false })
    if (!c) return undefined
    c.scale(DENSITY, DENSITY)
    paintShareCard(c, result)
    const blob = await new Promise<Blob | null>(resolve => image.toBlob(resolve, 'image/png'))
    return blob ? new File([blob], `DROP-${result.score}-blocks.png`, { type: 'image/png' }) : undefined
  } finally {
    image.width = image.height = 0
  }
}
