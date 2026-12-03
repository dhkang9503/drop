import { mkdir, writeFile } from 'node:fs/promises'
import { arch, cpus, platform } from 'node:os'
import { chromium, devices } from '@playwright/test'
import { heightFor, widthFor } from '../src/engine/rules'
import { TouchGame } from '../tests/e2e/touch'

type Measurements = { enabled: boolean; tracking: boolean; frames: number[]; input: number[] }
type MeasuredWindow = typeof window & { measured: Measurements }
const output = process.env.DROP_REPORT_DIR ?? 'work/reports'
const url = process.env.DROP_TEST_URL ?? 'http://localhost:3000'
const browser = await chromium.launch({ executablePath: process.env.DROP_CHROMIUM })
const versions = { browser: browser.version(), platform: platform(), architecture: arch(), cpu: cpus()[0]?.model }
const reports = []

const gestureCount = 44
const percentile = (sample: number[], n: number) => {
  const sorted = sample.slice().sort((a, b) => a - b)
  return Number(sorted[Math.ceil(sorted.length * n) - 1]?.toFixed(2))
}

try {
  for (const model of ['Pixel 7', 'iPhone SE'] as const) {
    const context = await browser.newContext(devices[model])
    await context.addInitScript(({ width, height }) => {
      const measured: Measurements = { enabled: false, tracking: false, frames: [], input: [] }
      Object.assign(window, { measured })
      let before = 0
      const raf = {
        sample(now: number) {
          if (measured.enabled && before) measured.frames.push(now - before)
          before = now
          requestAnimationFrame(raf.sample)
        },
      }
      requestAnimationFrame(raf.sample)
      let inputAt: number | undefined
      let lastX: number | undefined
      document.addEventListener('pointermove', event => {
        if (measured.tracking && event.target instanceof HTMLCanvasElement && event.target.classList.contains('scene')) {
          inputAt = event.timeStamp
        }
      }, true)
      const fillRect = CanvasRenderingContext2D.prototype.fillRect
      CanvasRenderingContext2D.prototype.fillRect = function (...args) {
        fillRect.apply(this, args)
        const [x, , w, h] = args
        if (!this.canvas.classList.contains('scene') || w !== width || h !== height || x === lastX) return
        lastX = x
        if (inputAt !== undefined) {
          measured.input.push(performance.now() - inputAt)
          inputAt = undefined
        }
      }
    }, { width: widthFor(1), height: heightFor(1) })
    const page = await context.newPage()
    try {
      await page.goto(url)
      await page.getByRole('button', { name: 'CLASSIC', exact: true }).tap()
      const game = await TouchGame.attach(page)
      const start = await game.stagePoint(160, 340)
      const delta = (await game.stagePoint(176, 340)).x - start.x
      await page.evaluate(() => { const m = (window as MeasuredWindow).measured; m.enabled = m.tracking = true })
      for (let i = 0; i < gestureCount; i++) {
        await game.event('touchStart', [start])
        await game.event('touchMove', [{ x: start.x + (i % 2 === 0 ? delta : -delta), y: start.y }])
        await page.waitForFunction(count => (window as MeasuredWindow).measured.input.length >= count, i + 1, { timeout: 2000 })
        await game.event('touchEnd')
      }
      await page.evaluate(() => { (window as MeasuredWindow).measured.tracking = false })
      for (let n = 1; n <= 13; n++) await game.place(n, 180)
      const values = await page.evaluate(() => {
        const m = (window as MeasuredWindow).measured
        m.enabled = false
        return m
      })
      if (values.input.length < gestureCount || values.frames.length < 400) throw new Error(`Too few samples for ${model}`)
      const fps = values.frames.length / (values.frames.reduce((sum, ms) => sum + ms, 0) / 1000)
      reports.push({ model, viewport: page.viewportSize(), dpr: devices[model].deviceScaleFactor,
        samples: values.input.length, inputCanvasP50Ms: percentile(values.input, .5), inputCanvasP95Ms: percentile(values.input, .95),
        rafSamples: values.frames.length, fps: Number(fps.toFixed(2)), frameP95Ms: percentile(values.frames, .95),
        frameOver33Ms: values.frames.filter(x => x > 33.4).length })
    } finally { await context.close() }
  }
} finally { await browser.close() }

await mkdir(output, { recursive: true })
const report = { environment: 'Headless desktop Chromium with mobile touch and viewport emulation',
  versions, url, measurement: 'Browser pointermove timeStamp to first changed-block Canvas fill; rAF intervals during 44 gestures and 13 drops. Canvas write is a software proxy for display latency.', reports }
await writeFile(`${output}/performance.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
