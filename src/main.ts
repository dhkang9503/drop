import { Feedback } from './audio/sound'
import { Game, type ClassicMode } from './engine/game'
import { dailySeed, utcDay } from './engine/random'
import { PointerInput } from './input/pointer'
import { Scene, responsiveScene } from './render/scene'
import { View, type Action } from './ui/view'
import { Library, download } from './ui/library'
import { Playback, Recorder } from './replay/replay'
import { Store } from './storage/store'
import { JourneyStore } from './storage/journey'
import { Usage } from './storage/usage'
import { registerOfflineUpdates } from './offline/updates'
import './ui/style.css'

function localDriver() {
  try { return window.localStorage } catch { return undefined }
}

let game = new Game()
let recorder = new Recorder(game.session)
const driver = localDriver()
const store = new Store(driver)
const journey = new JourneyStore(driver)
const usage = new Usage(navigator.webdriver ? 'automation' : 'person', driver)
const { settings } = store.profile
const feedback = new Feedback(settings, () => journey.music)
const view = new View(document.querySelector('#app')!, action)
const library = new Library(view.stage, journey, launchJourney)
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
range.addEventListener('input', () => { previous = '' })
motion.addEventListener('change', () => { previous = '' })

const input = new PointerInput(view.canvas, {
  canAim: () => game.phase === 'AIMING' && !library.openNow,
  scale: () => scene.scale,
  move: dx => game.aimBy(dx),
  drop: () => {
    const ms = Math.round(game.phaseTime)
    const stage = game.isJourney ? game.stage : undefined
    const data = { mode: game.session.mode, block: game.score + 1, stage }
    usage.add({ kind: 'aim', ...data, ms })
    if (first && game.score === 0) usage.add({ kind: 'first', ...data, ms: Math.round(game.time - startedAt) })
    first = false
    feedback.unlock()
    game.drop()
  },
})

function listen() {
  game.onAim = (x, at) => recorder.aim(x, at)
  game.onGate = (kind, at) => {
    recorder.gate(kind, at)
    if (kind !== 'skip') usage.add({ kind: 'choice', stage: game.stage, choice: kind })
  }
  game.onStageStart = stage => recordStage(stage)
  game.onDrop = (x, at) => {
    recorder.drop(x, at)
    if (game.active?.flight?.wind) feedback.wind(game.active.flight)
    if (store.profile.tutorial) {
      store.profile.tutorial = false
      store.save()
    }
  }
  game.onLanding = landing => {
    const replay = recorder.confirmed(game)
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
    feedback.play(landing.grade, landing.streak, { ...landing, nearRecord: game.nearRecord,
      stars: game.cleared?.stars, weight: landing.block.flight?.weight })
  }
}

function engage() {
  input.reset()
  inspecting = false
  range.value = '61'
  startedAt = game.time
  first = true
  followedStage = undefined
  windHintUntil = 0
  previous = ''
  since = performance.now()
  listen()
  feedback.unlock()
}

function recordStage(stage: number) {
  usage.add({ kind: 'stage-start', stage })
  if (followedStage === stage) usage.stageFollowed(stage - 1)
  followedStage = undefined
}

function launchJourney(stage = journey.furthest, retry = false) {
  const restored = journey.restore(stage)
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]
  game = restored?.game ?? journey.start(seed)
  recorder = new Recorder(game.session, restored?.replay)
  engage()
  if (retry) usage.add({ kind: 'retry', stage: game.stage })
  recordStage(game.stage)
}

function continueGame() {
  const checkpoint = store.profile.checkpoint
  if (!checkpoint || checkpoint.session.mode === 'journey') return
  try {
    game = Playback.restore(checkpoint)
    recorder = new Recorder(game.session, checkpoint)
    engage()
  } catch {
    store.profile.checkpoint = undefined
    store.save()
    start(checkpoint.session.mode)
  }
}

function start(mode: ClassicMode) {
  const day = mode === 'daily' ? utcDay() : undefined
  const seed = day ? dailySeed(day) : crypto.getRandomValues(new Uint32Array(1))[0]
  game = new Game()
  game.start({ seed, mode, day, best: store.bestFor(mode, day) })
  recorder = new Recorder(game.session)
  engage()
  store.begin()
}

function pause() {
  game.pause()
  if (game.phase === 'PAUSED') {
    input.reset()
    feedback.pause()
  }
  usage.save()
}

async function share() {
  const text = `DROP · ${game.score} BLOCKS · ${game.perfect} PERFECT\n${location.origin}`
  try {
    if (navigator.share) await navigator.share({ title: 'DROP', text })
    else {
      await navigator.clipboard.writeText(text)
      view.toast('결과를 복사했습니다.')
    }
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) view.toast('공유할 수 없습니다.')
  }
}

function action(value: Action) {
  switch (value) {
    case 'continue': continueGame(); break
    case 'journey': if (journey.stars.every(stars => stars > 0)) library.open('stages'); else launchJourney(); break
    case 'play': start('normal'); break
    case 'daily': start('daily'); break
    case 'restart': {
      if (game.session.mode === 'journey') {
        // A paused stage-clear has already committed its completion.
        const stage = game.cleared && !game.cleared.final ? game.cleared.stage + 1 : game.stage
        launchJourney(stage, game.phase === 'RESULT' && game.landing?.grade === 'FAIL')
      } else start(game.session.mode)
      break
    }
    case 'home':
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
    case 'skip': game.skipClear(); break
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
window.addEventListener('blur', () => { if (document.hidden) pause() })
window.addEventListener('pagehide', () => usage.save())

function frame(now: number) {
  const ms = Math.max(0, now - since)
  if (game.phase !== 'HOME' && game.phase !== 'PAUSED' && game.phase !== 'RESULT') usage.elapsed(game.session.mode, ms)
  game.tick(ms)
  since = now
  const active = game.active
  const phase = game.scenePhase
  const wasReduced = scene.reduceMotion
  scene.reduceMotion = journey.reducedMotion ?? motion.matches
  if (wasReduced !== scene.reduceMotion || !view.stage.dataset.motion) view.stage.dataset.motion = scene.reduceMotion ? 'reduce' : 'full'
  const wind = phase === 'AIMING' && Boolean(active?.flight?.wind)
  if (game.phase === 'AIMING' && wind && !journey.windSeen) {
    windHintUntil = game.time + 4200
    journey.windSeen = true
    journey.save()
  }
  const effectsTime = game.landing && game.time - game.landing.at < 681 ? game.time : 0
  const skyTime = !scene.reduceMotion && (wind || game.zone === 3) && phase !== 'RESULT' ? Math.floor(game.time / 32) : 0
  const signature = [phase, game.score, phase === 'AIMING' || phase === 'CHOOSING' ? 0 : game.phaseTime,
    active?.x, active?.bottom, effectsTime, skyTime, scene.reduceMotion, view.canvas.width, view.canvas.height].join(',')
  if (signature !== previous) {
    if (inspecting && phase === 'RESULT') scene.drawTower(game.tower, game.zone, Number(range.value) / 100, 151, 436)
    else scene.draw(game, game.phase === 'HOME')
    previous = signature
  }
  const musicZone = game.phase === 'HOME' || game.phase === 'PAUSED' || game.phase === 'RESULT' ? undefined : game.zone
  feedback.atmosphere(musicZone)
  view.update(game, store.bestFor(game.session.mode, game.session.day), store.profile.best,
    store.profile.tutorial, settings, Boolean(store.profile.checkpoint),
    { best: store.legacy.best, hasCheckpoint: Boolean(store.legacy.checkpoint), zone: store.profile.zoneRecord },
    { resumable: Boolean(journey.furthest), windHint: wind && game.time < windHintUntil,
      inspecting, music: journey.music, motion: scene.reduceMotion }, library.openNow)
  offlineUpdates?.apply()
  requestAnimationFrame(frame)
}

const offlineUpdates = registerOfflineUpdates(() => game.phase === 'HOME' && !library.openNow && !view.configuring)
requestAnimationFrame(frame)
