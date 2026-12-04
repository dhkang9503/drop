import { randomAt } from '../engine/random'
import { HEIGHT as H, WIDTH as W } from '../engine/rules'
import type { Scenery } from './scenery'

const PI2 = Math.PI * 2
const rand = (i: number) => randomAt(629418, i)
const stars = Array.from({ length: 420 }, (_, i) => ({
  x: rand(i * 4 + 1) * W, y: rand(i * 4 + 2) * H,
  radius: .23 + rand(i * 4 + 3) ** 4 * 1.1, alpha: .16 + rand(i * 4 + 4) * .76,
}))
const buildings = Array.from({ length: 36 }, (_, i) => ({
  x: i * 11 - 12, w: 8 + rand(2000 + i) * 15, h: 20 + rand(2100 + i) ** 2 * 137,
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

function starlight(c: CanvasRenderingContext2D, count: number, opacity: number) {
  c.save()
  c.fillStyle = '#fff1e1'
  for (let i = 0; i < count; i++) {
    const s = stars[i]
    c.globalAlpha = s.alpha * opacity
    if (s.radius > .8) {
      c.beginPath()
      c.arc(s.x, s.y, s.radius, 0, PI2)
      c.fill()
    } else c.fillRect(s.x, s.y, s.radius * 1.8, s.radius * 1.8)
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

function clouds(c: CanvasRenderingContext2D) {
  starlight(c, 42, .3)
  haze(c, 66, 344, 185, .75, '#d9dbff96', '#fff1d300')
  const banks = [[-15, 439, 137], [341, 474, 142], [79, 575, 160], [290, 637, 121], [44, 351, 82]] as const
  for (const [x, y, size] of banks) {
    haze(c, x, y + size * .06, size * 1.24, .40, '#55577ebc', '#74688800', -.13)
    for (let i = 0; i < 8; i++) {
      const position = (i / 7 - .5) * 2
      const top = size * (.16 + (.62 + .28 * rand(21 * i + size)) * (1 - position ** 2))
      const spread = size * (.38 + .28 * rand(2700 + i * 6 + size))
      haze(c, x + position * size * .88, y - top * .79, spread, .53 + top / size * .22,
        i < 5 ? '#ddd7fac7' : '#c8b8e7a8', '#ead2f000', -.18)
    }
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
  starlight(c, 269, .76)
  haze(c, 179, 407, 224, .66, '#845abf94', '#44235d00', -.43)
  c.save()
  c.translate(179, 405)
  c.rotate(-.43)
  c.scale(1, .68)
  const colors = ['#e18cc75c', '#c2a4fa55', '#8eabe663']
  for (let arm = 0; arm < 3; arm++) for (let i = 24; i >= 1; i--) {
    const t = i / 24
    const radius = 12 + t * 149
    const turn = t * 4.3 + arm / 3 * PI2
    haze(c, Math.cos(turn) * radius, Math.sin(turn) * radius, 32 - t * 18, .66,
      colors[arm], '#bf8ee100', turn)
  }
  c.restore()
  spiral(c, 179, 405, 160, .68, -.43, 350, '#ffddd5', 3021)
  haze(c, 179, 405, 52, .64, '#fff0c9cc', '#f38fbf00', -.43)
  haze(c, 179, 405, 18, .82, '#fff2db', '#fff0d500')
}

function polygon(c: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], color: string | CanvasGradient) {
  c.beginPath()
  c.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1])
  c.closePath()
  c.fillStyle = color
  c.fill()
}

function forest(c: CanvasRenderingContext2D) {
  disk(c, 268, 310, 31, '#f1dbb4b0')
  haze(c, 266, 317, 180, .73, '#dbddacbc', '#cde5bf00')
  const colors = ['#557775', '#395c5d', '#2a4750', '#1e343d']
  for (let layer = 0; layer < colors.length; layer++) {
    const base = 459 + layer * 49
    const step = 13 + layer * 6
    c.fillStyle = colors[layer]
    c.fillRect(0, base, W, H - base)
    for (let i = -1; i * step < W + step; i++) {
      const x = (i + rand(5500 + i + 29 * layer) * 1.65) * step
      const foot = base + 8 * Math.sin(x * .042 + layer)
      const tall = (33 + 19 * layer) * (.67 + rand(5601 + i + 36 * layer))
      const width = tall * (.14 + rand(5640 + i) * .10)
      polygon(c, [[x, foot - tall], [x + width * .53, foot - tall * .59], [x + width * .29, foot - tall * .61],
        [x + width, foot - tall * .18], [x + width * .45, foot - tall * .21], [x + width * 1.22, foot + 8],
        [x - width * 1.15, foot + 8], [x - width * .38, foot - tall * .25], [x - width * .8, foot - tall * .21],
        [x - width * .23, foot - tall * .61], [x - width * .52, foot - tall * .59]], colors[layer])
    }
    if (layer < 3) haze(c, 128 + layer * 34, base + 2, 240, .14, '#d0e1c880', '#d0e1c800', -.11)
  }
}

function mountains(c: CanvasRenderingContext2D) {
  haze(c, 86, 390, 195, .66, '#d5e6faad', '#c4d0ff00')
  polygon(c, [[0, 461], [35, 415], [86, 432], [139, 351], [170, 386], [229, 318], [291, 386], [360, 357], [360, H], [0, H]], '#627894')
  polygon(c, [[0, 554], [111, 373], [154, 443], [222, 389], [287, 474], [360, 383], [360, H], [0, H]], '#4b5377')
  polygon(c, [[48, 478], [111, 373], [154, 443], [122, 423], [119, 448], [102, 429], [80, 459]], '#d6dde8')
  polygon(c, [[110, 374], [154, 443], [122, 423], [119, 448], [112, 430]], '#919cbb')
  polygon(c, [[179, 422], [222, 389], [262, 443], [228, 422], [213, 434], [218, 415]], '#c2cede')
  polygon(c, [[198, 354], [229, 318], [278, 372], [242, 351], [231, 356], [229, 340], [215, 361]], '#dde5ef')
  polygon(c, [[290, 468], [360, 383], [360, 447], [345, 438], [333, 449], [329, 435]], '#b9c5dc')
  polygon(c, [[0, 557], [74, 519], [120, 541], [168, 515], [212, 537], [294, 514], [360, 546], [360, H], [0, H]], '#353950')
  haze(c, 187, 546, 247, .19, '#cbd1e45d', '#cbd1e400', -.14)
}

function cloudSea(c: CanvasRenderingContext2D) {
  haze(c, 266, 399, 200, .38, '#ffe2adbd', '#ffd3b100', -.13)
  disk(c, 254, 393, 35, '#ffe6b4')
  for (let i = 0; i < 31; i++) {
    const depth = i / 30
    const x = rand(7400 + i) * W
    const y = 424 + depth ** 1.7 * 234 + rand(7510 + i) * 17
    const size = 74 + 91 * depth + rand(7526 + i) * 30
    haze(c, x + 4, y + 9, size, .09 + depth * .15, depth > .5 ? '#5e597dbd' : '#a5829bb7', '#cba2bd00', -.08)
    haze(c, x, y, size, .07 + depth * .15, depth > .5 ? '#f0bfc6bd' : '#fff1d9d4', '#f7d5d400', -.08)
  }
}

function twilight(c: CanvasRenderingContext2D) {
  starlight(c, 80, .68)
  haze(c, 152, 561, 265, .28, '#ff9c73c9', '#d76a9800', -.19)
  c.fillStyle = '#fff0cf'
  c.beginPath()
  c.moveTo(281, 292)
  c.bezierCurveTo(258, 308, 272, 338, 299, 332)
  c.bezierCurveTo(266, 359, 240, 305, 281, 292)
  c.fill()
  for (let i = 0; i < 7; i++) {
    haze(c, 40 + rand(7800 + i) * 318, 426 + i * 29, 125 + rand(7810 + i) * 116, .055,
      i % 2 ? '#4d3c657d' : '#f1898270', '#d882aa00', i % 2 ? -.23 : -.09)
  }
}

function starry(c: CanvasRenderingContext2D) {
  haze(c, 100, 344, 305, .36, '#a391d270', '#4a609900', .69)
  haze(c, 227, 493, 228, .19, '#8ba2d772', '#5772aa00', .72)
  starlight(c, 320, .88)
  for (const [x, y] of [[67, 326], [231, 405], [293, 275], [140, 477]]) {
    haze(c, x, y, 17, 1, '#c7dcffbd', '#c7dcff00')
    disk(c, x, y, 1.55, '#fff2d8')
  }
}

function atmosphere(c: CanvasRenderingContext2D) {
  starlight(c, 118, .72)
  const x = 170, y = 934, edge = 444
  const rim = c.createRadialGradient(x, y, edge, x, y, edge + 87)
  rim.addColorStop(0, '#ffd8b7')
  rim.addColorStop(.15, '#a8cfffcb')
  rim.addColorStop(.52, '#6889dd61')
  rim.addColorStop(1, '#638bd900')
  disk(c, x, y, edge + 87, rim)
  const ground = c.createLinearGradient(0, 479, 0, H)
  ground.addColorStop(0, '#4c3861')
  ground.addColorStop(.29, '#29324d')
  ground.addColorStop(1, '#1b2339')
  disk(c, x, y, edge, ground)
  haze(c, 255, 491, 101, .22, '#ffbc9bc4', '#ffd4ae00', .19)
}

function moon(c: CanvasRenderingContext2D) {
  starlight(c, 233, .63)
  const x = 172, y = 834, r = 409
  const surface = c.createLinearGradient(0, 432, 180, 663)
  surface.addColorStop(0, '#ddd2cf')
  surface.addColorStop(.5, '#888599')
  surface.addColorStop(1, '#3b394e')
  disk(c, x, y, r, surface)
  c.save()
  c.beginPath()
  c.arc(x, y, r, 0, PI2)
  c.clip()
  for (let i = 0; i < 21; i++) {
    const cx = rand(8170 + i) * W
    const cy = 453 + rand(8200 + i) * 204
    const size = 5 + rand(8300 + i) ** 2 * 46
    c.beginPath()
    c.ellipse(cx, cy, size, size * .26, -.24, 0, PI2)
    c.fillStyle = '#312c4860'
    c.fill()
    c.strokeStyle = '#e9ddd449'
    c.lineWidth = 1.2
    c.stroke()
    haze(c, cx + 1, cy - 2, size * .96, .28, '#231e3e93', '#66556e00', -.24)
  }
  c.restore()
}

function asteroid(c: CanvasRenderingContext2D, x: number, y: number, size: number, tilt: number, shadow: string, light: string) {
  c.save()
  c.translate(x, y)
  c.rotate(tilt)
  c.scale(size, size)
  polygon(c, [[-1, -.17], [-.76, -.59], [-.28, -.77], [.17, -.65], [.87, -.23], [1, .18],
    [.55, .6], [.11, .72], [-.47, .49], [-.78, .32]], shadow)
  polygon(c, [[-1, -.17], [-.76, -.59], [-.28, -.77], [.17, -.65], [.87, -.23], [.43, -.1],
    [-.09, -.21], [-.51, .21], [-.76, .13]], light)
  polygon(c, [[-.51, .21], [-.09, -.21], [.43, -.1], [.87, -.23], [1, .18], [.34, .29], [-.14, .43]], '#b29aa44d')
  polygon(c, [[-.68, -.37], [-.31, -.51], [-.02, -.41], [-.14, -.21], [-.47, -.17]], '#312a485e')
  c.restore()
}

function asteroids(c: CanvasRenderingContext2D) {
  starlight(c, 174, .66)
  haze(c, 207, 397, 238, .72, '#c4919f52', '#c4919f00')
  asteroid(c, 304, 329, 31, .42, '#42354d', '#776071')
  asteroid(c, 51, 465, 55, -.39, '#594159', '#b28b8c')
  asteroid(c, 275, 542, 68, .24, '#433751', '#87677a')
  asteroid(c, 99, 599, 46, -.63, '#403248', '#76596e')
  for (let i = 0; i < 13; i++) asteroid(c, rand(9000 + i) * W, 364 + rand(9030 + i) * 271,
    2 + rand(9055 + i) * 9, rand(9100 + i) * 2, '#4b3c55', '#8b707e')
}

function redPlanet(c: CanvasRenderingContext2D) {
  starlight(c, 153, .69)
  haze(c, 249, 445, 166, 1, '#f5916fa1', '#a7445000')
  const x = 243, y = 448, r = 104
  const globe = c.createRadialGradient(197, 389, 9, 249, 453, 112)
  globe.addColorStop(0, '#ffc193')
  globe.addColorStop(.44, '#c67563')
  globe.addColorStop(1, '#5d344c')
  disk(c, x, y, r, globe)
  c.save()
  c.beginPath()
  c.arc(x, y, r, 0, PI2)
  c.clip()
  for (let i = 0; i < 15; i++) haze(c, 157 + rand(9400 + i) * 174, 368 + rand(9450 + i) * 165,
    23 + rand(9470 + i) * 67, .24, i % 3 ? '#7c3f476d' : '#ffbc926c', '#a24f5000', -.44)
  c.restore()
  haze(c, 58, 555, 190, .13, '#d8887fb1', '#c8756a00', -.22)
}

function gasGiant(c: CanvasRenderingContext2D) {
  starlight(c, 132, .61)
  const x = 127, y = 430, r = 124
  haze(c, x, y, 176, .93, '#d790a968', '#d790a900')
  disk(c, x, y, r, '#ae838d')
  c.save()
  c.beginPath()
  c.arc(x, y, r, 0, PI2)
  c.clip()
  c.translate(x, y)
  c.rotate(-.31)
  const belts = ['#eac5aa', '#f2cfb1', '#b28394', '#d6a19d', '#eeb9a1', '#7c5b79', '#c48f96', '#cda1a6', '#745875']
  for (let i = 0; i < belts.length; i++) {
    const band = -r + i * 28
    c.beginPath()
    c.moveTo(-142, band - 13)
    c.bezierCurveTo(-72, band + 29, 71, band + 23, 142, band - 17)
    c.lineTo(142, r + 10)
    c.lineTo(-142, r + 10)
    c.closePath()
    c.fillStyle = belts[i]
    c.fill()
  }
  haze(c, 33, 32, 24, .44, '#b85c6cb5', '#c35d6400', -.06)
  const shade = c.createRadialGradient(-35, -43, 33, 14, 13, r + 13)
  shade.addColorStop(0, '#ffe3bd0c')
  shade.addColorStop(.68, '#261f3b0d')
  shade.addColorStop(1, '#221b42a3')
  disk(c, 0, 0, r, shade)
  c.restore()
}

function rings(c: CanvasRenderingContext2D) {
  starlight(c, 193, .69)
  haze(c, 215, 419, 225, .5, '#af9dd480', '#a998d400', -.44)
  c.save()
  c.translate(191, 431)
  c.rotate(-.43)
  const bands = [[130, 8, '#c1b4c77d'], [144, 11, '#cbbad2c5'], [158, 3, '#beb2c9a7'], [168, 10, '#eccdbca9'], [184, 3, '#baacca6b']] as const
  const circle = (start: number, end: number) => {
    for (const [radius, width, color] of bands) {
      c.beginPath()
      c.ellipse(0, 0, radius, radius * .33, 0, start, end)
      c.strokeStyle = color
      c.lineWidth = width
      c.stroke()
    }
  }
  circle(0, PI2)
  const body = c.createLinearGradient(-65, -74, 65, 72)
  body.addColorStop(0, '#f0c6a9')
  body.addColorStop(.52, '#b092ae')
  body.addColorStop(1, '#594e81')
  disk(c, 0, 0, 72, body)
  circle(0, Math.PI)
  c.restore()
}

function deepSpace(c: CanvasRenderingContext2D) {
  haze(c, 267, 482, 146, .84, '#649ca72e', '#426d9500')
  haze(c, 55, 340, 172, .56, '#42598b4e', '#426d9500', .8)
  starlight(c, 395, .53)
  haze(c, 287, 447, 23, 1, '#9fe7ffc7', '#8cddff00')
  disk(c, 287, 447, 1.6, '#e4fdff')
  disk(c, 291, 444, .7, '#c7cfff')
}

function nebula(c: CanvasRenderingContext2D) {
  starlight(c, 290, .51)
  for (let i = 0; i < 24; i++) {
    const t = i / 23
    const x = 54 + 233 * t + Math.sin(t * 13) * 45
    const y = 557 - 234 * t + Math.sin(t * 6.3) * 58
    const radius = 70 + rand(9900 + i) * 99
    haze(c, x, y, radius, .29 + rand(10050 + i) * .24,
      t < .48 ? '#c778b983' : '#83b6c98f', '#a875c400', -.68 + rand(10200 + i) * 1.8)
    haze(c, x + 36, y + 18, radius * .7, .26, '#35264f92', '#35264f00', -.42)
  }
  starlight(c, 160, .76)
}

function spiral(c: CanvasRenderingContext2D, x: number, y: number, size: number, flatten: number, tilt: number,
  count: number, color: string, seed: number) {
  c.save()
  c.translate(x, y)
  c.rotate(tilt)
  c.scale(1, flatten)
  c.fillStyle = color
  for (let i = 0; i < count; i++) {
    const radius = size * (.08 + rand(seed + i * 4) ** 1.33 * .92)
    const angle = radius / size * 4.3 + (i % 3) * PI2 / 3 + (rand(seed + i * 4 + 1) - .5) * 1.15
    const width = .5 + rand(seed + i * 4 + 2) * 2.3
    c.globalAlpha = (.7 - radius / size * .4) * rand(seed + i * 4 + 3)
    c.fillRect(Math.cos(angle) * radius, Math.sin(angle) * radius, width, width)
  }
  c.restore()
}

function cosmos(c: CanvasRenderingContext2D) {
  starlight(c, 420, .67)
  for (const [x, y, r, shape, tilt, color, seed] of [
    [87, 407, 106, .43, -.6, '#c9e5ff', 11031], [269, 534, 85, .46, .68, '#e5afe9', 11419],
    [290, 299, 51, .35, -.86, '#f2d6b2', 11894], [134, 552, 36, .58, .23, '#c4b9ea', 12007],
    [98, 275, 18, .44, .55, '#aacfe8', 12810],
  ] as const) {
    haze(c, x, y, r * 1.34, shape, `${color}37`, `${color}00`, tilt)
    haze(c, x, y, r * .5, shape, `${color}ba`, `${color}00`, tilt)
    spiral(c, x, y, r, shape, tilt, 86, color, seed)
  }
}

const landscapes = { sunset, forest, city: skyline, mountains, clouds, cloudSea, twilight, starry,
  aurora: (c: CanvasRenderingContext2D) => { starlight(c, 206, .75); haze(c, 128, 510, 194, .37, '#76d4c650', '#76d4c600') },
  atmosphere, earth, moon, asteroids, redPlanet, gasGiant, rings, deepSpace, nebula, galaxy, cosmos }

export function paintBackground(c: CanvasRenderingContext2D, scenery: Scenery) {
  const [high, mid, low] = scenery.sky
  const sky = c.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, high)
  sky.addColorStop(.56, mid)
  sky.addColorStop(1, low)
  c.fillStyle = sky
  c.fillRect(0, 0, W, H)
  landscapes[scenery.key](c)
}

function paintAurora(c: CanvasRenderingContext2D, ms: number, opacity = 1) {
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

export function paintAtmospherics(c: CanvasRenderingContext2D, scenery: Scenery, time: number, opacity: number) {
  if (scenery.motion === 'aurora') {
    paintAurora(c, time, opacity)
    return
  }

  c.save()
  c.fillStyle = c.strokeStyle = scenery.tint
  if (scenery.motion === 'air' || scenery.motion === 'mist') {
    const soft = scenery.motion === 'mist'
    c.lineCap = 'round'
    c.lineWidth = soft ? 2.7 : 1.2
    for (let i = 0; i < 6; i++) {
      const x = (stars[i + 95].x + W + time * (.0016 + i * .00017)) % (W + 90) - 35
      const y = 370 + 42 * i + Math.sin(i * 2.7 + time / 6700) * 12
      c.globalAlpha = (.095 + i * .018) * opacity
      c.beginPath()
      c.moveTo(x - 21, y + i * 2)
      c.quadraticCurveTo(x, y - 14, x + 33 + i * 4, y + 5 - i)
      c.stroke()
    }
  } else if (scenery.motion === 'rocks') {
    for (let i = 0; i < 4; i++) {
      const size = 2 + 1.5 * i
      const x = (stars[107 + i].x + time * (.001 + i * .00025)) % (W + 20) - 10
      const y = 331 + 73 * i + Math.sin(time / 8600 + i) * 13
      c.globalAlpha = (.39 + i * .10) * opacity
      c.beginPath()
      c.moveTo(x - size, y)
      c.lineTo(x - size * .4, y - size * .7)
      c.lineTo(x + size * .7, y - size * .42)
      c.lineTo(x + size, y + size * .25)
      c.lineTo(x - size * .1, y + size * .65)
      c.fill()
    }
  } else {
    const float = scenery.motion === 'motes'
    for (let i = 0; i < (float ? 11 : 15); i++) {
      const dot = stars[320 + i * 4]
      const x = dot.x + (float ? Math.sin(time / 3700 + i) * 15 : 0)
      const y = (float ? 314 + dot.y * .47 : 214 + dot.y * .61) - (float ? time / 1900 % 28 : 0)
      c.globalAlpha = opacity * dot.alpha * (.38 + Math.sin(time / 940 + i * 1.73) * .30)
      const size = 1.1 + dot.radius * .9
      c.fillRect(x, y, size, size)
    }
  }
  c.restore()
}
