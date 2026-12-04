import { expect, test } from '@playwright/test'
import { SCENERY } from '../../src/render/scenery'

test('renders all 20 scenes through a continuous 215-block autoplay', async ({ page }, info) => {
  test.skip(info.project.name !== 'tall-touch', 'Use one mobile Chromium profile for the full render and memory audit')
  test.setTimeout(75_000)
  await page.goto('/')
  const client = await page.context().newCDPSession(page)
  const harness = await page.evaluateHandle(async () => {
    // Use the same renderer, playfield, banner and HUD as the live app.
    const { Game } = await import(String('/src/engine/game.ts')) as typeof import('../../src/engine/game')
    const { ENDLESS_RULES, clamp, distanceFor } = await import(String('/src/engine/rules.ts')) as typeof import('../../src/engine/rules')
    const { compensatedAim } = await import(String('/src/bots/bots.ts')) as typeof import('../../src/bots/bots')
    const { Scene, responsiveScene } = await import(String('/src/render/scene.ts')) as typeof import('../../src/render/scene')
    const { View } = await import(String('/src/ui/view.ts')) as typeof import('../../src/ui/view')
    const { mountTestBanner } = await import(String('/src/ui/banner.ts')) as typeof import('../../src/ui/banner')
    const { material } = await import(String('/src/render/palette.ts')) as typeof import('../../src/render/palette')
    const view = new View(document.querySelector('#app')!, () => {})
    mountTestBanner(view.viewport)(true)
    const scene = new Scene(view.canvas)
    responsiveScene(scene, view.stage)
    const game = new Game(ENDLESS_RULES)
    game.start({ seed: 107, mode: 'normal', pressure: 'standard' })
    const prefs = { music: false, sound: false, vibration: false, firstPlay: false, windTutorial: false }
    const clock = () => new Promise<number>(resolve => requestAnimationFrame(resolve))
    const paint = () => {
      scene.draw(game)
      view.update(game, 0, prefs, false)
    }
    const skyPixel = () => scene.ctx.getImageData(7, 7, 1, 1).data.join(',')
    paint()
    return {
      async runTo(score: number) {
        while (game.score < score) {
          game.aimBy(compensatedAim(game) - game.active!.x)
          game.drop()
          game.tick(game.fallDuration)
          if (game.landing?.grade === 'FAIL') throw new Error(`Autoplay failed at ${game.score + 1}`)
          if (game.score % 10 === 9) paint()
          if (game.score < score) game.tick(game.cameraMs + .0001)
        }

        const frameCosts: number[] = []
        const intervals: number[] = []
        const colors = new Set<string>()
        let lastFrame = 0
        for (let frame = 0; frame < 12; frame++) {
          const now = await clock()
          if (lastFrame) intervals.push(now - lastFrame)
          lastFrame = now
          if (frame) game.tick(95, true)
          const start = performance.now()
          paint()
          frameCosts.push(performance.now() - start)
          if (frame % 2 === 0) colors.add(skyPixel())
        }

        game.aimBy(compensatedAim(game) - game.active!.x)
        paint()
        const active = game.active!
        const projection = scene.imageRegion
        const sx = projection.width / 360
        const sy = projection.height / 640
        const sceneX = (x: number) => Math.round(projection.x + x * sx)
        const sceneY = (y: number) => Math.round(projection.y + y * sy)
        const bottom = 500 - distanceFor(active.n)
        const y = bottom - active.height / 2
        const sample = scene.ctx.getImageData(sceneX(active.x), sceneY(y), 1, 1).data
        const face = material(active.n, active.flight?.weight).face.match(/\d+/g)!.map(Number)
        const blockError = face.reduce((sum, channel, i) => sum + Math.abs(sample[i] - channel), 0)
        const original = active.flight!
        const markerX = clamp(active.x, 48, 312)
        const markerY = bottom - active.height - 16 >= 106 ? bottom - active.height - 16 : bottom + 12
        const sampleWind = () => scene.ctx.getImageData(sceneX(markerX - 43), sceneY(markerY - 9), Math.round(86 * sx), Math.round(18 * sy)).data
        active.flight = { ...original, wind: 0 }
        paint()
        const calm = sampleWind()
        active.flight = { ...original, wind: 19 }
        paint()
        const gust = sampleWind()
        active.flight = original
        paint()
        let contrastingPixels = 0
        for (let i = 0; i < calm.length; i += 4) {
          const change = Math.abs(calm[i] - gust[i]) + Math.abs(calm[i + 1] - gust[i + 1]) + Math.abs(calm[i + 2] - gust[i + 2])
          if (change >= 160) contrastingPixels++
        }
        // The cache is private to the renderer. Inspect its retained backing stores in the audit.
        const skies = Reflect.get(scene, 'skies') as Map<unknown, HTMLCanvasElement>
        return { score: game.score, label: view.hud.querySelector('#hud-zone')!.textContent,
          colors: colors.size, stablePixel: skyPixel(), frameCosts, intervals, blockError, contrastingPixels,
          caches: skies.size, cacheBytes: [...skies.values()].reduce((bytes, sky) => bytes + sky.width * sky.height * 4, 0) }
      },
    }
  })
  await page.context().setOffline(true)
  await client.send('HeapProfiler.collectGarbage')
  const startHeap = (await client.send('Runtime.getHeapUsage')).usedSize
  const read = (score: number) => harness.evaluate(({ runTo }, target) => runTo(target), score)
  const measurements = []
  const signatures = new Set<string>()
  for (const [index, artwork] of SCENERY.entries()) {
    const sample = await read(index * 10)
    expect(sample).toMatchObject({ score: index * 10, label: artwork.label, blockError: 0 })
    expect(sample.contrastingPixels).toBeGreaterThan(40)
    expect(sample.caches).toBeLessThanOrEqual(2)
    if (index > 0) expect(sample.colors).toBeGreaterThan(3)
    signatures.add(sample.stablePixel)
    measurements.push(sample)
    if (process.env.DROP_SCENERY_CONTACT_SHEET) {
      await page.screenshot({ path: info.outputPath(`${String(index).padStart(2, '0')}-${artwork.key}.png`), scale: 'css' })
    }
  }
  expect(signatures.size).toBe(SCENERY.length)
  const final = await read(215)
  expect(final).toMatchObject({ score: 215, label: 'COSMOS' })
  await expect(page.locator('.test-banner')).toBeVisible()
  await client.send('HeapProfiler.collectGarbage')
  const endHeap = (await client.send('Runtime.getHeapUsage')).usedSize
  const percentile = (samples: number[], quantile: number) => Number(samples.sort((a, b) => a - b)[Math.ceil(samples.length * quantile) - 1].toFixed(2))
  const underLoad = measurements.slice(1)
  const report = {
    engine: await page.context().browser()?.version(), profile: 'Pixel 7 desktop Chromium emulation',
    reached: final.score, landscapes: measurements.length, visualTransitions: underLoad.length,
    canvasWorkP95Ms: percentile(underLoad.flatMap(row => row.frameCosts), .95),
    animationFrameP95Ms: percentile(underLoad.flatMap(row => row.intervals), .95),
    coldFrameMaxMs: Number(Math.max(...underLoad.map(row => row.frameCosts[1])).toFixed(2)),
    maximumCachedBackdropBytes: Math.max(...measurements.map(row => row.cacheBytes)),
    heapDeltaAfterGcBytes: endHeap - startHeap,
    minimumHighContrastWindPixels: Math.min(...measurements.map(row => row.contrastingPixels)),
  }
  await info.attach('scenery-audit', { body: JSON.stringify(report, null, 2), contentType: 'application/json' })
  console.log(JSON.stringify(report))
})
