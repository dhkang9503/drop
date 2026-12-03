import { randomAt } from '../engine/random'
import { HEIGHT as H, WIDTH as W } from '../engine/rules'

export const skyColors = [
  ['#302545', '#e9a17e', '#584165'],
  ['#252640', '#9a6b8e', '#211d36'],
  ['#31375e', '#9985be', '#d2a8c6'],
  ['#14192f', '#263955', '#324673'],
  ['#10162d', '#192247', '#303967'],
  ['#1b1434', '#38234e', '#312343'],
] as const
const PI2 = Math.PI * 2
const rand = (i: number) => randomAt(629418, i)
const stars = Array.from({ length: 420 }, (_, i) => {
  const x = rand(i * 4 + 1)
  const offset = (rand(i * 4 + 2) - .5) * 2
  return { x: x * W, y: rand(i * 4 + 2) * H, band: 385 - x * 168 + offset ** 3 * 108,
    radius: .23 + rand(i * 4 + 3) ** 4 * 1.1, alpha: .16 + rand(i * 4 + 4) * .76 }
})
const buildings = Array.from({ length: 36 }, (_, i) => ({
  x: i * 11 - 12, w: 8 + rand(2000 + i) * 15, h: 20 + rand(2100 + i) ** 2 * 137,
}))
const puffs = Array.from({ length: 35 }, (_, i) => ({
  x: rand(2600 + i) * W, y: 315 + i * 8.8, r: 56 + rand(2700 + i) * 113, flatten: .14 + rand(2800 + i) * .18,
}))

function haze(c: CanvasRenderingContext2D, x: number, y: number, r: number, flatten: number,
  core: string, edge: string, angle = 0) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.scale(1, flatten)
  const color = c.createRadialGradient(0, 0, 0, 0, 0, r)
  color.addColorStop(0, core)
  color.addColorStop(1, edge)
  c.fillStyle = color
  c.fillRect(-r, -r, 2 * r, 2 * r)
  c.restore()
}

function disk(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string | CanvasGradient) {
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, PI2)
  c.fill()
}

function starlight(c: CanvasRenderingContext2D, count: number, opacity: number, band = false) {
  c.save()
  c.fillStyle = band ? '#e3d4ff' : '#fff1e1'
  for (let i = 0; i < count; i++) {
    const s = stars[i]
    c.globalAlpha = s.alpha * opacity
    const y = band ? s.band : s.y
    if (s.radius > .8) {
      c.beginPath()
      c.arc(s.x, y, s.radius, 0, PI2)
      c.fill()
    } else c.fillRect(s.x, y, s.radius * 1.8, s.radius * 1.8)
  }
  c.restore()
}

function sunset(c: CanvasRenderingContext2D) {
  starlight(c, 48, .46)
  haze(c, 255, 340, 153, .9, '#ffe0a7cf', '#ffc48a00')
  const face = c.createLinearGradient(0, 290, 0, 395)
  face.addColorStop(0, '#fff0c9')
  face.addColorStop(1, '#f6b993')
  disk(c, 255, 340, 48, face)
  const colors = ['#b5828b', '#986b83', '#775673', '#51425f']
  colors.forEach((color, i) => {
    c.beginPath()
    c.moveTo(0, H)
    for (let x = 0; x <= W; x += 5) {
      const y = 452 + i * 42 + Math.sin(x * .018 + i * 2.4) * (17 + 5 * i) + Math.sin(x * .047 + i * 3.6) * 7
      c.lineTo(x, y)
    }
    c.lineTo(W, H)
    c.closePath()
    c.fillStyle = color
    c.fill()
  })
}

function skyline(c: CanvasRenderingContext2D) {
  starlight(c, 69, .54)
  haze(c, 132, 450, 240, .52, '#ef9e9a91', '#e4a3b900')
  for (let layer = 0; layer < 2; layer++) {
    const base = 564 + layer * 62
    c.fillStyle = layer ? '#282339' : '#5b415e'
    buildings.forEach((b, i) => {
      const height = b.h * (layer ? 1.42 : .85)
      const x = b.x + layer * 15
      c.fillRect(x, base - height, b.w, H - base + height)
      if (i % 5 === 2) c.fillRect(x + b.w * .45, base - height - 12, 1.2, 12)
    })
    c.fillStyle = layer ? '#ffd69f' : '#f9adaa'
    buildings.forEach((b, i) => {
      const top = base - b.h * (layer ? 1.42 : .85)
      for (let y = top + 8; y < Math.min(base + 10, H); y += 9) {
        for (let x = 3; x < b.w - 2; x += 5.5) {
          const glow = rand(Math.floor(4000 + i * 91 + y * 11 + x))
          if (glow > .7) {
            c.globalAlpha = glow * .61
            c.fillRect(b.x + layer * 15 + x, y, 1.7, 2.3)
          }
        }
      }
    })
    c.globalAlpha = 1
  }
}

function cloudSea(c: CanvasRenderingContext2D) {
  starlight(c, 42, .3)
  haze(c, 103, 336, 210, .67, '#fff1d3a8', '#fff1d300')
  for (const puff of puffs) {
    haze(c, puff.x, puff.y + 14, puff.r, puff.flatten, '#62587b8f', '#8e779900')
    haze(c, puff.x, puff.y, puff.r, puff.flatten, '#fff0e5ad', '#ead2f000')
  }
}

function earth(c: CanvasRenderingContext2D) {
  starlight(c, 187, .78)
  const x = 161
  const y = 805
  const r = 374
  const atmosphere = c.createRadialGradient(x, y, r - 7, x, y, r + 31)
  atmosphere.addColorStop(0, '#7ce8ff')
  atmosphere.addColorStop(.2, '#79baffd9')
  atmosphere.addColorStop(.5, '#668aff42')
  atmosphere.addColorStop(1, '#466aff00')
  disk(c, x, y, r + 31, atmosphere)
  const ocean = c.createLinearGradient(0, 432, 50, 650)
  ocean.addColorStop(0, '#84bbda')
  ocean.addColorStop(.26, '#466b9f')
  ocean.addColorStop(1, '#202f56')
  disk(c, x, y, r, ocean)
  c.save()
  c.beginPath()
  c.arc(x, y, r, 0, PI2)
  c.clip()
  for (let i = 0; i < 15; i++) {
    haze(c, rand(2301 + i) * 450 - 45, 447 + rand(2400 + i) * 200, 28 + rand(2500 + i) * 90, .15,
      i % 3 === 0 ? '#9ac1b58b' : '#e0edff78', '#a5d7f700', -.22)
  }
  c.restore()
  const moon = c.createLinearGradient(251, 181, 290, 226)
  moon.addColorStop(0, '#fff2dc')
  moon.addColorStop(1, '#7785ac')
  disk(c, 270, 204, 19, moon)
  disk(c, 263, 198, 4, '#9a99b72f')
  disk(c, 274, 210, 5, '#8185a338')
  disk(c, 278, 196, 2.5, '#a4a3b741')
}

function galaxy(c: CanvasRenderingContext2D) {
  haze(c, 177, 323, 335, .36, '#7552ad92', '#44235d00', -.46)
  haze(c, 140, 331, 265, .19, '#e18acc8c', '#af6dba00', -.43)
  haze(c, 251, 265, 180, .19, '#87a6e4a2', '#8d74c200', -.43)
  haze(c, 169, 328, 178, .12, '#ffe4cba3', '#eb98d100', -.42)
  haze(c, 134, 336, 165, .055, '#40244894', '#54236800', -.49)
  starlight(c, 240, .67, true)
  starlight(c, 170, .83)
}

export function paintBackground(c: CanvasRenderingContext2D, world: number) {
  const [high, mid, low] = skyColors[world]
  const sky = c.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, high)
  sky.addColorStop(.56, mid)
  sky.addColorStop(1, low)
  c.fillStyle = sky
  c.fillRect(0, 0, W, H)
  switch (world) {
    case 0: sunset(c); break
    case 1: skyline(c); break
    case 2: cloudSea(c); break
    case 3: starlight(c, 206, .75); break
    case 4: earth(c); break
    case 5: galaxy(c); break
  }
}

export function paintAurora(c: CanvasRenderingContext2D, ms: number, opacity = 1) {
  c.save()
  c.globalAlpha = opacity
  for (let i = 0; i < 3; i++) {
    const base = 256 + i * 47
    const ribbon = c.createLinearGradient(0, base - 75, 0, base + 65)
    ribbon.addColorStop(0, '#8f94ff00')
    ribbon.addColorStop(.72, i === 1 ? '#96a9fb65' : '#8cebd57d')
    ribbon.addColorStop(1, '#9fd8f700')
    c.fillStyle = ribbon
    c.beginPath()
    for (let x = -10; x <= W + 10; x += 5) {
      const y = base + Math.sin(x * .016 + i * 1.1 + ms / 3300) * 29 + Math.sin(x * .034 + ms / 5500) * 13
      c.lineTo(x, y + 31)
    }
    for (let x = W + 10; x >= -10; x -= 5) {
      const y = base + Math.sin(x * .016 + i * 1.1 + ms / 3300) * 29 + Math.sin(x * .034 + ms / 5500) * 13
      c.lineTo(x, y - 57 - Math.sin(x * .044) * 9)
    }
    c.closePath()
    c.fill()
  }
  c.restore()
}

export function postcard(canvas: HTMLCanvasElement, world: number, width = 720) {
  canvas.width = width
  canvas.height = width * H / W
  const c = canvas.getContext('2d')!
  c.scale(width / W, width / W)
  paintBackground(c, world)
  if (world === 3) paintAurora(c, 620)
}
