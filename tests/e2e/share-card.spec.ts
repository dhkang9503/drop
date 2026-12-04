import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

test('exports offline 4:5 cards across all landscapes with the real tower and readable labels', async ({ page }, info) => {
  test.skip(info.project.name !== 'tall-touch', 'Exercise the full gallery in one mobile browser profile')
  test.setTimeout(75_000)
  await page.goto('/')
  const painter = await page.evaluateHandle(async () => {
    const { Game } = await import(String('/src/engine/game.ts')) as typeof import('../../src/engine/game')
    const { ENDLESS_RULES, topOf } = await import(String('/src/engine/rules.ts')) as typeof import('../../src/engine/rules')
    const { compensatedAim } = await import(String('/src/bots/bots.ts')) as typeof import('../../src/bots/bots')
    const { material } = await import(String('/src/render/palette.ts')) as typeof import('../../src/render/palette')
    const { resultImage, towerProjection } = await import(String('/src/render/share-card.ts')) as typeof import('../../src/render/share-card')
    const game = new Game(ENDLESS_RULES)
    game.start({ seed: 107, mode: 'normal', pressure: 'standard' })
    return async (target: number, save: boolean) => {
      while (game.score < target) {
        const n = game.score + 1
        game.aimBy(compensatedAim(game) - game.active!.x + Math.sin(n * .31) * (n < 25 ? 6 : 3.2))
        game.drop()
        game.tick(game.fallDuration)
        if (game.landing?.grade === 'FAIL') throw new Error(`Autoplay failed at ${n}`)
        game.tick(game.cameraMs + .0001)
      }
      const newBest = target === 30 || target === 215
      const file = (await resultImage({ score: target, tower: game.tower, perfect: game.perfect, maxStreak: game.maxStreak, newBest }))!
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const { width, height } = bitmap
      canvas.width = width
      canvas.height = height
      const c = canvas.getContext('2d', { willReadFrequently: true })!
      c.drawImage(bitmap, 0, 0)
      bitmap.close()

      function count(x: number, y: number, w: number, h: number, rgb: number[]) {
        const data = c.getImageData(Math.round(3 * x), Math.round(3 * y), Math.round(3 * w), Math.round(3 * h)).data
        let match = 0
        for (let i = 0; i < data.length; i += 4) {
          if (rgb.every((channel, k) => Math.abs(channel - data[i + k]) <= 2)) match++
        }
        return match
      }
      const cream = [255, 239, 217]
      const gold = [255, 197, 141]
      const geometry = towerProjection(game.tower)!
      const blocksVisible = game.tower.filter(block => {
        const x = geometry.offset + block.x * geometry.scale
        const y = geometry.floor - topOf(block) * geometry.scale + block.height * geometry.scale * .52
        const color = material(block.n, block.flight?.weight).face.match(/\d+/g)!.map(Number)
        return count(x - 1, y - .34, 2, 1, color) > 0
      }).length
      const artwork = c.getImageData(42 * 3, 167 * 3, 250 * 3, 3).data
      const signature = artwork.reduce((sum, color) => ((sum * 31) + color) | 0, 0)
      const encoded = save ? await new Promise<string>(resolve => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1])
        reader.readAsDataURL(file)
      }) : undefined
      return { width, height, type: file.type, name: file.name, signature, blocksVisible, encoded,
        brand: count(18, 12, 100, 35, cream), score: count(19, 50, 150, 58, cream),
        environment: count(20, 111, 210, 23, gold), address: count(32, 414, 296, 23, cream),
        newBest: count(225, 22, 115, 20, gold) }
    }
  })
  await page.context().setOffline(true)
  const signatures = new Set<number>()
  for (const target of [1, ...Array.from({ length: 19 }, (_, i) => (i + 1) * 10), 215]) {
    const card = await painter.evaluate((render, options) => render(options.target, options.save),
      { target, save: Boolean(process.env.DROP_SHARE_EXAMPLES) })
    expect(card).toMatchObject({ width: 1080, height: 1350, type: 'image/png', name: `DROP-${target}-blocks.png` })
    expect(card.brand).toBeGreaterThan(340)
    expect(card.score).toBeGreaterThan(500)
    expect(card.environment).toBeGreaterThan(250)
    expect(card.address).toBeGreaterThan(900)
    if (target === 30 || target === 215) expect(card.newBest).toBeGreaterThan(220)
    else expect(card.newBest).toBe(0)
    expect(card.blocksVisible, `colored blocks at ${target}`).toBeGreaterThanOrEqual(Math.ceil(target * .97))
    if (target !== 215) signatures.add(card.signature)
    if (card.encoded) await writeFile(info.outputPath(`share-${String(target).padStart(3, '0')}.png`), Buffer.from(card.encoded, 'base64'))
  }
  expect(signatures.size).toBe(20)
  await painter.dispose()
})
