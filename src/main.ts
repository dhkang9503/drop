import { Feedback } from './audio/sound'
import { Game, type ClassicMode } from './engine/game'
import { dailySeed, utcDay } from './engine/random'
import { PointerInput } from './input/pointer'
import { JOURNEY_BLEND_MS, RESULT_FLOOR, RESULT_TOP, Scene, responsiveScene } from './render/scene'
import { View, type Action } from './ui/view'
import { Library, download } from './ui/library'
import { Guide } from './ui/guide'
import { Playback, Recorder, migrateCheckpoint } from './replay/replay'
import { PRESSURE_RULES, PERFECT_BONUS, warningBand } from './engine/pressure'
import { stageFor } from './engine/journey'
import { zoneFor } from './engine/rules'
import { experimentFrom } from './storage/experiments'
import { LiveStore } from './storage/live'
import { Store } from './storage/store'
import { JourneyStore } from './storage/journey'
import { Usage } from './storage/usage'
import { registerOfflineUpdates } from './offline/updates'
import './ui/style.css'

function localDriver() {
  try { return window.localStorage } catch { return undefined }
}

let game = new Game(PRESSURE_RULES)
let recorder = new Recorder(game.session)
const driver = localDriver()
const experiment = experimentFrom(location.search)
const archive = new Store(driver)
const store = new Store(driver, utcDay, experiment)
const journey = new JourneyStore(driver, experiment)
const liveStore = new LiveStore(driver, experiment)
const usage = new Usage(navigator.webdriver ? 'automation' : 'person', driver, experiment)
const { settings } = store.profile
const feedback = new Feedback(settings, () => journey.music)
const view = new View(document.querySelector('#app')!, action, (kind, value) => {
  settings[kind] = value
  feedback.unlock()
  store.save()
})
const library = new Library(view.stage, journey, launchJourney)
const guide = new Guide(view.stage, feedback, driver)
const returning = archive.profile.plays > 0 || archive.legacy.best > 0 || store.profile.plays > 0 || journey.furthest > 0
view.guideNotice(guide.notice, returning)
const scene = new Scene(view.canvas)
responsiveScene(scene, view.stage)
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const range = view.stage.querySelector<HTMLInputElement>('#result-range')!
let since = performance.now()
let startedAt = 0
let first = true
let followedStage: number | undefined
let windHintUntil = 0
let previous = ''
let inspecting = false
let snapshotAt = -Infinity
let warnedBlock = 0
let warnedBand = 0
let ended = false
range.addEventListener('input', () => { previous = '' })
motion.addEventListener('change', () => { previous = '' })

const input = new PointerInput(view.canvas, {
  canAim: () => game.phase === 'AIMING' && !library.openNow,
  scale: () => scene.scale,
  sync: at => synchronize(Math.min(at, performance.now())),
  touch: () => { game.touchAim(); feedback.unlock() },
  move: dx => game.aimBy(dx),
  drop: () => game.drop(),
})

function synchronize(now: number) {
  const ms = Math.max(0, now - since)
  since = Math.max(now, since)
  if (game.phase !== 'HOME' && game.phase !== 'PAUSED' && game.phase !== 'RESULT') usage.elapsed(game.session.mode, ms)
  game.tick(ms)
}

function saveLive() {
  if (game.phase === 'HOME' || game.scenePhase === 'RESULT' || ended || game.cleared?.final) return
  liveStore.save({ ...recorder.capture(game), runOrigin: startedAt })
  snapshotAt = game.time
}

function endRun(outcome: 'failed' | 'cleared' | 'abandoned') {
  if (ended || game.phase === 'HOME') return
  ended = true
  usage.add({ kind: 'run-end', outcome, mode: game.session.mode, ms: Math.round(Math.max(0, game.time - startedAt)) })
}

function listen() {
  game.onAim = (x, at) => recorder.aim(x, at)
  game.onGate = (kind, at) => {
    recorder.gate(kind, at)
    if (kind === 'skip') return
    usage.add({ kind: 'choice', stage: game.stage, choice: kind })
    saveLive()
  }
  game.onStageStart = stage => { recordStage(stage); saveLive() }
  game.onDrop = (x, at, timing) => {
    input.reset()
    recorder.drop(x, at, timing)
    const stage = game.isJourney ? game.stage : undefined
    const data = { mode: game.session.mode, block: game.score + 1, stage }
    const ms = Math.round(at - (timing?.aimAt ?? at))
    usage.add({ kind: 'aim', ...data, ms })
    if (first && game.score === 0) usage.add({ kind: 'first', ...data, ms: Math.round(at - startedAt) })
    first = false
    if (store.profile.tutorial && game.session.mode !== 'daily') {
      store.profile.tutorial = false
      store.save()
    }
    saveLive()
  }
  game.onLanding = landing => {
    const replay = recorder.confirmed(game)
    if (landing.timing) {
      const { aimAt, automatic, bonus, remaining } = landing.timing
      const dropAt = game.time - (landing.block.flight?.duration ?? 0)
      const ms = Math.max(0, dropAt - aimAt)
      const zone = game.isJourney ? stageFor(landing.block.n) : zoneFor(landing.block.n)
      usage.add({ kind: 'land', zone, mode: game.session.mode, ms: Math.round(ms), automatic, grade: landing.grade,
        bonus, used: bonus && remaining !== null && remaining < PERFECT_BONUS })
    }
    if (game.isJourney) {
      if (game.cleared) {
        const { stage } = game.cleared
        journey.complete(game, replay)
        followedStage = stage + 1
        usage.add({ kind: 'stage-clear', stage })
      } else if (landing.grade === 'FAIL') {
        journey.recent = replay
        journey.save()
        usage.add({ kind: 'stage-fail', stage: game.stage })
      }
    } else store.confirmed(replay)
    if (landing.grade === 'FAIL' || game.cleared?.final) {
      endRun(landing.grade === 'FAIL' ? 'failed' : 'cleared')
      liveStore.clear()
    } else saveLive()
    feedback.play(landing.grade, landing.streak, { ...landing, nearRecord: game.nearRecord,
      stars: game.cleared?.stars, weight: landing.block.flight?.weight })
  }
}

function engage(restored = false, runOrigin = 0) {
  input.reset()
  guide.dismissNotice()
  view.guideNotice(false, returning)
  inspecting = false
  range.value = '61'
  startedAt = restored ? Math.min(game.time, Math.max(0, runOrigin)) : game.time
  first = !restored || Boolean(store.profile.tutorial && game.score === 0)
  followedStage = undefined
  windHintUntil = 0
  snapshotAt = -Infinity
  warnedBlock = 0
  warnedBand = 0
  ended = false
  previous = ''
  since = performance.now()
  listen()
  game.skipClear()
  feedback.unlock()
  saveLive()
}

function recordStage(stage: number) {
  usage.add({ kind: 'stage-start', stage })
  if (followedStage === stage) usage.stageFollowed(stage - 1)
  followedStage = undefined
}

function launchJourney(stage = journey.furthest, retry = false) {
  const restored = journey.restore(stage)
  const seed = experiment.seed ?? crypto.getRandomValues(new Uint32Array(1))[0]
  game = restored?.game ?? journey.start(seed, store.profile.tutorial && !retry)
  recorder = new Recorder(game.session, restored?.replay)
  engage()
  if (retry) usage.add({ kind: 'retry', stage: game.stage })
  recordStage(game.stage)
}

function continueGame() {
  const live = liveStore.restore()
  if (live) {
    game = live.game
    recorder = new Recorder(game.session, live.live.replay, live.live)
    engage(true, live.live.runOrigin)
    return
  }
  const previous = store.profile.checkpoint ?? (!experiment.lab ? archive.profile.checkpoint : undefined)
  if (!previous || previous.session.mode === 'journey') return
  try {
    const checkpoint = previous.version === game.rules.version ? previous : migrateCheckpoint(previous, experiment.preset)
    game = Playback.restore(checkpoint)
    recorder = new Recorder(game.session, checkpoint)
    engage(true)
  } catch {
    start(previous.session.mode)
  }
}

function start(mode: ClassicMode, retry = false) {
  const day = mode === 'daily' ? utcDay() : undefined
  const seed = day ? dailySeed(day) : experiment.seed ?? crypto.getRandomValues(new Uint32Array(1))[0]
  game = new Game(PRESSURE_RULES)
  game.start({ seed, mode, day, best: store.bestFor(mode, day), pressure: experiment.preset,
    grace: mode !== 'daily' && store.profile.tutorial && !retry })
  recorder = new Recorder(game.session)
  engage()
  store.begin()
}

function pause() {
  if (guide.openNow && game.phase === 'HOME') {
    feedback.pause()
    return
  }
  synchronize(performance.now())
  game.pause()
  if (game.phase === 'PAUSED') {
    input.reset()
    feedback.pause()
    saveLive()
  }
  usage.save()
}

async function share() {
  const text = `DROP · ${game.score} BLOCKS · ${game.perfect} PERFECT\n${location.origin}`
  if (navigator.share) {
    try { await navigator.share({ title: 'DROP', text }); return }
    catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return }
  }
  if (navigator.clipboard) {
    try { await navigator.clipboard.writeText(text); view.toast('결과를 복사했습니다.'); return }
    catch { /* Clipboard permissions vary by browser. */ }
  }
  download(new Blob([text], { type: 'text/plain' }), 'DROP-result.txt')
  view.toast('결과를 파일로 저장했습니다.')
}

function action(value: Action) {
  switch (value) {
    case 'guide':
      view.configure(false)
      guide.open()
      view.guideNotice(false, returning)
      break
    case 'dismiss-guide': guide.dismissNotice(); view.guideNotice(false, returning); break
    case 'continue': continueGame(); break
    case 'journey':
      if (liveStore.mode === 'journey') continueGame()
      else if (journey.stars.every(stars => stars > 0)) library.open('stages')
      else launchJourney()
      break
    case 'play': start('normal'); break
    case 'daily': start('daily'); break
    case 'restart': {
      const retry = game.phase === 'RESULT' && game.landing?.grade === 'FAIL'
      if (retry) usage.add({ kind: 'retry-run', mode: game.session.mode })
      else endRun('abandoned')
      if (game.session.mode === 'journey') {
        // A paused stage-clear has already committed its completion.
        const stage = game.cleared && !game.cleared.final ? game.cleared.stage + 1 : game.stage
        launchJourney(stage, retry)
      } else start(game.session.mode, true)
      break
    }
    case 'home':
      saveLive()
      endRun('abandoned')
      input.reset()
      feedback.pause()
      game.home()
      offlineUpdates?.check()
      break
    case 'pause': pause(); break
    case 'resume': feedback.unlock(); since = performance.now(); game.resume(); break
    case 'share': void share(); break
    case 'settings': view.configure(true); break
    case 'close': view.configure(false); break
    case 'help':
    case 'gallery':
    case 'stages': library.open(value); break
    case 'collection': usage.add({ kind: 'collection' }); library.open(value); break
    case 'sound':
      settings.sound = !settings.sound
      if (settings.sound) feedback.unlock()
      store.save()
      break
    case 'music': journey.music = !journey.music; if (journey.music) feedback.unlock(); journey.save(); break
    case 'motion': journey.reducedMotion = !scene.reduceMotion; journey.save(); break
    case 'vibration': settings.vibration = !settings.vibration; store.save(); break
    case 'small':
    case 'large': game.choose(value); break
    case 'inspect': inspecting = !inspecting; previous = ''; break
    case 'save-tower': {
      const status = journey.saveTower(game)
      view.toast(status === 'saved' ? '탑을 갤러리에 저장했습니다.' : status === 'memory'
        ? '이 탭에서만 탑을 보관합니다.' : '갤러리가 가득 찼어요. 최대 20개를 저장할 수 있어요.')
      break
    }
    case 'export':
      download(new Blob([JSON.stringify(usage.export(), null, 2)], { type: 'application/json' }), `DROP-play-${utcDay()}.json`)
      break
  }
}

document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
window.addEventListener('blur', pause)
window.addEventListener('pagehide', () => { synchronize(performance.now()); saveLive(); usage.save() })

function frame(now: number) {
  synchronize(now)
  // Release the next block on the frame that shows it, with its full aim time.
  game.skipClear()
  if (game.time - snapshotAt >= 500 && game.phase !== 'PAUSED' && game.phase !== 'HOME') saveLive()
  const timer = game.aimTimer
  if (timer && !timer.grace && game.phase === 'AIMING') {
    if (warnedBlock !== timer.block) {
      warnedBlock = timer.block
      warnedBand = 0
    }
    const band = warningBand(timer.remaining)
    if (band > warnedBand) {
      warnedBand = band
      if (band) feedback.warn(band as 1 | 2)
    }
  }
  const active = game.active
  const phase = game.scenePhase
  const wasReduced = scene.reduceMotion
  scene.reduceMotion = journey.reducedMotion ?? motion.matches
  if (wasReduced !== scene.reduceMotion || !view.stage.dataset.motion) view.stage.dataset.motion = scene.reduceMotion ? 'reduce' : 'full'
  const wind = phase === 'AIMING' && Boolean(active?.flight?.wind)
  if (game.phase === 'AIMING') feedback.showBlock(active)
  if (game.phase === 'AIMING' && wind && !journey.windSeen) {
    windHintUntil = game.time + 4200
    journey.windSeen = true
    journey.save()
  }
  const effectsTime = game.landing && game.time - game.landing.at < 681 ? game.time : 0
  const award = game.lastStageClear
  const blending = award && !award.final && game.time - award.at < JOURNEY_BLEND_MS
  const skyTime = !scene.reduceMotion && (wind || blending || game.zone === 3) && phase !== 'RESULT' ? Math.floor(game.time / 32) : 0
  const signature = [phase, game.score, phase === 'AIMING' || phase === 'CHOOSING' ? 0 : game.phaseTime,
    active?.x, active?.bottom, effectsTime, skyTime, scene.reduceMotion, view.canvas.width, view.canvas.height].join(',')
  if (signature !== previous) {
    if (inspecting && phase === 'RESULT') scene.drawTower(game.tower, game.zone, Number(range.value) / 100, RESULT_TOP + 23, RESULT_FLOOR)
    else scene.draw(game, game.phase === 'HOME')
    previous = signature
  }
  guide.draw(now, scene.scale, scene.reduceMotion)
  const musicZone = guide.openNow ? guide.musicWorld :
    game.phase === 'HOME' || game.phase === 'PAUSED' || game.phase === 'RESULT' ? undefined : game.zone
  feedback.atmosphere(musicZone)
  view.update(game, store.bestFor(game.session.mode, game.session.day), store.profile.best,
    store.profile.tutorial && game.session.mode !== 'daily', settings,
    liveStore.available || Boolean(store.profile.checkpoint || (!experiment.lab && archive.profile.checkpoint)),
    { best: archive.legacy.best, previous: !experiment.lab ? archive.profile.best : undefined, hasCheckpoint: Boolean(archive.legacy.checkpoint), zone: store.profile.zoneRecord },
    { resumable: Boolean(journey.furthest), windHint: wind && game.time < windHintUntil,
      inspecting, music: journey.music, motion: scene.reduceMotion }, library.openNow || guide.openNow)
  offlineUpdates?.apply()
  requestAnimationFrame(frame)
}

const offlineUpdates = registerOfflineUpdates(() => game.phase === 'HOME' && !library.openNow && !view.configuring && !guide.openNow)
requestAnimationFrame(frame)
