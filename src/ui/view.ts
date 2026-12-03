import { type Game, type Mode } from '../engine/game'
import type { Settings } from '../audio/sound'
import { clamp } from '../engine/rules'

export type Action = 'play' | 'daily' | 'pause' | 'resume' | 'restart' | 'home' | 'settings' | 'close' | 'sound' | 'vibration' | 'share' | 'continue'
const icon = (action: Action, label: string, content: string, extra = '') =>
  `<button class="icon ${extra}" type="button" data-action="${action}" aria-label="${label}">${content}</button>`
const key = (action: Action, style: string, label: string, id = '') =>
  `<button class="${style}" type="button" data-action="${action}" ${id ? `id="${id}"` : ''}>${label}</button>`

export class View {
  readonly stage: HTMLElement
  readonly canvas: HTMLCanvasElement
  private readonly home: HTMLElement
  private readonly hud: HTMLElement
  private readonly result: HTMLElement
  private readonly paused: HTMLElement
  private readonly settings: HTMLElement
  private readonly hint: HTMLElement
  private readonly feedback: HTMLElement
  private readonly bestHome: HTMLElement
  private readonly bestHud: HTMLElement
  private readonly bestResult: HTMLElement
  private readonly score: HTMLElement
  private readonly mode: HTMLElement
  private readonly resultScore: HTMLElement
  private readonly resultHeight: HTMLElement
  private readonly resultPerfect: HTMLElement
  private readonly resultStreak: HTMLElement
  private readonly resumeGame: HTMLButtonElement
  private readonly shareStatus: HTMLElement
  private readonly sound: HTMLButtonElement
  private readonly vibration: HTMLButtonElement
  private settingsOpen = false
  private signature = ''
  private shareTimer?: ReturnType<typeof setTimeout>
  private visible?: HTMLElement

  constructor(root: HTMLElement, handle: (action: Action) => void) {
    root.innerHTML = `
      <div class="viewport">
        <div class="stage">
          <canvas class="scene" aria-label="DROP 게임 영역"></canvas>
          <section class="overlay home" id="home">
            <div class="home-top">
              <div class="record"><span class="record-label">BEST</span><output id="home-best">0</output></div>
              ${icon('settings', '설정', '<span class="settings-mark" aria-hidden="true"></span>')}
            </div>
            <div class="wordmark">
              <h1>DROP</h1>
              <p>One Tap. One Block.</p>
              <p>How High Can You Go?</p>
            </div>
            <div class="home-actions">
              ${key('continue', 'secondary', '이어서 플레이', 'continue-game')}
              ${key('play', 'primary play', '<span class="play-label">PLAY</span>')}
              ${key('daily', 'secondary daily', '<i aria-hidden="true"></i> DAILY')}
            </div>
          </section>
          <section class="overlay hud" id="hud" aria-label="플레이" hidden>
            <div class="hud-world"><span id="mode" class="hud-caption">BEST</span><output id="hud-best" class="hud-best">0</output></div>
            <div class="hud-score"><output id="score" aria-label="현재 점수">0</output></div>
            ${icon('pause', '일시정지', '<span class="pause-mark" aria-hidden="true"></span>', 'hud-pause')}
            <div id="feedback" class="feedback" role="status" hidden></div>
            <p id="hint" class="hint" hidden>좌우로 움직이고, 탭해서 떨어뜨리세요.</p>
          </section>
          <section class="overlay result" id="result" aria-labelledby="result-score" hidden>
            <div class="result-title">
              <span class="result-eyebrow">완성된 탑</span>
              <h2 id="result-score">0</h2>
              <p class="result-best">최고 기록 <strong id="result-best">0</strong></p>
            </div>
            <div class="result-actions">
              <dl class="stats">
                <div><dt>높이</dt><dd id="result-height">0</dd></div>
                <div><dt>Perfect</dt><dd id="result-perfect">0</dd></div>
                <div><dt>최대 연속</dt><dd id="result-streak">0</dd></div>
              </dl>
              <span class="share-status" role="status" id="share-status" hidden></span>
              ${key('restart', 'primary', '다시 플레이')}
              <div class="result-links">${key('share', 'secondary', '결과 공유')}${key('home', 'secondary', '홈으로')}</div>
            </div>
          </section>
          <section class="modal" id="paused" role="dialog" aria-modal="true" aria-labelledby="paused-title" hidden>
            <div class="card">
              <h2 id="paused-title">일시정지</h2>
              ${key('resume', 'primary', '계속하기')}
              ${key('restart', 'secondary', '다시 시작')}
              ${key('home', 'utility', '홈으로')}
            </div>
          </section>
          <section class="modal" id="settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" hidden>
            <div class="card">
              <h2 id="settings-title">설정</h2>
              ${key('sound', 'secondary toggle-row', '<span>효과음</span><span></span>', 'sound')}
              ${key('vibration', 'secondary toggle-row', '<span>진동</span><span></span>', 'vibration')}
              ${key('close', 'utility', '닫기')}
            </div>
          </section>
        </div>
      </div>`
    const get = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!
    this.stage = root.querySelector('.stage')!
    this.canvas = root.querySelector('canvas')!
    this.home = get('home')
    this.hud = get('hud')
    this.result = get('result')
    this.paused = get('paused')
    this.settings = get('settings')
    this.hint = get('hint')
    this.feedback = get('feedback')
    this.bestHome = get('home-best')
    this.bestHud = get('hud-best')
    this.bestResult = get('result-best')
    this.score = get('score')
    this.mode = get('mode')
    this.resultScore = get('result-score')
    this.resultHeight = get('result-height')
    this.resultPerfect = get('result-perfect')
    this.resultStreak = get('result-streak')
    this.resumeGame = get('continue-game')
    this.shareStatus = get('share-status')
    this.sound = get('sound')
    this.vibration = get('vibration')
    root.addEventListener('click', event => {
      const element = (event.target as Element).closest<HTMLButtonElement>('button[data-action]')
      if (element) handle(element.dataset.action as Action)
    })
  }

  configure(open: boolean) {
    this.settingsOpen = open
  }

  toast(message: string) {
    this.shareStatus.textContent = message
    this.shareStatus.hidden = false
    clearTimeout(this.shareTimer)
    this.shareTimer = setTimeout(() => { this.shareStatus.hidden = true }, 2400)
  }

  update(game: Game, best: number, homeBest: number, tutorial: boolean, settings: Settings, canContinue: boolean) {
    const signature = [game.phase, game.score, game.session.mode, game.perfect, game.maxStreak,
      best, homeBest, tutorial, settings.sound, settings.vibration, canContinue, this.settingsOpen].join(',')
    if (this.signature !== signature) {
      this.signature = signature
      this.home.hidden = game.phase !== 'HOME'
      this.result.hidden = game.phase !== 'RESULT'
      this.hud.hidden = !this.home.hidden || !this.result.hidden
      this.paused.hidden = game.phase !== 'PAUSED'
      this.settings.hidden = !this.settingsOpen
      this.hint.hidden = !tutorial || game.scenePhase !== 'AIMING' || game.score > 0
      this.resumeGame.hidden = !canContinue
      this.bestHome.textContent = String(homeBest)
      this.bestHud.textContent = this.bestResult.textContent = String(best)
      this.score.textContent = this.resultScore.textContent = String(game.score)
      this.resultHeight.textContent = String(game.height)
      this.resultPerfect.textContent = String(game.perfect)
      this.resultStreak.textContent = String(game.maxStreak)
      this.mode.textContent = modeLabel(game.session.mode)
      this.toggle(this.sound, settings.sound)
      this.toggle(this.vibration, settings.vibration)
      const overlay = this.settingsOpen ? this.settings : game.phase === 'PAUSED' ? this.paused : undefined
      this.home.inert = this.hud.inert = this.result.inert = Boolean(overlay)
      if (this.visible !== overlay) {
        overlay?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
        this.visible = overlay
      }
    }

    const land = game.landing
    const elapsed = land ? game.time - land.at : Infinity
    const show = !this.hud.hidden && Boolean(land) && elapsed < 650 && land?.block.n !== 1
    this.feedback.hidden = !show
    if (land && show) {
      const caption = land.near ? 'CLOSE CALL' : land.grade === 'PERFECT' && land.streak >= 3 ?
        `PERFECT ×${land.streak}` : land.grade === 'FAIL' ? 'MISSED' : land.grade
      if (this.feedback.textContent !== caption) this.feedback.textContent = caption
      this.feedback.className = `feedback ${land.near ? 'near' : land.grade.toLowerCase()}`
      this.feedback.style.opacity = String(clamp((650 - elapsed) / 190, 0, 1))
      this.feedback.style.transform = `translateY(${(-elapsed / 82).toFixed(2)}px)`
    }
  }

  private toggle(button: HTMLButtonElement, enabled: boolean) {
    button.setAttribute('aria-pressed', String(enabled))
    button.lastElementChild!.textContent = enabled ? 'ON' : 'OFF'
  }
}

const modeLabel = (mode: Mode) => mode === 'daily' ? 'DAILY BEST' : 'BEST'
