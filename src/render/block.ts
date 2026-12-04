import type { Block } from '../engine/rules'
import { material } from './palette'

export function paintBlock(c: CanvasRenderingContext2D, block: Block, x: number, y: number, scale: number) {
  const w = block.width * scale
  const h = block.height * scale
  const weight = block.flight?.weight ?? 'normal'
  const colors = material(block.n, weight)
  c.fillStyle = colors.face
  c.fillRect(x, y, w, h)
  if (h >= 5) {
    c.strokeStyle = '#1d132e9e'
    c.lineWidth = 1.05
    c.strokeRect(x, y, w, h)
  }
  if (h >= 4) {
    const bevel = Math.min(h * .3, w * .15)
    c.fillStyle = colors.lip
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x + w, y)
    c.lineTo(x + w - bevel, y + h * .29)
    c.lineTo(x, y + h * .29)
    c.fill()
    c.fillStyle = colors.dark
    c.beginPath()
    c.moveTo(x + w, y)
    c.lineTo(x + w, y + h)
    c.lineTo(x + w - bevel, y + h)
    c.lineTo(x + w - bevel, y + h * .29)
    c.fill()
    c.fillStyle = colors.highlight
    c.fillRect(x, y, w, Math.min(1.2, h * .1))
    c.fillStyle = colors.dark
    c.fillRect(x, y + h - Math.min(1.3, h * .12), w, Math.min(1.3, h * .12))
    if (h >= 7 && w >= 17 && weight !== 'normal') {
      c.save()
      c.beginPath()
      c.rect(x + .7, y + h * .3, w - bevel - 1, h * .63)
      c.clip()
      c.lineWidth = Math.min(1.1, scale)
      c.strokeStyle = colors.highlight
      c.globalAlpha = weight === 'heavy' ? .37 : .8
      c.beginPath()
      for (let dx = -h; dx < w; dx += weight === 'heavy' ? 6 * scale : 19 * scale) {
        c.moveTo(x + dx, y + h)
        c.lineTo(x + dx + h * .83, y + h * .29)
        if (weight === 'light') {
          c.moveTo(x + dx + 3 * scale, y + h)
          c.lineTo(x + dx + h * .83 + 3 * scale, y + h * .29)
        }
      }
      c.stroke()
      if (weight === 'light') {
        c.fillStyle = colors.highlight
        c.fillRect(x, y + h * .57, w, Math.max(.55, scale * .65))
      }
      c.restore()
    }
  }
}
