import { Feedback } from './audio/sound'
import { Game, type Mode } from './engine/game'
import { dailySeed, utcDay } from './engine/random'
import { PointerInput } from './input/pointer'
import { Scene, responsiveScene } from './render/scene'
import { View, type Action } from './ui/view'
import { Playback, Recorder } from './replay/replay'
import { Store } from './storage/store'
import './ui/style.css'

let game = new Game()
let recorder = new Recorder(game.session)
const store = Store.browser()
const { settings } = store.profile
const feedback = new Feedback(settings)
const view = new View(document.querySelector('#app')!, action)
const scene = new Scene(view.canvas)
responsiveScene(scene, view.stage)
let since = performance.now()
let previous = ''

const input = new PointerInput(view.canvas, {
  canAim: () => game.phase === 'AIMING',
  scale: () => scene.scale,
  move: dx => game.aimBy(dx),
  drop: () => { feedback.unlock(); game.drop() },
})

function listen() {
  game.onAim = (x, at) => recorder.aim(x, at)
  game.onDrop = (x, at) => {
    recorder.drop(x, at)
    if (game.active?.flight?.wind) feedback.wind(game.active.flight)
    if (store.profile.tutorial) {
      store.profile.tutorial = false
      store.save()
    }
  }
  game.onLanding = landing => {
    store.confirmed(recorder.confirmed(game))
    feedback.play(landing.grade, landing.streak, { ...landing, nearRecord: game.nearRecord })
  }
}

function continueGame() {
  const checkpoint = store.profile.checkpoint
  if (!checkpoint) return
  try {
    game = Playback.restore(checkpoint)
    recorder = new Recorder(game.session, checkpoint)
    listen()
    feedback.unlock()
    since = performance.now()
  } catch {
    store.profile.checkpoint = undefined
    store.save()
    start(checkpoint.session.mode)
  }
}

function start(mode: Mode) {
  feedback.unlock()
  input.reset()
  const day = mode === 'daily' ? utcDay() : undefined
  const seed = day ? dailySeed(day) : crypto.getRandomValues(new Uint32Array(1))[0]
  game = new Game()
  game.start({ seed, mode, day, best: store.bestFor(mode, day) })
  recorder = new Recorder(game.session)
  listen()
  store.begin()
  since = performance.now()
}

function pause() {
  game.pause()
  if (game.phase === 'PAUSED') {
    input.reset()
    feedback.pause()
  }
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
    case 'play': start('normal'); break
    case 'daily': start('daily'); break
    case 'restart': start(game.session.mode); break
    case 'home': input.reset(); feedback.pause(); game.home(); break
    case 'pause': pause(); break
    case 'resume': feedback.unlock(); since = performance.now(); game.resume(); break
    case 'share': void share(); break
    case 'settings': view.configure(true); break
    case 'close': view.configure(false); break
    case 'sound':
      settings.sound = !settings.sound
      if (settings.sound) feedback.unlock()
      else feedback.pause()
      store.save()
      break
    case 'vibration': settings.vibration = !settings.vibration; store.save(); break
  }
}

document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
window.addEventListener('blur', () => { if (document.hidden) pause() })

function frame(now: number) {
  game.tick(Math.max(0, now - since))
  since = now
  const active = game.active
  const effectsTime = game.landing && game.time - game.landing.at < 681 ? game.time : 0
  const signature = [game.scenePhase, game.score, game.scenePhase === 'AIMING' ? 0 : game.phaseTime,
    active?.x, active?.bottom, effectsTime, active?.flight?.wind ? Math.floor(game.time / 30) : 0, view.canvas.width, view.canvas.height].join(',')
  if (signature !== previous) {
    scene.draw(game, game.phase === 'HOME')
    previous = signature
  }
  view.update(game, store.bestFor(game.session.mode, game.session.day), store.profile.best,
    store.profile.tutorial, settings, Boolean(store.profile.checkpoint),
    { best: store.legacy.best, hasCheckpoint: Boolean(store.legacy.checkpoint), zone: store.profile.zoneRecord })
  requestAnimationFrame(frame)
}

requestAnimationFrame(frame)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
}
