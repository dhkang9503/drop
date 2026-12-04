import { Feedback } from './audio/sound'
import { Game } from './engine/game'
import { warningBand } from './engine/pressure'
import { ENDLESS_RULES } from './engine/rules'
import { PointerInput } from './input/pointer'
import { Scene, responsiveScene } from './render/scene'
import { sceneryAt } from './render/scenery'
import { resultImage } from './render/share-card'
import { View, type Action } from './ui/view'
import { Calendar } from './ui/calendar'
import { mountNativeAdSpace, mountTestBanner } from './ui/banner'
import { Onboarding } from './ui/onboarding'
import { MischievousBlock } from './ui/mischievous-block'
import { androidBuild, messages as m } from './ui/messages'
import { browserPlatform, type Platform } from './platform/platform'
import { adScreen } from './platform/monetization'
import { Recorder, type Replay } from './replay/replay'
import { PreferenceStore } from './storage/preferences'
import { CAMEO_POLICY, createCameoRoll } from './storage/cameo'
import { Records, saveReplay } from './storage/records'
import { registerOfflineUpdates } from './offline/updates'
import './ui/style.css'

function boot(platform: Platform) {
  const driver = platform.storage
  const records = new Records(driver, undefined, platform.locks)
  const preferences = new PreferenceStore(driver)
  const settings = preferences.values
  const feedback = new Feedback(settings, () => settings.music, platform.native?.haptic, platform.native ? () => {} : undefined)
  const view = new View(document.querySelector('#app')!, action, (kind, value) => {
    settings[kind] = value
    feedback.unlock()
    preferences.save()
  })
  const monetization = platform.monetization
  const banner = monetization ? mountNativeAdSpace(view.viewport) : mountTestBanner(view.viewport)
  const onboarding = new Onboarding(view.hud)
  const calendar = new Calendar(view.stage, records)
  const scene = new Scene(view.canvas)
  const resizeScene = responsiveScene(scene, view.stage)
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const cameo = new MischievousBlock(view.stage)
  const forceCameo = import.meta.env.DEV && new URLSearchParams(location.search).get('cameo') === 'always'
  const rollCameo = createCameoRoll(driver, forceCameo ? 1 : CAMEO_POLICY.chance)
  let game = new Game(ENDLESS_RULES)
  let since = performance.now()
  let previous = ''
  let warnedBlock = 0
  let warnedBand = 0
  let ended = true
  let replay: Replay | undefined
  let preparedImage: File | undefined
  let imageRequested = false
  let sharing = false
  let newBest = false
  let bannerReserved = false
  let previousAdScreen: number | undefined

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

  function finish(failedX?: number) {
    if (ended) return
    ended = true
    records.refresh()
    newBest = game.score > records.best
    records.finish(game.score)
    platform.native?.releaseAudio()
    if (replay) saveReplay(driver, replay, newBest)
    if (failedX !== undefined && rollCameo(newBest)) cameo.show(failedX, settings.reducedMotion ?? motion.matches)
  }

  function start() {
    input.reset()
    finish()
    cameo.clear()
    records.refresh()
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]
    const grace = settings.firstPlay && !records.hasRecords
    if (settings.firstPlay) {
      settings.firstPlay = false
      preferences.save()
    }
    game = new Game(ENDLESS_RULES)
    game.start({ seed, mode: 'normal', pressure: 'standard', best: records.best, grace })
    bannerReserved = !monetization?.current.adFree
    banner(bannerReserved)
    resizeScene()
    onboarding.start()
    const recorder = new Recorder(game.session)
    since = performance.now()
    previous = ''
    warnedBlock = warnedBand = 0
    ended = false
    replay = preparedImage = undefined
    imageRequested = newBest = false
    view.setShareReady(false)
    game.onAim = (x, at) => { onboarding.move(at); recorder.aim(x, at) }
    game.onDrop = (x, at, timing) => {
      input.reset()
      recorder.drop(x, at, timing)
    }
    game.onLanding = land => {
      replay = recorder.confirmed(game)
      if (land.grade === 'FAIL') finish(land.block.x)
      else records.landing(game.score)
      feedback.play(land.grade, land.streak, land)
    }
    if (settings.sound || settings.music) platform.native?.requestAudio()
    feedback.unlock()
  }

  function pause(background = false) {
    if (!background) synchronize(performance.now())
    game.pause()
    if (game.phase === 'PAUSED') input.reset()
    if (background || game.phase === 'PAUSED') {
      feedback.pause()
      platform.native?.releaseAudio()
    }
  }

  async function prepareImage(captured: Game) {
    imageRequested = true
    const file = await resultImage({ score: captured.score, tower: captured.tower, perfect: captured.perfect,
      maxStreak: captured.maxStreak, newBest }).catch(() => undefined)
    if (game !== captured || game.phase !== 'RESULT') return
    preparedImage = file
    view.setShareReady(true)
  }

  async function share() {
    if (sharing || game.phase !== 'RESULT' || !view.shareReady) return
    sharing = true
    const result = game
    try {
      if (platform.native && !imageRequested) {
        view.setShareReady(false)
        await prepareImage(result)
      }
      if (game !== result || game.phase !== 'RESULT') return
      const outcome = preparedImage ? await platform.share(preparedImage, game.score, sceneryAt(game.score).label) : 'fallback'
      if (game !== result || game.phase !== 'RESULT') return
      if (outcome === 'fallback') view.configureShare(true, Boolean(preparedImage))
    } finally { sharing = false }
  }

  async function copyLink() {
    const result = game
    try {
      await platform.copyLink()
      if (game === result && view.sharingResult) view.shareStatus(m.linkCopied)
    } catch {
      if (game === result && view.sharingResult) {
        view.shareStatus(m.copyManually)
        view.selectShareLink()
      }
    }
  }

  async function saveImage() {
    if (!preparedImage || sharing) return
    sharing = true
    const result = game
    try {
      // Invoke the web download in the click's user gesture.
      const saved = await platform.saveImage(preparedImage)
      if (saved && game === result && view.sharingResult) view.shareStatus(m.saveRequested)
    } catch {
      if (game === result && view.sharingResult) view.shareStatus(m.saveFailed)
    } finally { sharing = false }
  }

  function action(value: Action) {
    switch (value) {
      case 'records': calendar.open(); break
      case 'play':
      case 'restart': start(); break
      case 'home':
        finish()
        cameo.clear()
        input.reset()
        feedback.pause()
        game.home()
        preparedImage = undefined
        view.configureShare(false)
        bannerReserved = false
        banner(false)
        resizeScene()
        offlineUpdates?.check()
        break
      case 'pause': pause(); break
      case 'resume':
        if (settings.sound || settings.music) platform.native?.requestAudio()
        feedback.unlock()
        since = performance.now()
        game.resume()
        break
      case 'share': void share(); break
      case 'closeShare': view.configureShare(false); break
      case 'saveImage': if (preparedImage && view.sharingResult) void saveImage(); break
      case 'copyLink': if (view.sharingResult) void copyLink(); break
      case 'settings': view.configure(true); break
      case 'close': view.configure(false); break
      case 'buyAds': if (view.configuring && game.phase === 'HOME') monetization?.buy(); break
      case 'restoreAds': if (view.configuring && game.phase === 'HOME') monetization?.restore(); break
      case 'adPrivacy': if (view.configuring && game.phase === 'HOME') monetization?.privacy(); break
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

  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(Boolean(platform.native)) })
  if (!platform.native) window.addEventListener('blur', () => { if (document.hidden || !document.hasFocus()) pause() })
  platform.native?.watch({
    pause: () => pause(true),
    resize: resizeScene,
    back: () => {
      if (calendar.openNow) calendar.close()
      else if (view.configuring) view.configure(false)
      else if (view.sharingResult) view.configureShare(false)
      else if (game.phase === 'HOME') return false
      else if (game.phase === 'RESULT') action('home')
      else if (game.phase === 'PAUSED') action('resume')
      else pause()
      return true
    },
  })
  window.addEventListener('pagehide', event => { if (event.persisted) pause(); else finish() })
  if (monetization) {
    view.monetization(monetization.current)
    monetization.watch(state => view.monetization(state), () => pause(true))
  }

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
    const skyTime = phase === 'RESULT' ? 0 : scene.skyFrame(game.time, wind)
    const signature = [phase, game.score, phase === 'AIMING' ? 0 : game.phaseTime,
      active?.x, active?.bottom, effectsTime, skyTime, scene.reduceMotion, windTutorial, scene.revision, view.canvas.width, view.canvas.height].join(',')
    if (signature !== previous) {
      scene.draw(game, phase === 'HOME', windTutorial)
      if (phase === 'RESULT' && !imageRequested) {
        // Native sharing can encode on demand, so it never delays the result screen.
        if (platform.native) view.setShareReady(true)
        else void prepareImage(game)
      }
      previous = signature
    }
    const musicZone = game.phase === 'HOME' || game.phase === 'PAUSED' || game.phase === 'RESULT' ? undefined : sceneryAt(game.score).music
    feedback.atmosphere(musicZone)
    calendar.update(now)
    view.update(game, records.best, settings, scene.reduceMotion, calendar.openNow, newBest)
    if (monetization) {
      const screen = adScreen(game.phase, bannerReserved, monetization.current.adFree,
        view.configuring || calendar.openNow || view.sharingResult, view.configuring)
      const key = Number(screen.showBanner) + 2 * Number(screen.canPresentConsent) + 4 * Number(screen.canPurchase)
      if (key !== previousAdScreen) {
        previousAdScreen = key
        monetization.screen(screen)
      }
    }
    offlineUpdates?.apply()
    requestAnimationFrame(frame)
  }

  function consumeWindTutorial() {
    settings.windTutorial = false
    preferences.save()
  }

  const offlineUpdates = androidBuild ? undefined : registerOfflineUpdates(() => game.phase === 'HOME' && !calendar.openNow && !view.configuring)
  requestAnimationFrame(frame)
}

if (androidBuild) {
  void import('./platform/android').then(({ androidPlatform }) => androidPlatform()).then(boot)
} else boot(browserPlatform())
