import { androidBuild, messages as m } from './messages'
import type { Game } from '../engine/game'
import { DEFAULT_EFFECTS_VOLUME, DEFAULT_MUSIC_VOLUME } from '../audio/sound'
import { APP_VERSION, BUILD_ID } from '../build'
import { clamp } from '../engine/rules'
import { sceneryFor } from '../render/scenery'
import { PERFECT_BONUS, warningBand } from '../engine/pressure'
import { PRIVACY_URL, SHARE_URL, SUPPORT_URL, TERMS_URL } from '../share-link'
import type { Preferences } from '../storage/preferences'
import type { MonetizationState } from '../platform/monetization'

export type Action = 'play' | 'pause' | 'resume' | 'restart' | 'home' | 'settings' | 'close' | 'sound' | 'vibration' |
  'share' | 'closeShare' | 'saveImage' | 'copyLink' | 'records' | 'windTutorial' | 'music' | 'motion' |
  'buyAds' | 'restoreAds' | 'adPrivacy'
export type Volume = 'musicVolume' | 'effectsVolume'

const button = (action: Action, style: string, label: string, id = '') =>
  `<button class="${style}" type="button" data-action="${action}" ${id ? `id="${id}"` : ''}>${label}</button>`
const icon = (action: Action, label: string, mark: string, extra = '') =>
  `<button type="button" class="icon ${extra}" data-action="${action}" aria-label="${label}"><span class="${mark}" aria-hidden="true"></span></button>`
const toggleRow = (action: Action, label: string) =>
  button(action, 'secondary toggle-row', `<span>${label}</span><span aria-hidden="true"></span>`, action)
const slider = (kind: Volume, label: string) => `<label class="volume-row">
  <span>${label}</span><output id="${kind}-value"></output>
  <input id="${kind}" data-volume="${kind}" type="range" min="0" max="100" aria-label="${label}">
</label>`

export class View {
  readonly viewport: HTMLElement
  readonly stage: HTMLElement
  readonly canvas: HTMLCanvasElement
  readonly hud: HTMLElement
  private readonly home: HTMLElement
  private readonly result: HTMLElement
  private readonly paused: HTMLElement
  private readonly settings: HTMLElement
  private readonly shareDialog: HTMLElement
  private readonly shareButton: HTMLButtonElement
  private readonly timer: HTMLElement
  private readonly bonus: HTMLElement
  private readonly feedback: HTMLElement
  private readonly grade: HTMLElement
  private readonly combo: HTMLElement
  private open = false
  private shareOpen = false
  private signature = ''
  private timerFraction = -1
  private timerExtra = -1
  private timerSeconds = -1
  private timerMax = -1
  private overlay?: HTMLElement
  private settingsFocus?: HTMLElement

  constructor(private readonly root: HTMLElement, handle: (action: Action) => void, setVolume?: (kind: Volume, value: number) => void) {
    root.innerHTML = `
      <div class="viewport" data-screen="home">
       <canvas class="scene" aria-label="${m.gameArea}"></canvas>
       <div class="play-area">
        <div class="stage">
          <section class="overlay home" id="home">
            <div class="home-top">${icon('settings', m.settings, 'settings-mark')}</div>
            <div class="wordmark"><h1>DROP</h1><p>One Tap. One Block.</p></div>
            <div class="home-actions">
              ${button('play', 'primary play', 'PLAY', 'play')}
              ${button('records', 'utility home-records', m.records)}
            </div>
          </section>
          <section class="overlay hud" id="hud" aria-label="${m.playArea}" hidden>
            <div class="hud-world"><span class="hud-caption">BEST</span><output id="hud-best" class="hud-best">0</output><span id="hud-zone" class="hud-zone"></span></div>
            <div class="hud-score"><output id="score" aria-label="${m.score}">0</output></div>
            <div class="hud-timing">
              <div id="aim-timer" class="aim-timer" role="progressbar" aria-label="${m.aimTime}" hidden>
                <div class="aim-track"><div class="aim-light"></div></div>
              </div>
              <span id="timer-bonus" class="timer-bonus" hidden>+1s</span>
            </div>
            ${icon('pause', m.pause, 'pause-mark', 'hud-pause')}
            <div id="feedback" class="feedback" role="status" hidden>
              <span id="landing-grade"></span><span id="landing-combo" hidden></span>
            </div>
          </section>
          <section class="overlay result" id="result" aria-labelledby="result-score" hidden>
            <div class="result-title">
              <span class="result-eyebrow" id="result-label">${m.completedTower}</span>
              <h2 id="result-score" aria-label="${m.finalScore}">0</h2>
              <p class="result-zone" id="result-zone"></p>
            </div>
            <div class="result-actions">
              <dl class="stats">
                <div><dt>PERFECT</dt><dd id="result-perfect">0</dd></div>
                <div><dt>${m.bestStreak}</dt><dd id="result-streak">0</dd></div>
              </dl>
              ${button('restart', 'primary', m.retry, 'result-restart')}
              <div class="result-links">${button('share', 'secondary', m.share, 'result-share')}${button('home', 'secondary', m.home)}</div>
            </div>
          </section>
          <section class="modal" id="share-options" role="dialog" aria-modal="true" aria-labelledby="share-title" hidden>
            <div class="card share-card">
              <h2 id="share-title">${m.shareTitle}</h2>
              ${button('saveImage', 'primary', m.saveImage, 'save-image')}
              <input id="share-link" class="share-link" type="text" aria-label="${m.address}" readonly>
              ${button('copyLink', 'secondary', m.copyLink)}
              <p id="share-status" class="share-status" role="status"></p>
              ${button('closeShare', 'utility', m.close)}
            </div>
          </section>
          <section class="modal" id="paused" role="dialog" aria-modal="true" aria-labelledby="paused-title" hidden>
            <div class="card">
              <h2 id="paused-title">${m.pause}</h2>
              ${button('resume', 'primary', m.resume)}
              ${button('restart', 'secondary', m.restart, 'pause-restart')}
              ${button('home', 'utility', m.home)}
            </div>
          </section>
          <section class="modal" id="settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" hidden>
            <div class="card settings-card">
              <h2 id="settings-title">${m.settings}</h2>
              <div class="settings-body">
                ${toggleRow('music', m.music)}
                ${slider('musicVolume', m.musicVolume)}
                ${toggleRow('sound', m.sound)}
                ${slider('effectsVolume', m.effectsVolume)}
                <div class="settings-toggles">${toggleRow('motion', m.reduceMotion)}${toggleRow('vibration', m.vibration)}</div>
                ${toggleRow('windTutorial', m.windTutorial)}
                <section id="monetization" class="settings-purchase" aria-label="Remove Ads" hidden>
                  <h3>Remove Ads</h3>
                  <p>Enjoy DROP without ads. Forever.</p>
                  <div class="settings-toggles">
                    ${button('buyAds', 'secondary', 'Unavailable', 'buy-ads')}
                    ${button('restoreAds', 'utility', 'Restore Purchases', 'restore-ads')}
                  </div>
                  <p id="purchase-status" role="status"></p>
                  <div class="settings-privacy">
                    ${button('adPrivacy', 'utility', 'Privacy options', 'ad-privacy')}
                  </div>
                </section>
                ${androidBuild ? `<nav class="settings-legal" aria-label="Legal and support">
                  <a href="${PRIVACY_URL}">Privacy Policy</a>
                  <a href="${TERMS_URL}">Terms of Service</a>
                  <a href="${SUPPORT_URL}">Support</a>
                </nav>` : ''}
              </div>
              ${button('close', 'utility', m.close)}
              <footer class="build-info" aria-label="${m.buildInfo}"><span>DROP v${APP_VERSION}</span><code>${BUILD_ID}</code></footer>
            </div>
          </section>
        </div>
       </div>
      </div>`
    this.viewport = root.querySelector('.viewport')!
    this.stage = root.querySelector('.stage')!
    this.canvas = root.querySelector('.scene')!
    this.home = this.get('home')
    this.hud = this.get('hud')
    this.result = this.get('result')
    this.paused = this.get('paused')
    this.settings = this.get('settings')
    this.shareDialog = this.get('share-options')
    this.shareButton = this.get<HTMLButtonElement>('result-share')
    this.get<HTMLInputElement>('share-link').value = SHARE_URL
    this.timer = this.get('aim-timer')
    this.bonus = this.get('timer-bonus')
    this.feedback = this.get('feedback')
    this.grade = this.get('landing-grade')
    this.combo = this.get('landing-combo')
    const controlFrom = (target: EventTarget | null) => target instanceof Element ? target.closest<HTMLButtonElement>('button[data-action]') : null
    const resume = this.paused.querySelector<HTMLButtonElement>('[data-action="resume"]')!
    let resumeTouch: { id: number; x: number; y: number } | undefined
    let lastTouchResume = -Infinity
    root.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch') return
      resumeTouch = event.isPrimary && controlFrom(event.target) === resume
        ? { id: event.pointerId, x: event.clientX, y: event.clientY } : undefined
    })
    root.addEventListener('pointermove', event => {
      if (resumeTouch?.id === event.pointerId && Math.hypot(event.clientX - resumeTouch.x, event.clientY - resumeTouch.y) >= 8) resumeTouch = undefined
    })
    root.addEventListener('pointercancel', event => { if (resumeTouch?.id === event.pointerId) resumeTouch = undefined })
    root.addEventListener('pointerup', event => {
      if (resumeTouch?.id !== event.pointerId) return
      const { x, y } = resumeTouch
      resumeTouch = undefined
      const hit = controlFrom(document.elementFromPoint(event.clientX, event.clientY))
      if (hit !== resume || Math.hypot(event.clientX - x, event.clientY - y) >= 8) return
      // Chromium can deliver the resume touch without its compatibility click after tab activation.
      lastTouchResume = event.timeStamp
      handle('resume')
    })
    root.addEventListener('click', event => {
      const control = controlFrom(event.target)
      if (control === resume && event.detail && event.timeStamp - lastTouchResume < 700) return
      if (control) handle(control.dataset.action as Action)
    })
    root.addEventListener('input', event => {
      const input = event.target
      if (input instanceof HTMLInputElement && (input.dataset.volume === 'musicVolume' || input.dataset.volume === 'effectsVolume')) {
        setVolume?.(input.dataset.volume, input.valueAsNumber)
      }
    })
    root.addEventListener('keydown', event => {
      const overlay = this.overlay
      if (!overlay || overlay.inert) return
      if (event.key === 'Escape') {
        event.preventDefault()
        handle(this.shareOpen ? 'closeShare' : this.open ? 'close' : 'resume')
      }
      if (event.key === 'Tab') {
        const controls = [...overlay.querySelectorAll<HTMLElement>('button:not(:disabled), input, a[href]')]
          .filter(control => !control.closest('[hidden]'))
        const edge = event.shiftKey ? controls[0] : controls.at(-1)
        if (document.activeElement === edge) {
          event.preventDefault()
          const opposite = event.shiftKey ? controls.at(-1) : controls[0]
          opposite?.focus()
        }
      }
    })
  }

  monetization(state: MonetizationState) {
    this.get('monetization').hidden = false
    this.viewport.toggleAttribute('data-native-ad-loaded', Boolean(state.bannerLoaded))
    const buy = this.get<HTMLButtonElement>('buy-ads')
    buy.textContent = state.adFree ? 'Purchased' : state.pending ? 'Payment pending' : state.price ?? 'Unavailable'
    buy.disabled = state.adFree || state.pending || state.busy || !state.price
    this.get<HTMLButtonElement>('restore-ads').disabled = state.busy
    this.get('ad-privacy').hidden = !state.privacyRequired
    this.text('purchase-status', state.mock ? ['Test mode', state.message].filter(Boolean).join(' · ') : state.message)
  }

  get configuring() { return this.open }

  configure(open: boolean) {
    if (!this.open && open) this.settingsFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    this.open = open
    this.settings.hidden = !open
    if (!open) requestAnimationFrame(() => this.settingsFocus?.focus({ preventScroll: true }))
  }

  get shareReady() { return !this.shareButton.disabled }
  get sharingResult() { return this.shareOpen && !this.result.hidden }

  setShareReady(ready: boolean) { this.shareButton.disabled = !ready }

  configureShare(open: boolean, hasFile = false) {
    if (this.shareOpen === open) return
    this.shareOpen = open
    if (open) {
      this.get('save-image').hidden = !hasFile
      this.shareStatus(hasFile ? '' : m.imageError)
    } else requestAnimationFrame(() => {
      if (!this.result.hidden) this.shareButton.focus({ preventScroll: true })
    })
  }

  shareStatus(message: string) { this.text('share-status', message) }

  selectShareLink() {
    const link = this.get<HTMLInputElement>('share-link')
    link.focus({ preventScroll: true })
    link.select()
  }

  update(game: Game, best: number, preferences: Preferences, reducedMotion: boolean, modalOpen = false, newBest = false) {
    const signature = [game.phase, game.score, game.session.seed, best, modalOpen, this.open, this.shareOpen, newBest, reducedMotion,
      preferences.sound, preferences.music, preferences.vibration, preferences.windTutorial, preferences.musicVolume, preferences.effectsVolume].join(',')
    if (this.signature !== signature) {
      this.signature = signature
      this.home.hidden = game.phase !== 'HOME'
      this.result.hidden = game.phase !== 'RESULT'
      this.hud.hidden = !this.home.hidden || !this.result.hidden
      this.viewport.dataset.screen = game.phase === 'HOME' ? 'home' : game.phase === 'RESULT' ? 'result' : 'game'
      this.paused.hidden = game.phase !== 'PAUSED'
      this.shareDialog.hidden = !this.sharingResult
      this.stage.dataset.motion = reducedMotion ? 'reduce' : 'full'
      this.text('hud-best', String(best))
      const scenery = sceneryFor(game.score, game.progressionBand, game.isEndless)
      this.text('hud-zone', scenery.label)
      this.text('score', String(game.score))
      if (!this.result.hidden) {
        this.text('result-score', String(game.score))
        this.text('result-label', newBest ? m.newBest : m.completedTower)
        this.text('result-zone', scenery.label)
        this.text('result-perfect', String(game.perfect))
        this.text('result-streak', String(game.maxStreak))
      }
      const dialog = this.open ? this.settings : !this.shareDialog.hidden ? this.shareDialog : game.phase === 'PAUSED' ? this.paused : undefined
      this.home.inert = this.result.inert = this.hud.inert = Boolean(dialog) || modalOpen
      this.settings.inert = modalOpen
      if (this.overlay !== dialog) {
        this.overlay = dialog
        if (!modalOpen) dialog?.querySelector<HTMLElement>('button:not([hidden])')?.focus({ preventScroll: true })
      }
      if (this.open) {
        for (const [id, value] of [['music', preferences.music], ['sound', preferences.sound], ['windTutorial', preferences.windTutorial],
          ['vibration', preferences.vibration], ['motion', reducedMotion]] as const) this.toggle(id, value)
        for (const [id, volume] of [['musicVolume', preferences.musicVolume ?? DEFAULT_MUSIC_VOLUME],
          ['effectsVolume', preferences.effectsVolume ?? DEFAULT_EFFECTS_VOLUME]] as const) {
          this.get<HTMLInputElement>(id).value = String(volume)
          this.text(`${id}-value`, `${volume}%`)
        }
      }
    }
    this.updateTimer(game)
    const land = game.landing
    const elapsed = land ? game.time - land.at : Infinity
    const show = !this.hud.hidden && elapsed < 620 && (land?.grade === 'GREAT' || land?.grade === 'PERFECT')
    this.feedback.hidden = !show
    if (show && land) {
      if (this.grade.textContent !== land.grade) this.grade.textContent = land.grade
      this.combo.hidden = land.grade !== 'PERFECT' || land.streak < 3
      if (!this.combo.hidden) {
        const combo = `COMBO ×${land.streak}`
        if (this.combo.textContent !== combo) this.combo.textContent = combo
      }
      this.feedback.classList.toggle('perfect', land.grade === 'PERFECT')
      this.feedback.style.opacity = String(clamp((620 - elapsed) / 190, 0, 1))
      this.feedback.style.transform = reducedMotion ? 'none' : `translateY(${(-elapsed / 82).toFixed(2)}px)`
    }
  }

  private updateTimer(game: Game) {
    const timer = game.aimTimer
    const spent = game.scenePhase === 'FALLING' && game.lastDropTiming?.automatic && game.phaseTime < 190
    this.timer.hidden = !timer && !spent
    this.bonus.hidden = !timer?.bonus || game.time - game.aimStartedAt > 610
    if (!timer) {
      this.timer.dataset.band = spent ? 'spent' : ''
      if (spent) this.timer.style.setProperty('--spent-alpha', String(1 - game.phaseTime / 190))
      return
    }
    const fraction = Math.round(1000 * (1 - timer.remaining / timer.limit))
    if (fraction !== this.timerFraction) {
      this.timerFraction = fraction
      this.timer.style.setProperty('--timer-spent', `${fraction / 10}%`)
    }
    const extra = timer.bonus ? Math.round(1000 * PERFECT_BONUS / timer.limit) : 0
    if (extra !== this.timerExtra) {
      this.timerExtra = extra
      this.timer.style.setProperty('--timer-extra', `${extra / 10}%`)
    }
    const band = timer.grace ? 'ready' : String(warningBand(timer.remaining))
    const bandChanged = this.timer.dataset.band !== band
    if (bandChanged) this.timer.dataset.band = band
    const seconds = Math.ceil(timer.remaining / 1000)
    if (bandChanged || this.timerSeconds !== seconds || this.timerMax !== timer.limit) {
      this.timerSeconds = seconds
      this.timerMax = timer.limit
      this.timer.setAttribute('aria-valuemax', String(timer.limit))
      this.timer.setAttribute('aria-valuenow', String(Math.round(timer.remaining)))
      this.timer.setAttribute('aria-valuetext', timer.grace ? m.aimReady : m.timeLeft(seconds))
    }
  }

  private get<T extends HTMLElement = HTMLElement>(id: string) { return this.root.querySelector<T>(`#${id}`)! }
  private text(id: string, value: string) { this.get(id).textContent = value }

  private toggle(id: string, enabled: boolean) {
    const button = this.get<HTMLButtonElement>(id)
    button.setAttribute('aria-pressed', String(enabled))
    button.lastElementChild!.textContent = enabled ? 'ON' : 'OFF'
  }
}
