import { Feedback } from './audio/sound'
import { Game } from './engine/game'
import { warningBand } from './engine/pressure'
import { ENDLESS_RULES, WORLD_LABELS } from './engine/rules'
import { PointerInput } from './input/pointer'
import { Scene, responsiveScene, WORLD_BLEND_MS } from './render/scene'
import { View, type Action } from './ui/view'
import { Calendar } from './ui/calendar'
import { mountTestBanner } from './ui/banner'
import { Onboarding } from './ui/onboarding'
import { downloadResult, resultImage } from './ui/share'
import { Recorder, type Replay } from './replay/replay'
import { PreferenceStore } from './storage/preferences'
import { Records, saveReplay } from './storage/records'
import { registerOfflineUpdates } from './offline/updates'
import './ui/style.css'

function browserStorage() {
  try { return window.localStorage } catch { return undefined }
}

const driver = browserStorage()
const records = new Records(driver, undefined, navigator.locks)
const preferences = new PreferenceStore(driver)
const settings = preferences.values
const feedback = new Feedback(settings, () => settings.music)
const view = new View(document.querySelector('#app')!, action, (kind, value) => {
  settings[kind] = value
  feedback.unlock()
  preferences.save()
})
const banner = mountTestBanner(view.viewport)
const onboarding = new Onboarding(view.hud)
const calendar = new Calendar(view.stage, records)
const scene = new Scene(view.canvas)
const resizeScene = responsiveScene(scene, view.stage)
const motion = matchMedia('(prefers-reduced-motion: reduce)')
let game = new Game(ENDLESS_RULES)
let since = performance.now()
let previous = ''
let warnedBlock = 0
let warnedBand = 0
let ended = true
let replay: Replay | undefined
let preparedImage: File | undefined
let pendingImage: Promise<File | undefined> | undefined
let sharing = false

const input = new PointerInput(view.canvas, {
  canAim: () => game.phase === 'AIMING',
  point: (x, y) => scene.point(x, y),
  sync: at => synchronize(Math.min(at, performance.now())),
  touch: () => { game.touchAim(); feedback.unlock() },
  move: dx => game.aimBy(dx),
  drop: () => game.drop(),
})

function synchronize(now: number) {
  game.tick(Math.max(0, now - since), true)
  since = Math.max(now, since)
}

function finish() {
  if (ended) return
  ended = true
  const best = game.score > records.best
  records.finish(game.score)
  if (replay) saveReplay(driver, replay, best)
}

function start() {
  input.reset()
  finish()
  records.refresh()
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]
  const grace = settings.firstPlay && !records.hasRecords
  if (settings.firstPlay) {
    settings.firstPlay = false
    preferences.save()
  }
  game = new Game(ENDLESS_RULES)
  game.start({ seed, mode: 'normal', pressure: 'standard', best: records.best, grace })
  banner(true)
  resizeScene()
  onboarding.start()
  const recorder = new Recorder(game.session)
  since = performance.now()
  previous = ''
  warnedBlock = warnedBand = 0
  ended = false
  replay = preparedImage = pendingImage = undefined
  game.onAim = (x, at) => { onboarding.move(at); recorder.aim(x, at) }
  game.onDrop = (x, at, timing) => {
    input.reset()
    recorder.drop(x, at, timing)
  }
  game.onLanding = land => {
    replay = recorder.confirmed(game)
    if (land.grade === 'FAIL') finish()
    else records.landing(game.score)
    feedback.play(land.grade, land.streak, land)
  }
  feedback.unlock()
}

function pause() {
  synchronize(performance.now())
  game.pause()
  if (game.phase === 'PAUSED') {
    input.reset()
    feedback.pause()
  }
}

function prepareImage() {
  const captured = game
  pendingImage = resultImage(view.canvas, scene.imageRegion, game.score, game.zone).then(file => {
    if (game === captured) preparedImage = file
    return file
  }).catch(() => undefined)
}

async function share() {
  if (sharing || game.phase !== 'RESULT') return
  sharing = true
  const result = game
  try {
    const file = preparedImage ?? await pendingImage
    if (game !== result || game.phase !== 'RESULT') return
    if (!file) { view.toast('공유 이미지를 만들 수 없어요.'); return }
    const text = `DROP · ${game.score} BLOCKS · ${WORLD_LABELS[game.zone]}\n${location.origin}`
    try {
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: 'DROP', text, files: [file] })
        return
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
    downloadResult(file)
    if (game === result && game.phase === 'RESULT') view.toast('결과 이미지를 저장했어요.')
  } finally { sharing = false }
}

function action(value: Action) {
  switch (value) {
    case 'records': calendar.open(); break
    case 'play':
    case 'restart': start(); break
    case 'home':
      finish()
      input.reset()
      feedback.pause()
      game.home()
      banner(false)
      resizeScene()
      offlineUpdates?.check()
      break
    case 'pause': pause(); break
    case 'resume': feedback.unlock(); since = performance.now(); game.resume(); break
    case 'share': void share(); break
    case 'settings': view.configure(true); break
    case 'close': view.configure(false); break
    case 'sound':
      settings.sound = !settings.sound
      if (settings.sound) feedback.unlock()
      preferences.save()
      break
    case 'music':
      settings.music = !settings.music
      if (settings.music) feedback.unlock()
      preferences.save()
      break
    case 'motion': settings.reducedMotion = !scene.reduceMotion; preferences.save(); break
    case 'vibration': settings.vibration = !settings.vibration; preferences.save(); break
    case 'windTutorial':
      settings.windTutorial = !settings.windTutorial
      preferences.save()
      break
  }
}

document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
window.addEventListener('blur', () => { if (document.hidden || !document.hasFocus()) pause() })
window.addEventListener('pagehide', event => { if (event.persisted) pause(); else finish() })

function frame(now: number) {
  synchronize(now)
  const timer = game.aimTimer
  if (timer && !timer.grace && game.phase === 'AIMING') {
    if (warnedBlock !== timer.block) { warnedBlock = timer.block; warnedBand = 0 }
    const band = warningBand(timer.remaining)
    if (band > warnedBand) { warnedBand = band; if (band) feedback.warn(band) }
  }
  const active = game.active
  const phase = game.scenePhase
  scene.reduceMotion = settings.reducedMotion ?? motion.matches
  const windTutorial = onboarding.update(game, settings.windTutorial, consumeWindTutorial)
  const wind = phase === 'AIMING' && Boolean(active?.flight?.wind)
  if (game.phase === 'AIMING') feedback.showBlock(active)
  const effectsTime = game.landing && game.time - game.landing.at < 681 ? game.time : 0
  const blend = game.worldChange && game.time - game.worldChange.at < WORLD_BLEND_MS
  const skyTime = !scene.reduceMotion && (wind || blend || game.zone === 3) && phase !== 'RESULT' ? Math.floor(game.time / 32) : 0
  const signature = [phase, game.score, phase === 'AIMING' ? 0 : game.phaseTime,
    active?.x, active?.bottom, effectsTime, skyTime, scene.reduceMotion, windTutorial, scene.revision, view.canvas.width, view.canvas.height].join(',')
  if (signature !== previous) {
    scene.draw(game, phase === 'HOME', windTutorial)
    if (phase === 'RESULT' && !pendingImage) prepareImage()
    previous = signature
  }
  const musicZone = game.phase === 'HOME' || game.phase === 'PAUSED' || game.phase === 'RESULT' ? undefined : game.zone
  feedback.atmosphere(musicZone)
  calendar.update(now)
  view.update(game, records.best, settings, scene.reduceMotion, calendar.openNow)
  offlineUpdates?.apply()
  requestAnimationFrame(frame)
}

function consumeWindTutorial() {
  settings.windTutorial = false
  preferences.save()
}

const offlineUpdates = registerOfflineUpdates(() => game.phase === 'HOME' && !calendar.openNow && !view.configuring)
requestAnimationFrame(frame)
