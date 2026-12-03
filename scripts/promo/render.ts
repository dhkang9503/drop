import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium, type Browser } from 'playwright'
import { createServer } from 'vite'
import { playBot, type Bot } from '../../src/bots/bots'
import { CAMERA_MS, FAILURE_RESOLVE_MS, RESULT_CAMERA_MS } from '../../src/engine/game'
import { seedFrom } from '../../src/engine/random'
import { CRITICAL_MS, WARN_MS } from '../../src/engine/pressure'
import { stageFor } from '../../src/engine/journey'
import { zoneFor } from '../../src/engine/rules'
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
  { id: 'wind-edge', bot: 'edge', count: 59, finish: false, focus: 50, minWind: 20, seconds: 17, title: 'Against the wind',
    ko: '강한 바람 속 아슬아슬한 착지', en: 'Close calls against strong wind' },
  { id: 'special-combo', bot: 'perfect', count: 56, finish: false, focus: 46, requireSpecial: true, seconds: 17, title: 'Perfect combo',
    ko: '특수 블록과 연속 PERFECT 콤보', en: 'Special blocks and a Perfect combo' },
  { id: 'record-miss', bot: 'perfect', count: 33, finish: true, focus: 25, best: 34, seconds: 18, title: 'One below the record',
    ko: '최고 기록 직전의 실패와 전체 탑', en: 'One short of the record and the full tower' },
  { id: 'perfect-streak', bot: 'perfect', count: 13, finish: false, seconds: 16, title: 'Perfect streak',
    ko: '연속 PERFECT와 착지 ASMR', en: 'Perfect streak and landing ASMR' },
  { id: 'edge-and-fall', bot: 'edge', count: 11, finish: true, seconds: 17, title: 'On the edge',
    ko: '아슬아슬한 착지, 그리고 한 번의 실패', en: 'Close calls and one missed landing' },
  { id: 'journey-orbit', journey: true, bot: 'perfect', count: 48, finish: false, seconds: 20, title: 'The journey to Milky Way',
    ko: '여정 · 지상에서 은하까지', en: 'Journey from Sunset to Milky Way' },
  { id: 'journey-aurora', journey: true, bot: 'perfect', count: 32, finish: false, focus: 25, requireSpecial: true, seconds: 16, title: 'Under the aurora',
    ko: '오로라 아래에서 블록 쌓기', en: 'Stacking blocks under the aurora' },
  { id: 'journey-earth', journey: true, bot: 'perfect', count: 40, finish: false, focus: 33, seconds: 16, title: 'Above the pale blue dot',
    ko: '푸른 지구가 보이는 우주', en: 'Stacking above the pale blue dot' },
  { id: 'journey-gallery', journey: false, gallery: true, bot: 'sculpt', count: 48, finish: true, focus: 35, seconds: 17,
    title: 'A tower worth keeping', ko: '굽이치는 탑을 갤러리에', en: 'A winding tower for the gallery' },
  { id: 'journey-unlock', journey: true, bot: 'perfect', count: 8, finish: false, seconds: 14, title: 'Discover Sunset',
    ko: '연속 PERFECT로 첫 풍경 발견', en: 'A Perfect streak unlocks the Sunset postcard' },
  { id: 'pressure-edge', pressure: 'edge', bot: 'edge', journey: true, count: 7, finish: false, seconds: 17,
    title: 'One moment left', ko: '빛이 사라지기 직전 아슬아슬한 착지', en: 'A close landing just before time runs out' },
  { id: 'pressure-perfect', pressure: 'combo', bot: 'perfect', journey: true, count: 13, finish: false, seconds: 16,
    title: 'Perfect earns time', ko: '연속 PERFECT로 조준 시간 확보', en: 'Perfect streak earns more aiming time' },
  { id: 'pressure-wind', pressure: 'wind', bot: 'edge', journey: true, count: 45, finish: false, focus: 33, minWind: 14,
    seconds: 19, title: 'Wind before the deadline', ko: '우주와 은하의 바람 속 타임 프레셔', en: 'Wind and time pressure above Earth and in the galaxy' },
  { id: 'clarity-wind', pressure: 'wind', bot: 'edge', journey: true, count: 45, finish: false, focus: 33, minWind: 14,
    seconds: 19, title: 'Follow the wind', ko: '바람을 읽고 제한 시간 안에 착지', en: 'Read the wind and land before the deadline' },
  { id: 'clarity-asmr', pressure: 'combo', bot: 'perfect', journey: true, count: 13, finish: false, seconds: 17,
    title: 'A quiet perfect streak', ko: '잔잔한 피아노와 연속 PERFECT', en: 'Quiet piano and a Perfect streak' },
  { id: 'clarity-journey', pressure: 'combo', bot: 'perfect', journey: true, count: 48, finish: false, seconds: 20,
    title: 'Six skies, one journey', ko: '지상에서 은하까지 이어지는 여정', en: 'Journey through six skies from Sunset to Milky Way' },
] satisfies readonly Preset[]
type Preset = {
  id: string; bot: Bot; count: number; finish: boolean; seconds: number; title: string; ko: string; en: string;
  pressure?: 'edge' | 'combo' | 'wind'; focus?: number; minWind?: number; requireSpecial?: boolean; best?: number; journey?: boolean; gallery?: boolean;
}
type Anchor = { game: number; video: number }
type CaptureWindow = typeof window & { capture: Capture }

function timeline(preset: Preset, replay: Replay, lastAt: number): Anchor[] {
  const total = (preset.seconds - OUTRO) * 1000
  const final = lastAt + (replay.result.failed ? FAILURE_RESOLVE_MS + RESULT_CAMERA_MS : CAMERA_MS)
  if (preset.pressure === 'wind') return [
    { game: 0, video: 0 },
    { game: replay.drops[31].at + 1500, video: 3000 },
    { game: replay.drops[39].at + 1500, video: 9700 },
    { game: final + 620, video: total },
  ]
  if (preset.id === 'journey-orbit' || preset.id === 'clarity-journey') {
    return [
      { game: 0, video: 0 },
      ...[7, 15, 23, 31, 39, 47].map((drop, index) =>
        ({ game: replay.drops[drop].at, video: 1600 + index * 2940 })),
      { game: final + 950, video: total - 680 },
      { game: final + 1400, video: total },
    ]
  }
  if (preset.id === 'journey-unlock') return [
    { game: 0, video: 0 },
    { game: lastAt, video: total - 1600 },
    { game: final + 1190, video: total },
  ]
  if (preset.id === 'orbit') {
    return [
      { game: 0, video: 0 },
      { game: replay.drops[9].at, video: 1500 },
      { game: replay.drops[24].at, video: 3400 },
      { game: replay.drops[44].at, video: 6000 },
      { game: replay.drops[69].at, video: 8500 },
      { game: replay.drops[99].at, video: 12300 },
      { game: lastAt, video: total - 2100 },
      { game: final, video: total - 1000 },
      { game: final + 1, video: total },
    ]
  }
  const lead: Anchor[] = [{ game: 0, video: 0 }]
  if (preset.focus) lead.push({ game: replay.drops[preset.focus - 1].at, video: 3500 })
  if (preset.finish) return [
    ...lead,
    { game: lastAt, video: total - 2900 },
    { game: final, video: total - 1600 },
    { game: final + 1, video: total },
  ]
  return [...lead, { game: final + (preset.journey ? 1180 : 750), video: total }]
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
  const candidates = Array.from({ length: 32 }, (_, i) => playBot({
    seed: seedFrom(`promo-v2/${preset.id}/${i}`), bot: preset.bot, limit: preset.count,
    pressure: preset.pressure ? 'standard' : undefined,
    plan: preset.pressure ? (game, aim) => {
      const limit = game.aimTimer!.limit
      const think = preset.pressure === 'edge' ? limit - 160
        : preset.pressure === 'wind' && game.zone >= 4 ? limit - 290
        : 890
      return { aim, think, wait: Math.max(0, think - 490) }
    } : undefined,
    best: preset.best, journey: preset.journey, failAt: preset.finish ? preset.count : undefined, record: true,
  }))
  const focus = preset.focus ?? 1
  const windInFocus = (events: typeof candidates[number]['events']) =>
    Math.max(0, ...events.filter(e => e.block.n >= focus && e.near).map(e => Math.abs(e.block.flight?.wind ?? 0)))
  const qualified = candidates.filter(candidate => candidate.game.score === preset.count &&
    (candidate.game.landing?.grade === 'FAIL') === preset.finish &&
    (!preset.minWind || windInFocus(candidate.events) >= preset.minWind) &&
    (preset.pressure !== 'edge' || candidate.events.filter(e => e.near && (e.timing?.remaining ?? Infinity) < 250).length >= 3) &&
    (!preset.requireSpecial || candidate.events.some(e => e.block.n >= focus && e.block.flight?.weight !== 'normal')))
  const selected = qualified.sort((a, b) => preset.minWind
    ? windInFocus(b.events) - windInFocus(a.events) : b.game.maxStreak - a.game.maxStreak)[0]
  if (!selected?.replay) throw new Error(`No qualified replay for ${preset.id}`)
  const { replay, events } = selected
  const anchors = timeline(preset, replay, events.at(-1)!.at)
  const cues: Parameters<Capture['audio']>[0] = [{ time: 0, zone: 0 }]
  let lastLandingCue = -1
  let lastWindCue = -1
  let audioZone = 0
  for (const event of events) {
    const time = interpolate(anchors, event.at, 'game', 'video') / 1000
    const flight = event.block.flight
    const dropAt = event.at - (flight?.duration ?? 550)
    const aimAt = event.timing?.aimAt ?? Math.max(0, dropAt - 150)
    const windAt = interpolate(anchors, aimAt, 'game', 'video') / 1000
    const zone = (preset.journey ? stageFor : zoneFor)(event.block.n)
    if (zone !== audioZone) { cues.push({ time: windAt, zone }); audioZone = zone }
    if (flight?.wind && windAt - lastWindCue > .22) { cues.push({ time: windAt, wind: flight }); lastWindCue = windAt }
    if (event.timing && event.timing.remaining !== null && event.block.flight) {
      const expiry = dropAt + event.timing.remaining
      for (const [band, margin] of [[1, WARN_MS], [2, CRITICAL_MS]] as const) {
        const warningAt = expiry - margin
        if (warningAt >= event.timing.aimAt && warningAt < dropAt) {
          cues.push({ time: interpolate(anchors, warningAt, 'game', 'video') / 1000, warning: band })
        }
      }
    }
    if (time - lastLandingCue > .13 || event.grade === 'FAIL') {
      lastLandingCue = time
      cues.push({ time, grade: event.grade, streak: event.streak, zoneUp: event.zoneUp, newRecord: event.newRecord, weight: event.block.flight?.weight,
        stars: preset.journey && event.block.n % 8 === 0 ? 3 : undefined })
    }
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
      '-af', 'volume=4dB', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-shortest', destination],
    { stdio: ['pipe', 'inherit', 'inherit'] })
    const done = new Promise<void>((res, rej) => {
      ffmpeg.once('error', rej)
      ffmpeg.once('close', code => code === 0 ? res() : rej(new Error(`ffmpeg exit ${code}`)))
      ffmpeg.stdin.on('error', rej)
    })
    void done.catch(() => undefined)
    try {
      const end = preset.seconds - OUTRO
      let gallery = false
      for (let n = 0; n < preset.seconds * FPS; n++) {
        const time = n / FPS
        const ms = interpolate(anchors, Math.min(end, time) * 1000, 'video', 'game')
        await page.evaluate(({ ms, outro }) => (window as CaptureWindow).capture.frame(ms, outro), {
          ms, outro: (time - end + 1 / FPS) / OUTRO,
        })
        if (preset.gallery && !gallery && time > end - 1.15) {
          await page.evaluate(() => (window as CaptureWindow).capture.gallery())
          gallery = true
        }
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
      strongestCloseCallWind: windInFocus(events), ruleVersion: replay.version,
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
const selected = presets.filter(preset => wanted.length ? wanted.includes(preset.id) : preset.id.startsWith('clarity-'))
if (!selected.length || wanted.some(id => !presets.find(p => p.id === id))) throw new Error(`Unknown promo clip. Use ${presets.map(p => p.id).join(', ')}`)
const server = await createServer({ server: { host: '127.0.0.1', port: 4175, strictPort: true } })
await server.listen()
try {
  const browser = await chromium.launch({ executablePath: process.env.DROP_CHROMIUM })
  try {
    for (const preset of selected) await render(browser, 'http://127.0.0.1:4175', preset)
  } finally { await browser.close() }
} finally { await server.close() }
