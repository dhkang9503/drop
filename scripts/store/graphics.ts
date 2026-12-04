import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { material } from '../../src/render/palette'
import { SCENERY } from '../../src/render/scenery'

const folder = process.argv[2] ?? 'work/play-store'
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.evaluate('globalThis.__name = value => value')
  const art = await page.evaluate(({ palette, sunset }) => {
    const canvas = document.createElement('canvas')
    const c = canvas.getContext('2d')!
    const gradient = (x1: number, y1: number, x2: number, y2: number, stops: string[]) => {
      const result = c.createLinearGradient(x1, y1, x2, y2)
      stops.forEach((color, index) => result.addColorStop(index / (stops.length - 1), color))
      return result
    }
    const polygon = (color: string, points: number[]) => {
      c.beginPath()
      c.moveTo(points[0], points[1])
      for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
      c.closePath()
      c.fillStyle = color
      c.fill()
    }

    canvas.width = canvas.height = 512
    c.scale(512 / 108, 512 / 108)
    c.fillStyle = gradient(0, 0, 0, 108, ['#20243f', '#563651'])
    c.fillRect(0, 0, 108, 108)
    const mark = [
      [29, 63, 47, '#f7b48e', '#d87389'],
      [37, 47, 39, '#ffdb9f', '#ec9b96'],
      [45, 31, 29, '#fff0ce', '#efb887'],
    ] as const
    for (const [x, y, width, bright, dark] of mark) {
      c.fillStyle = gradient(x, y, x + width, y, [bright, dark])
      c.fillRect(x, y, width, 13)
      c.fillStyle = '#ffefcc'
      c.fillRect(x, y, width, 2)
    }
    const icon = canvas.toDataURL('image/png')

    canvas.width = 1024
    canvas.height = 500
    c.fillStyle = gradient(0, 0, 940, 500, [sunset.sky[0], '#694a67', '#ad716f'])
    c.fillRect(0, 0, 1024, 500)

    const glow = c.createRadialGradient(807, 205, 3, 807, 205, 270)
    glow.addColorStop(0, '#ffd59fc9')
    glow.addColorStop(.47, '#f5ab817a')
    glow.addColorStop(1, '#e3968000')
    c.fillStyle = glow
    c.fillRect(0, 0, 1024, 500)
    c.beginPath()
    c.arc(835, 182, 71, 0, 2 * Math.PI)
    c.fillStyle = gradient(0, 110, 0, 259, ['#ffe8bf', '#f6b38c'])
    c.fill()

    for (let i = 0; i < 90; i++) {
      const x = (i * 279 + 39) % 1024
      const y = (i * 167 + 14) % 330
      c.fillStyle = i % 7 === 0 ? '#fff1d67e' : '#fff1d637'
      const size = i % 7 === 0 ? 2 : 1
      c.fillRect(x, y, size, size)
    }

    const ridges = ['#a77787', '#815b78', '#5d4665', '#433753']
    ridges.forEach((color, layer) => {
      const points = [0, 500]
      for (let x = 0; x <= 1024; x += 8) {
        const y = 335 + layer * 33 + Math.sin(x * .009 + layer * 1.8) * (29 + layer * 4)
          + Math.sin(x * .028 + layer * 2.6) * 10
        points.push(x, y)
      }
      points.push(1024, 500)
      polygon(color, points)
    })

    c.fillStyle = '#34253c94'
    c.beginPath()
    c.ellipse(720, 400, 163, 18, 0, 0, 2 * Math.PI)
    c.fill()
    polygon('#49364e', [549, 386, 875, 386, 886, 395, 559, 395])
    polygon('#ddad956a', [549, 386, 875, 386, 881, 390, 554, 390])
    const block = (x: number, y: number, width: number, color: (typeof palette)[number]) => {
      const lip = 10
      polygon(color.lip, [x, y, x + lip, y - 9, x + width + lip, y - 9, x + width, y])
      c.fillStyle = color.face
      c.fillRect(x, y, width, 24)
      polygon(color.dark, [x + width, y, x + width + lip, y - 9, x + width + lip, y + 15, x + width, y + 24])
      c.fillStyle = '#2d1e3755'
      c.fillRect(x, y + 22, width, 2)
    }
    const offsets = [0, -8, 2, 7, -3, 11, 4, -5]
    offsets.forEach((offset, layer) => {
      const width = 221 - layer * 12
      block(710 - width / 2 + offset, 360 - layer * 26, width, palette[layer])
    })
    block(657, 117, 120, palette[8])

    c.fillStyle = '#ffefd3'
    c.font = '900 136px system-ui, sans-serif'
    c.shadowColor = '#251c324c'
    c.shadowBlur = 16
    c.fillText('DROP', 92, 249)
    c.shadowBlur = 0
    c.fillStyle = '#ffe0b4'
    c.font = '700 24px system-ui, sans-serif'
    c.letterSpacing = '2.5px'
    c.fillText('One Tap. One Block.', 103, 297)
    const feature = canvas.toDataURL('image/png')
    return { icon, feature }
  }, { palette: Array.from({ length: 9 }, (_, layer) => material(layer + 1)), sunset: SCENERY[0] })

  for (const [file, data] of [['icon.png', art.icon], ['feature-graphic.png', art.feature]]) {
    writeFileSync(join(folder, file), Buffer.from(data.split(',')[1], 'base64'))
  }
} finally {
  await browser.close()
}
