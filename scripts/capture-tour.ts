import { spawnSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium, devices } from '@playwright/test'
import { ZONES } from '../src/engine/rules'
import { playTour } from '../tests/e2e/tour'

const output = resolve(process.env.DROP_CAPTURE_DIR ?? 'work/gameplay-v2/mobile')
const temp = resolve(output, 'intermediate')
const url = process.env.DROP_TEST_URL ?? 'http://localhost:3000'
const width = 412
const height = 840
await mkdir(temp, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.DROP_CHROMIUM })
const context = await browser.newContext({
  ...devices['Pixel 7'], viewport: { width, height }, recordVideo: { dir: temp, size: { width, height } },
})
const stamps: { zone: number; at: number; shot: string }[] = []
let source: string
try {
  const start = performance.now()
  const page = await context.newPage()
  const video = page.video()!
  await playTour(page, url, async model => {
    const zone = model.zone
    const n = model.score + 1
    if (ZONES[zone].start === n) {
      const at = (performance.now() - start) / 1000
      const shot = `environment-${zone}.png`
      await page.screenshot({ path: resolve(output, shot), scale: 'css' })
      stamps.push({ zone, at, shot })
      console.log(`${ZONES[zone].label} via touch, block ${n}, ${at.toFixed(1)}s`)
    }
    const flight = model.active?.flight
    if (flight && zone > 1 && n <= ZONES[zone].start + 12 && (zone === 2 ? flight.wind : flight.weight !== 'normal')) {
      await page.screenshot({ path: resolve(output, `environment-detail-${zone}.png`), scale: 'css' })
    }
  })
  await page.screenshot({ path: resolve(output, 'galaxy-result.png'), scale: 'css' })
  await page.waitForTimeout(1800)
  await context.close()
  source = await video.path()
} finally { await browser.close() }

function encode(destination: string, options: string[] = []) {
  const ffmpeg = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...options.slice(0, 2), '-i', source,
    ...options.slice(2), '-vf', 'fps=30', '-threads', '2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', resolve(output, destination)], { stdio: 'inherit' })
  if (ffmpeg.status !== 0) throw new Error(`Could not encode ${destination}`, { cause: ffmpeg.error })
}
encode('touch-tour.mp4')
for (let index = 0; index < stamps.length; index++) {
  const start = Math.max(0, stamps[index].at - .8)
  const next = stamps[index + 1]?.at ?? Infinity
  const duration = Math.min(12, next - start)
  encode(`environment-${index}.mp4`, ['-ss', String(start), '-t', String(duration)])
}
await writeFile(resolve(output, 'touch-tour.json'), JSON.stringify({ url, browser: 'Chromium Pixel 7 emulation', width, height,
  blocks: 104, method: 'Continuous real CDP touch input with a seeded reference model; video segments taken from the single recording.', stamps }, null, 2))
