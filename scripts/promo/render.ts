import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium, type Browser } from 'playwright'
import { createServer } from 'vite'
import { playBot, type Bot } from '../../src/bots/bots'
import { CAMERA_MS, FAILURE_RESOLVE_MS, RESULT_CAMERA_MS } from '../../src/engine/game'
import { seedFrom } from '../../src/engine/random'
import { type Replay } from '../../src/replay/replay'
import type { Capture } from './player'

const FPS = 30
const WIDTH = 1080
const HEIGHT = 1920
const OUTRO = 1.5
const output = resolve(process.env.DROP_PROMO_DIR ?? 'work/promo')
const temp = resolve('work/promo-intermediate')
const presets = [
  { id: 'orbit', bot: 'perfect', count: 104, finish: true, seconds: 18, title: 'Into the galaxy',
    ko: '지상에서 은하까지', en: 'From the ground to the galaxy' },
  { id: 'perfect-streak', bot: 'perfect', count: 13, finish: false, seconds: 16, title: 'Perfect streak',
    ko: '연속 PERFECT와 착지 ASMR', en: 'Perfect streak and landing ASMR' },
  { id: 'edge-and-fall', bot: 'edge', count: 11, finish: true, seconds: 17, title: 'On the edge',
    ko: '아슬아슬한 착지, 그리고 한 번의 실패', en: 'Close calls and one missed landing' },
] as const
type Preset = typeof presets[number]
type Anchor = { game: number; video: number }
type CaptureWindow = typeof window & { capture: Capture }

function timeline(preset: Preset, replay: Replay, lastAt: number): Anchor[] {
  const total = (preset.seconds - OUTRO) * 1000
  const final = lastAt + (replay.result.failed ? FAILURE_RESOLVE_MS + RESULT_CAMERA_MS : CAMERA_MS)
  if (preset.id === 'orbit') {
    return [
      { game: 0, video: 0 },
      { game: replay.drops[64].at, video: 5300 },
      { game: replay.drops[92].at, video: 10100 },
      { game: lastAt, video: total - 2100 },
      { game: final, video: total - 1000 },
      { game: final + 1, video: total },
    ]
  }
  if (preset.finish) return [
    { game: 0, video: 0 },
    { game: lastAt, video: total - 2900 },
    { game: final, video: total - 1600 },
    { game: final + 1, video: total },
  ]
  return [{ game: 0, video: 0 }, { game: final + 750, video: total }]
}

function interpolate(anchors: Anchor[], value: number, from: keyof Anchor, to: keyof Anchor) {
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1]
    const b = anchors[i]
    if (value <= b[from]) return a[to] + (b[to] - a[to]) * (value - a[from]) / (b[from] - a[from])
  }
  return anchors.at(-1)![to]
}

async function render(browser: Browser, base: string, preset: Preset) {
  const candidates = Array.from({ length: 6 }, (_, i) => playBot({
    seed: seedFrom(`promo-v1/${preset.id}/${i}`), bot: preset.bot as Bot, limit: preset.count,
    failAt: preset.finish ? preset.count : undefined, record: true,
  }))
  // Prefer the required score/outcome, then the strongest run for the clip's theme.
  const qualified = candidates.filter(candidate => candidate.game.score === preset.count &&
    (candidate.game.landing?.grade === 'FAIL') === preset.finish)
  const selected = qualified.sort((a, b) => preset.bot === 'edge'
    ? b.events.filter(e => e.near).length - a.events.filter(e => e.near).length
    : b.game.maxStreak - a.game.maxStreak)[0]
  if (!selected?.replay) throw new Error(`No qualified replay for ${preset.id}`)
  const { replay, events } = selected
  const anchors = timeline(preset, replay, events.at(-1)!.at)
  const cues: Parameters<Capture['audio']>[0] = []
  for (const event of events) {
    const time = interpolate(anchors, event.at, 'game', 'video') / 1000
    if (time - (cues.at(-1)?.time ?? -1) > .13 || event.grade === 'FAIL') cues.push({ time, grade: event.grade, streak: event.streak })
  }

  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 })
  const wav = resolve(temp, `${preset.id}.wav`)
  const destination = resolve(output, `${preset.id}.mp4`)
  try {
    await page.goto(`${base}/scripts/promo/player.html`)
    await page.waitForFunction(() => Boolean((window as CaptureWindow).capture))
    await page.evaluate(({ replay, title }) => (window as CaptureWindow).capture.start(replay, title), { replay, title: preset.title })
    const audio = await page.evaluate(({ cues, seconds }) => (window as CaptureWindow).capture.audio(cues, seconds),
      { cues, seconds: preset.seconds })
    await writeFile(wav, Buffer.from(audio, 'base64'))

    const ffmpeg = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe',
      '-framerate', String(FPS), '-vcodec', 'mjpeg', '-i', 'pipe:0', '-i', wav, '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-threads', '2', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-shortest', destination],
    { stdio: ['pipe', 'inherit', 'inherit'] })
    const done = new Promise<void>((res, rej) => {
      ffmpeg.once('error', rej)
      ffmpeg.once('close', code => code === 0 ? res() : rej(new Error(`ffmpeg exit ${code}`)))
      ffmpeg.stdin.on('error', rej)
    })
    void done.catch(() => undefined)
    try {
      const end = preset.seconds - OUTRO
      for (let n = 0; n < preset.seconds * FPS; n++) {
        const time = n / FPS
        const ms = interpolate(anchors, Math.min(end, time) * 1000, 'video', 'game')
        await page.evaluate(({ ms, outro }) => (window as CaptureWindow).capture.frame(ms, outro), {
          ms, outro: (time - end + 1 / FPS) / OUTRO,
        })
        const image = await page.screenshot({ type: 'jpeg', quality: 90, animations: 'disabled' })
        if (!ffmpeg.stdin.write(image)) await Promise.race([once(ffmpeg.stdin, 'drain'), done])
        if (n % (3 * FPS) === 0) console.log(`${preset.id} ${n}/${preset.seconds * FPS}`)
      }
      ffmpeg.stdin.end()
      await done
    } catch (error) {
      ffmpeg.stdin.destroy()
      ffmpeg.kill()
      await done.catch(() => undefined)
      throw error
    }
    const entries = {
      video: `${preset.id}.mp4`, autoplay: true, score: replay.result.score, maxStreak: replay.result.maxStreak,
      ko: { title: `DROP · ${preset.ko}`, description: `DROP 웹 프로토타입의 자동 플레이 리플레이. ${replay.result.score}개를 쌓았습니다.`,
        tags: ['DROP', '블록쌓기', '모바일게임', '자동플레이', 'ASMR'] },
      en: { title: `DROP · ${preset.en}`, description: `An autoplay replay of the DROP web prototype. The bot stacked ${replay.result.score} blocks.`,
        tags: ['DROP', 'BlockStacking', 'MobileGame', 'Autoplay', 'ASMR'] },
    }
    await writeFile(resolve(output, `${preset.id}.json`), JSON.stringify(entries, null, 2))
    await writeFile(resolve(output, `${preset.id}.replay.json`), JSON.stringify(replay))
    console.log(`Rendered ${destination}`)
  } finally { await page.close() }
}

await Promise.all([mkdir(output, { recursive: true }), mkdir(temp, { recursive: true })])
const wanted = process.argv.slice(2)
const selected = presets.filter(preset => !wanted.length || wanted.includes(preset.id))
if (!selected.length || wanted.some(id => !presets.find(p => p.id === id))) throw new Error('Use orbit, perfect-streak, or edge-and-fall')
const server = await createServer({ server: { host: '127.0.0.1', port: 4175, strictPort: true } })
await server.listen()
try {
  const browser = await chromium.launch({ executablePath: process.env.DROP_CHROMIUM })
  try {
    for (const preset of selected) await render(browser, 'http://127.0.0.1:4175', preset)
  } finally { await browser.close() }
} finally { await server.close() }
