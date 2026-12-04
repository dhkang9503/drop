import { FAILURE_RESOLVE_MS, Game, RESULT_CAMERA_MS, type Landing } from '../engine/game'
import { randomAt } from '../engine/random'
import { type Block, HEIGHT, WIDTH, clamp, comboMilestone, fallDistance, overlapWidth, topOf } from '../engine/rules'
import { paintAurora, paintBackground, skyColors } from './background'
import { windPalette, windSignal } from './wind'
import { material, smooth } from './palette'

const BASELINE = 500
export const RESULT_FLOOR = 414
export const RESULT_TOP = 154
const CENTER = WIDTH / 2
const PARTICLE_SEED = 759314
export const JOURNEY_BLEND_MS = 900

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
  private readonly skies = new Map<number, HTMLCanvasElement>()
  private centerX = CENTER
  private lastTime = 0
  private cameraHeight = 0
  private zoom = 1
  private baseline = BASELINE
  reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!
  }

  resize(scale: number, deviceRatio = window.devicePixelRatio) {
    const ratio = Math.min(3, Math.max(.5, scale * deviceRatio))
    this.scale = scale
    if (this.canvas.width === Math.round(WIDTH * ratio) && this.canvas.height === Math.round(HEIGHT * ratio)) return
    this.ratio = ratio
    this.canvas.width = Math.round(WIDTH * ratio)
    this.canvas.height = Math.round(HEIGHT * ratio)
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  }

  draw(game: Game, home = false, demonstrationWorld?: number) {
    this.lastTime = game.time
    const phase = game.scenePhase
    const resolving = phase === 'RESOLVING' && game.landing?.grade !== 'FAIL'
    const progress = resolving && !this.reduceMotion ? smooth(game.phaseTime / game.cameraMs) : 1
    const world = home ? 0 : demonstrationWorld ?? game.zone
    const land = game.landing
    const award = game.lastStageClear
    const transition = !home && demonstrationWorld === undefined && !this.reduceMotion && award && !award.final
      && world === award.stage + 1 && phase !== 'RESULT'
    const previousWorld = transition ? award.stage : !game.isJourney && land?.zoneUp && resolving ? world - 1 : world
    const blend = transition ? smooth((game.time - award.at) / JOURNEY_BLEND_MS) : progress
    this.drawBackground(previousWorld, world, blend)
    const viewport = this.canvas.parentElement?.parentElement
    const edge = `${previousWorld}/${world}/${blend.toFixed(2)}/${home || phase === 'RESULT'}`
    if (viewport?.classList.contains('viewport') && viewport.dataset.edge !== edge) {
      viewport.dataset.edge = edge
      const color = (index: 0 | 2) => blend >= 1 || previousWorld === world ? skyColors[world][index]
        : `color-mix(in srgb, ${skyColors[world][index]} ${(blend * 100).toFixed(0)}%, ${skyColors[previousWorld][index]})`
      viewport.style.setProperty('--sky-edge', color(0))
      viewport.style.setProperty('--ground-edge', home || phase === 'RESULT' ? '#231e32' : color(2))
    }

    this.centerX = CENTER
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
      const t = phase === 'RESULT' || this.reduceMotion ? 1 : smooth(game.phaseTime / RESULT_CAMERA_MS)
      const fit = Math.min(1, (RESULT_FLOOR - RESULT_TOP) / Math.max(1, game.height))
      this.zoom = 1 + (fit - 1) * t
      const startFloor = BASELINE + game.height
      this.baseline = startFloor + (RESULT_FLOOR - startFloor) * t
      this.cameraHeight = 0
    }
    const impact = land && land.grade !== 'FAIL' && phase !== 'RESULT' ? game.time - land.at : Infinity
    if (game.active && phase === 'AIMING') this.windParticles(game.active, world)
    if (impact < 95 && !this.reduceMotion) {
      this.baseline += Math.sin(impact / 12) * (1 - impact / 95) * (land?.grade === 'PERFECT' ? 2.4 : 1.5)
    }
    this.platform(1)
    this.tower(game.tower, this.reduceMotion ? undefined : land, impact)
    if (game.active) this.block(game.active)
    if (game.landing?.grade === 'FAIL' && phase !== 'RESULT') {
      const t = phase === 'RESOLVING' ? game.phaseTime : game.phaseTime + FAILURE_RESOLVE_MS
      this.failedBlock(game, game.landing, t)
    } else if (game.landing && phase !== 'RESULT' && !this.reduceMotion) this.effects(game.landing)
  }

  drawTower(tower: Block[], world: number, detail?: number, top = 100, floor = 492) {
    this.drawBackground(world)
    this.centerX = CENTER
    const height = topOf(tower.at(-1))
    const fit = Math.min(1, (floor - top) / Math.max(1, height))
    this.zoom = detail === undefined ? fit : Math.max(fit, 1.35)
    this.cameraHeight = detail === undefined ? 0 : height * detail
    this.baseline = detail === undefined ? floor : (top + floor) / 2
    const c = this.ctx
    c.save()
    if (detail !== undefined) {
      const block = tower[Math.round(detail * (tower.length - 1))]
      this.centerX = clamp(block?.x ?? CENTER, CENTER / this.zoom, WIDTH - CENTER / this.zoom)
      c.beginPath()
      c.rect(0, top, WIDTH, floor - top)
      c.clip()
    }
    this.platform(1)
    this.tower(tower)
    c.restore()
  }

  private sky(world: number) {
    let sky = this.skies.get(world)
    if (!sky) {
      if (this.skies.size >= 2) this.skies.delete(this.skies.keys().next().value!)
      sky = document.createElement('canvas')
      sky.width = WIDTH * 1.5
      sky.height = HEIGHT * 1.5
      const context = sky.getContext('2d', { alpha: false })!
      context.scale(1.5, 1.5)
      paintBackground(context, world)
      this.skies.set(world, sky)
    }
    return sky
  }

  private drawBackground(from: number, to = from, blend = 1) {
    const c = this.ctx
    const time = this.reduceMotion ? 620 : this.lastTime
    if (from !== to && blend < 1) {
      c.drawImage(this.sky(from), 0, 0, WIDTH, HEIGHT)
      if (from === 3) paintAurora(c, time)
      c.globalAlpha = blend
    }
    if (blend > 0 || from === to) c.drawImage(this.sky(to), 0, 0, WIDTH, HEIGHT)
    c.globalAlpha = 1
    if (to === 3) paintAurora(c, time, from === to ? 1 : blend)
  }

  private windParticles(block: Block, world: number) {
    const c = this.ctx
    const signal = windSignal(block.flight)
    if (!signal) return
    const { direction, strength, speed, length, count } = signal
    const { face, edge, haze, alpha } = windPalette(world)
    const top = this.y(topOf(block))
    const clearHud = 106
    const y = top - 16 >= clearHud ? top - 16 : this.y(block.bottom) + 12
    const markerX = clamp(block.x, 48, WIDTH - 48)
    const bend = direction * 4
    c.save()
    c.lineCap = 'round'
    c.lineJoin = 'round'
    const end = markerX + direction * 19
    c.beginPath()
    c.moveTo(markerX - direction * 9, y + 2)
    c.quadraticCurveTo(markerX + bend, y - 4, end, y)
    c.moveTo(end - direction * 6, y - 5)
    c.lineTo(end, y)
    c.lineTo(end - direction * 6, y + 4)
    for (let i = 0; i < strength; i++) {
      const x = markerX - direction * (16 + i * 7)
      c.moveTo(x, y + 2)
      c.lineTo(x - direction * 3, y + 2)
    }
    c.strokeStyle = edge
    c.globalAlpha = .68
    c.lineWidth = 4.2
    c.stroke()
    c.strokeStyle = face
    c.globalAlpha = alpha
    c.lineWidth = 2.15
    c.stroke()
    const span = block.width + 96
    const travel = this.reduceMotion ? 0 : this.lastTime / 1000 * speed / span * direction
    const row = this.reduceMotion ? Math.ceil(count / 2) : count
    for (let i = 0; i < row; i++) {
      const offset = randomAt(PARTICLE_SEED, i + 510)
      const t = ((offset + travel) % 1 + 1) % 1
      const x = block.x + (t - .5) * span
      const h = top + 13 + (randomAt(PARTICLE_SEED + 5, i + 510) - .5) * 72
      const fade = Math.sin(t * Math.PI)
      if (x < 0 || x > WIDTH || h < clearHud || fade < .12) continue
      c.beginPath()
      c.moveTo(x - direction * length, h + 2)
      c.quadraticCurveTo(x - direction * length * .54, h - 3, x, h)
      c.strokeStyle = world < 3 ? edge : haze
      c.globalAlpha = fade * (world < 3 ? .33 : .21)
      c.lineWidth = 4.0
      c.stroke()
      c.strokeStyle = face
      c.globalAlpha = fade * alpha * (.58 + .09 * strength)
      c.lineWidth = 1.36
      c.stroke()
    }
    c.restore()
  }

  private x(x: number) { return CENTER + (x - this.centerX) * this.zoom }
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
    const weight = block.flight?.weight ?? 'normal'
    const colors = material(block.n, weight)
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
      if (h >= 7 && w >= 17 && weight !== 'normal') {
        c.save()
        c.beginPath()
        c.rect(x + .7, y + h * .3, w - bevel - 1, h * .63)
        c.clip()
        c.lineWidth = Math.min(1.1, this.zoom)
        c.strokeStyle = colors.highlight
        c.globalAlpha = weight === 'heavy' ? .37 : .8
        c.beginPath()
        for (let dx = -h; dx < w; dx += weight === 'heavy' ? 6 * this.zoom : 19 * this.zoom) {
          c.moveTo(x + dx, y + h)
          c.lineTo(x + dx + h * .83, y + h * .29)
          if (weight === 'light') {
            c.moveTo(x + dx + 3 * this.zoom, y + h)
            c.lineTo(x + dx + h * .83 + 3 * this.zoom, y + h * .29)
          }
        }
        c.stroke()
        if (weight === 'light') {
          c.fillStyle = colors.highlight
          c.fillRect(x, y + h * .57, w, Math.max(.55, this.zoom * .65))
        }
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
