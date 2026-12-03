import { randomAt } from '../engine/random'
import { HEIGHT, WIDTH } from '../engine/rules'
import { smooth, themeAt } from './palette'

const W = WIDTH
const H = HEIGHT
const SEED = 629418
const stars = Array.from({ length: 155 }, (_, i) => ({
  x: randomAt(SEED, i * 4) * W,
  y: randomAt(SEED, i * 4 + 1) * 480,
  r: .25 + randomAt(SEED, i * 4 + 2) * .9,
  opacity: .17 + randomAt(SEED, i * 4 + 3) * .7,
}))
const clouds = Array.from({ length: 13 }, (_, i) => ({
  x: randomAt(52, i * 3) * W,
  y: 165 + randomAt(52, i * 3 + 1) * 350,
  width: 38 + randomAt(52, i * 3 + 2) * 92,
}))
type Hill = { base: number; wave: number; offset: number; color: string }
const hills: Hill[] = [
  { base: 465, wave: 24, offset: 12, color: '#a4839c' },
  { base: 502, wave: 35, offset: 94, color: '#826781' },
  { base: 548, wave: 29, offset: 26, color: '#624e70' },
  { base: 601, wave: 34, offset: 149, color: '#443c5a' },
]
const city = Array.from({ length: 27 }, (_, i) => ({
  x: i * 14 - 10, height: 5 + randomAt(111, i) * 22, width: 7 + randomAt(112, i) * 11,
}))

export function paintBackground(c: CanvasRenderingContext2D, score: number) {
  const theme = themeAt(score)
  const gradient = c.createLinearGradient(0, 0, 0, H)
  gradient.addColorStop(0, theme.high)
  gradient.addColorStop(.63, theme.sky)
  gradient.addColorStop(1, theme.low)
  c.fillStyle = gradient
  c.fillRect(0, 0, W, H)

  const starsAmount = .38 + .6 * smooth((score - 33) / 54)
  const starCount = Math.floor(37 + 118 * smooth((score - 15) / 55))
  c.fillStyle = '#fff2db'
  for (let i = 0; i < starCount; i++) {
    const s = stars[i]
    c.globalAlpha = starsAmount * s.opacity
    c.beginPath()
    c.arc(s.x, s.y, s.r, 0, Math.PI * 2)
    c.fill()
  }

  const sunX = 263 - 33 * smooth(score / 45)
  const sunY = 349 - 49 * smooth(score / 55)
  const sunRadius = 56 - 11 * smooth(score / 48)
  c.globalAlpha = .72
  const glow = c.createRadialGradient(sunX, sunY, 7, sunX, sunY, 126)
  glow.addColorStop(0, score < 45 ? 'rgba(255,222,158,.75)' : 'rgba(209,173,255,.7)')
  glow.addColorStop(1, 'rgba(244,169,216,0)')
  c.fillStyle = glow
  c.fillRect(0, 115, W, 440)
  c.globalAlpha = .85 - smooth((score - 19) / 60) * .39
  c.fillStyle = '#ffe1b4'
  c.beginPath()
  c.arc(sunX, sunY, sunRadius, 0, Math.PI * 2)
  c.fill()
  c.globalAlpha *= .23
  c.strokeStyle = '#fff0ce'
  c.lineWidth = .75
  for (const r of [sunRadius + 8, sunRadius + 14]) {
    c.beginPath()
    c.arc(sunX, sunY, r, 0, Math.PI * 2)
    c.stroke()
  }

  c.globalAlpha = .63 * smooth((score - 5) / 10) * (1 - smooth((score - 20) / 12))
  c.fillStyle = '#706181'
  for (const building of city) c.fillRect(building.x, 481 - building.height, building.width, building.height + 33)

  c.globalAlpha = 1 - smooth((score - 12) / 44)
  for (const hill of hills) {
    c.beginPath()
    c.moveTo(0, H)
    for (let x = 0; x <= W; x += 8) {
      const y = hill.base + Math.sin((x + hill.offset) * .016) * hill.wave
        + Math.sin((x + hill.offset) * .031) * hill.wave * .27
      c.lineTo(x, y)
    }
    c.lineTo(W, H)
    c.closePath()
    c.fillStyle = hill.color
    c.fill()
  }

  const cloudAmount = smooth((score - 9) / 18) * (1 - smooth((score - 50) / 24))
  if (cloudAmount > .005) {
    for (const cloud of clouds) {
      c.save()
      c.translate(cloud.x, cloud.y)
      c.scale(1, .095)
      const fog = c.createRadialGradient(0, 0, 1, 0, 0, cloud.width)
      fog.addColorStop(0, 'rgba(235,220,255,.68)')
      fog.addColorStop(1, 'rgba(235,220,255,0)')
      c.globalAlpha = cloudAmount
      c.fillStyle = fog
      c.fillRect(-cloud.width, -cloud.width, cloud.width * 2, cloud.width * 2)
      c.restore()
    }
  }

  const galaxy = smooth((score - 65) / 35)
  if (galaxy > .005) {
    c.save()
    c.translate(W * .54, 275)
    c.rotate(-.52)
    c.scale(1, .26)
    const nebula = c.createRadialGradient(0, 0, 2, 0, 0, 253)
    nebula.addColorStop(0, '#ffd6e3')
    nebula.addColorStop(.43, '#e69ac8')
    nebula.addColorStop(1, 'rgba(100,68,173,0)')
    c.globalAlpha = galaxy * .38
    c.fillStyle = nebula
    c.fillRect(-253, -253, 506, 506)
    c.restore()
  }
  c.globalAlpha = 1
}
