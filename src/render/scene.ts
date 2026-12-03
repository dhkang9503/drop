import { FAILURE_RESOLVE_MS, Game, RESULT_CAMERA_MS, type Landing } from '../engine/game'
import { randomAt } from '../engine/random'
import { type Block, HEIGHT, WIDTH, clamp, comboMilestone, fallDistance, overlapWidth, topOf } from '../engine/rules'
import { paintBackground } from './background'
import { material, smooth, themeAt } from './palette'

const BASELINE = 500
const RESULT_FLOOR = 447
const RESULT_TOP = 112
const CENTER = WIDTH / 2
const PARTICLE_SEED = 759314

const previewTower = new Game()
previewTower.start({ seed: 707, mode: 'normal' })
for (const x of [179, 167, 157, 168, 159, 174, 167, 153, 162]) {
  previewTower.aimBy(x - previewTower.active!.x)
  previewTower.drop()
  previewTower.tick(1000)
}

export class Scene {
  readonly ctx: CanvasRenderingContext2D
  scale = 1
  private ratio = 1
  private cachedTheme = -1
  private readonly background = document.createElement('canvas')
  private readonly backgroundCtx = this.background.getContext('2d', { alpha: false })!
  private readonly grain = document.createElement('canvas')
  private grainPattern?: CanvasPattern
  private lastTime = 0
  private cameraHeight = 0
  private zoom = 1
  private baseline = BASELINE
  private reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!
    this.makeGrain()
  }

  resize(scale: number, deviceRatio = window.devicePixelRatio) {
    const ratio = Math.min(3, Math.max(.5, scale * deviceRatio))
    this.scale = scale
    if (this.canvas.width === Math.round(WIDTH * ratio) && this.canvas.height === Math.round(HEIGHT * ratio)) return
    this.ratio = ratio
    this.canvas.width = this.background.width = Math.round(WIDTH * ratio)
    this.canvas.height = this.background.height = Math.round(HEIGHT * ratio)
    this.backgroundCtx.setTransform(ratio, 0, 0, ratio, 0, 0)
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    this.grainPattern = this.ctx.createPattern(this.grain, 'repeat') ?? undefined
    this.cachedTheme = -1
  }

  draw(game: Game, home = false) {
    this.lastTime = game.time
    const phase = game.scenePhase
    const resolving = phase === 'RESOLVING' && game.landing?.grade !== 'FAIL'
    const progress = resolving ? smooth(game.phaseTime / game.cameraMs) : 1
    const score = home ? 0 : game.score - 1 + progress
    this.drawBackground(Math.max(0, score))
    const viewport = this.canvas.parentElement?.parentElement
    if (viewport?.classList.contains('viewport')) {
      const theme = themeAt(Math.max(0, score))
      viewport.style.setProperty('--sky-edge', theme.high)
      viewport.style.setProperty('--ground-edge', home || phase === 'RESULT' ? '#231e32' : score <= 12 ? '#443c5a' : theme.low)
    }

    this.zoom = 1
    this.baseline = BASELINE
    this.cameraHeight = game.height - (resolving ? (game.top?.height ?? 0) * (1 - progress) : 0)
    if (home) {
      this.baseline = 447
      this.zoom = .91
      this.cameraHeight = 0
      this.platform(.78)
      this.tower(previewTower.tower)
      return
    }

    if (phase === 'GAME_OVER_ANIMATION' || phase === 'RESULT') {
      const t = phase === 'RESULT' ? 1 : smooth(game.phaseTime / RESULT_CAMERA_MS)
      const fit = Math.min(1, (RESULT_FLOOR - RESULT_TOP) / Math.max(1, game.height))
      this.zoom = 1 + (fit - 1) * t
      const startFloor = BASELINE + game.height
      this.baseline = startFloor + (RESULT_FLOOR - startFloor) * t
      this.cameraHeight = 0
    }
    const land = game.landing
    const impact = land && land.grade !== 'FAIL' && phase !== 'RESULT' ? game.time - land.at : Infinity
    const wind = game.active?.flight?.wind ?? 0
    if (wind && !this.reduceMotion) this.windParticles(wind)
    if (impact < 95 && !this.reduceMotion) {
      this.baseline += Math.sin(impact / 12) * (1 - impact / 95) * (land?.grade === 'PERFECT' ? 2.4 : 1.5)
    }
    this.platform(1)
    this.tower(game.tower, this.reduceMotion ? undefined : land, impact)
    if (game.active) this.block(game.active)
    if (game.landing?.grade === 'FAIL' && phase !== 'RESULT') {
      const t = phase === 'RESOLVING' ? game.phaseTime : game.phaseTime + FAILURE_RESOLVE_MS
      this.failedBlock(game, game.landing, t)
    } else if (game.landing && phase !== 'RESULT') this.effects(game.landing)
  }

  private drawBackground(score: number) {
    const bucket = Math.round(score * 24) / 24
    if (this.cachedTheme !== bucket) {
      paintBackground(this.backgroundCtx, bucket)
      if (this.grainPattern) {
        // Grain is cached with the sky, so the particle layer never affects input latency.
        const pattern = this.backgroundCtx.createPattern(this.grain, 'repeat')
        if (pattern) {
          this.backgroundCtx.fillStyle = pattern
          this.backgroundCtx.fillRect(0, 0, WIDTH, HEIGHT)
        }
      }
      this.cachedTheme = bucket
    }
    this.ctx.drawImage(this.background, 0, 0, WIDTH, HEIGHT)
  }

  private windParticles(wind: number) {
    const c = this.ctx
    const direction = Math.sign(wind)
    const speed = 13 + Math.abs(wind) * 2.3
    c.strokeStyle = '#fff0ca'
    c.lineWidth = .85
    for (let i = 0; i < 12; i++) {
      const base = randomAt(PARTICLE_SEED, i + 510) * (WIDTH + 32)
      const x = ((base + this.lastTime / 1000 * speed * direction) % (WIDTH + 32) + WIDTH + 32) % (WIDTH + 32) - 16
      const y = 145 + randomAt(PARTICLE_SEED + 5, i + 510) * 344
      c.globalAlpha = .11 + Math.abs(wind) / 360
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x - direction * (4 + Math.abs(wind) / 3), y + .7)
      c.stroke()
    }
    c.globalAlpha = 1
  }

  private makeGrain() {
    const size = 128
    this.grain.width = this.grain.height = size
    const c = this.grain.getContext('2d')!
    const image = c.createImageData(size, size)
    for (let i = 0; i < size * size; i++) {
      const random = randomAt(PARTICLE_SEED, i)
      const shade = random > .55 ? 255 : 0
      image.data.set([shade, shade, shade, Math.round(random * 7)], i * 4)
    }
    c.putImageData(image, 0, 0)
  }

  private x(x: number) { return CENTER + (x - CENTER) * this.zoom }
  private y(y: number) { return this.baseline - (y - this.cameraHeight) * this.zoom }

  private platform(alpha: number) {
    const c = this.ctx
    const y = this.y(0)
    if (y > HEIGHT + 22) return
    const x = this.x(0)
    const w = WIDTH * this.zoom
    c.globalAlpha = alpha
    c.fillStyle = '#51415e'
    c.fillRect(x, y, w, 8 * this.zoom)
    c.fillStyle = '#b990a1'
    c.fillRect(x, y, w, Math.max(.55, this.zoom))
    c.globalAlpha = 1
  }

  private tower(tower: Block[], landing?: Landing, impact = Infinity) {
    // The tower is ordered by bottom height. Skip all blocks below the viewport.
    let low = 0
    let high = tower.length
    while (low < high) {
      const i = (low + high) >>> 1
      if (this.y(topOf(tower[i])) > HEIGHT) low = i + 1
      else high = i
    }

    const lod = Math.max(1, Math.floor(1.5 / (18 * this.zoom * this.ratio)))
    for (let i = low; i < tower.length; i += lod) {
      const block = tower[i]
      if (this.y(block.bottom) < -2) break
      if (lod === 1) {
        if (block === landing?.block && impact < (landing.near ? 225 : 130)) {
          const duration = landing.near ? 225 : 130
          const t = impact / duration
          const bounce = Math.sin(Math.PI * t) * (1 - t) * 2
          const angle = landing.near ? Math.sin(impact / 19) * (1 - t) * .045 : 0
          this.block({ ...block, bottom: block.bottom + bounce }, angle)
        } else this.block(block)
      }
      else {
        const end = tower[Math.min(tower.length - 1, i + lod - 1)]
        const y = this.y(topOf(end))
        this.ctx.fillStyle = material(block.n).face
        this.ctx.fillRect(this.x(block.x) - block.width * this.zoom / 2, y,
          Math.max(.8, block.width * this.zoom), this.y(block.bottom) - y)
      }
    }
  }

  private block(block: Block, angle = 0) {
    const c = this.ctx
    const w = block.width * this.zoom
    const h = block.height * this.zoom
    const center = this.x(block.x)
    const bottom = this.y(block.bottom)
    if (bottom - h > HEIGHT + 24 || bottom < -24) return
    const colors = material(block.n)
    if (angle) {
      c.save()
      c.translate(center, bottom - h / 2)
      c.rotate(angle)
    }
    const x = angle ? -w / 2 : center - w / 2
    const y = angle ? -h / 2 : bottom - h
    c.fillStyle = colors.face
    c.fillRect(x, y, w, h)
    if (h >= 4) {
      const bevel = Math.min(h * .3, w * .15)
      c.fillStyle = colors.lip
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + w, y)
      c.lineTo(x + w - bevel, y + h * .29)
      c.lineTo(x, y + h * .29)
      c.fill()
      c.fillStyle = colors.dark
      c.beginPath()
      c.moveTo(x + w, y)
      c.lineTo(x + w, y + h)
      c.lineTo(x + w - bevel, y + h)
      c.lineTo(x + w - bevel, y + h * .29)
      c.fill()
      c.fillStyle = colors.highlight
      c.fillRect(x, y, w, Math.min(1.2, h * .1))
      c.fillStyle = colors.dark
      c.fillRect(x, y + h - Math.min(1.3, h * .12), w, Math.min(1.3, h * .12))
      const weight = block.flight?.weight
      if (h >= 11 && w >= 18 && weight && weight !== 'normal') {
        const cx = x + (w - bevel) / 2
        const cy = y + h * .64
        const r = Math.min(4, h * .19, w * .17)
        c.save()
        c.globalAlpha *= .85
        c.strokeStyle = colors.highlight
        c.lineWidth = Math.min(1.25, this.zoom)
        c.beginPath()
        if (weight === 'heavy') {
          c.moveTo(cx - r, cy - r * .65)
          c.lineTo(cx, cy)
          c.lineTo(cx + r, cy - r * .65)
          c.moveTo(cx - r, cy + r * .05)
          c.lineTo(cx, cy + r * .7)
          c.lineTo(cx + r, cy + r * .05)
        } else {
          c.moveTo(cx - r, cy + r * .36)
          c.lineTo(cx, cy - r * .65)
          c.lineTo(cx + r, cy + r * .36)
        }
        c.stroke()
        c.restore()
      }
    }
    if (angle) c.restore()
  }

  private failedBlock(game: Game, fail: Landing, ms: number) {
    const c = this.ctx
    const failed = { ...fail.block }
    const side = failed.x >= (game.top?.x ?? CENTER) ? 1 : -1
    const t = ms / 1000
    const overlap = game.top ? fail.ratio * failed.width : 0
    const pushEnd = overlap > 0 ? .26 : 0
    const push = pushEnd ? clamp(t / pushEnd, 0, 1) : 1
    const clearance = Math.min(10, overlap)
    if (overlap > 0) failed.x += side * ((overlap + clearance) * smooth(push) + Math.max(0, t - pushEnd) * 110)
    const angle = overlap > 0 ? side * .32 * smooth(push) : 0
    const sin = Math.abs(Math.sin(angle))
    const cos = Math.cos(angle)
    const footprint = { ...failed, width: failed.width * cos + failed.height * sin }
    let surface = 0
    // Slide off the lip before descending, then stop or fade above lower ledges.
    for (let i = game.tower.length - 1; i >= 0; i--) {
      const block = game.tower[i]
      if (block.bottom > failed.bottom || overlapWidth(block, footprint) <= 0) continue
      surface = topOf(block)
      break
    }
    const lift = (failed.width * sin + failed.height * (cos - 1)) / 2
    failed.bottom = Math.max(surface + lift, failed.bottom - fallDistance(Math.max(0, ms - pushEnd * 1000)))
    c.globalAlpha = 1 - smooth((t - .42) / .45)
    this.block(failed, angle)
    c.globalAlpha = 1
  }

  private effects(landing: Landing) {
    const ms = this.lastTime - landing.at
    if (ms > 680) return
    const c = this.ctx
    const perfect = landing.grade === 'PERFECT'
    const milestone = comboMilestone(landing.streak)
    const burst = milestone || landing.zoneUp || landing.newRecord
    const x = this.x(landing.block.x)
    const y = this.y(landing.block.bottom)
    const elapsed = ms / 680
    const count = landing.streak >= 20 && milestone ? 30 : burst ? 22 : perfect ? 13 : landing.grade === 'GREAT' ? 9 : 5
    if (perfect || landing.zoneUp || landing.newRecord) {
      c.globalAlpha = (1 - elapsed) ** 2 * .65
      c.strokeStyle = '#fff4ce'
      c.lineWidth = burst ? 1.7 : 1.15
      c.beginPath()
      c.ellipse(x, y, Math.max(1, (26 + 97 * elapsed) * this.zoom), Math.max(1, (5 + 18 * elapsed) * this.zoom), 0, 0, Math.PI * 2)
      c.stroke()
      if (landing.newRecord || (milestone && landing.streak >= 10)) {
        c.globalAlpha *= .6
        c.beginPath()
        c.ellipse(x, y, (34 + 116 * elapsed) * this.zoom, (7 + 23 * elapsed) * this.zoom, 0, 0, Math.PI * 2)
        c.stroke()
      }
    }
    c.fillStyle = landing.near ? '#ffc584' : '#fff0d0'
    for (let i = 0; i < count; i++) {
      const index = i + landing.id * 31
      const a = randomAt(PARTICLE_SEED, index)
      const b = randomAt(PARTICLE_SEED + 18, index)
      const dx = (a - .5) * landing.block.width + (a - .5) * elapsed * 78
      const dy = -Math.sin(elapsed * Math.PI * .8) * (9 + b * 27)
      c.globalAlpha = (1 - elapsed) ** 2 * (.35 + b * .59)
      const size = .7 + b * (burst ? 2.6 : 1.45)
      c.fillRect(x + dx * this.zoom, y + dy * this.zoom, size, size)
    }
    c.globalAlpha = 1
  }
}

export function responsiveScene(scene: Scene, stage: HTMLElement) {
  const resize = () => {
    const root = stage.parentElement!
    const scale = Math.min(root.clientWidth / WIDTH, root.clientHeight / HEIGHT)
    stage.style.setProperty('--scale', String(scale))
    scene.resize(scale)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(stage.parentElement!)
  resize()
  return observer
}
