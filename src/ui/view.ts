import { type Game, type Mode } from '../engine/game'
import { DEFAULT_EFFECTS_VOLUME, DEFAULT_MUSIC_VOLUME, type Settings } from '../audio/sound'
import { APP_VERSION, BUILD_ID } from '../build'
import { clamp, ZONES } from '../engine/rules'
import { PERFECT_BONUS, warningBand } from '../engine/pressure'
import { STAGE_SIZE, WORLDS } from '../engine/journey'
import { material } from '../render/palette'
import { windSignal } from '../render/wind'

export type Action = 'play' | 'daily' | 'pause' | 'resume' | 'restart' | 'home' | 'settings' | 'close' | 'sound' | 'vibration' | 'share' | 'continue' | 'journey' | 'stages' | 'collection' | 'gallery' | 'help' | 'music' | 'motion' | 'export' | 'small' | 'large' | 'save-tower' | 'inspect' | 'guide' | 'dismiss-guide'
export type Volume = 'musicVolume' | 'effectsVolume'
const icon = (action: Action, label: string, content: string, extra = '') =>
  `<button class="icon ${extra}" type="button" data-action="${action}" aria-label="${label}">${content}</button>`
const key = (action: Action, style: string, label: string, id = '') =>
  `<button class="${style}" type="button" data-action="${action}" ${id ? `id="${id}"` : ''}>${label}</button>`
const slider = (setting: Volume, label: string, initial: number) => `<label class="volume-row">
  <span>${label}</span><output id="${setting}-value">${initial}%</output>
  <input id="${setting}" data-volume="${setting}" type="range" min="0" max="100" step="1" value="${initial}" aria-label="${label}">
</label>`

type JourneyUi = { resumable: boolean; motion: boolean; music: boolean; windHint: boolean; inspecting: boolean }
const dots = Array.from({ length: STAGE_SIZE }, () => '<i></i>').join('')
const stageStars = (stars: number) => '★'.repeat(stars) + '☆'.repeat(3 - stars)
type Archive = { previous?: number; best: number; hasCheckpoint: boolean; zone: number }

export class View {
  readonly stage: HTMLElement
  readonly canvas: HTMLCanvasElement
  private readonly home: HTMLElement
  private readonly hud: HTMLElement
  private readonly result: HTMLElement
  private readonly paused: HTMLElement
  private readonly timer: HTMLElement
  private readonly bonus: HTMLElement
  private timerFraction = -1
  private timerExtra = -1
  private timerSeconds = -1
  private timerMax = -1
  private readonly settings: HTMLElement
  private readonly root: HTMLElement
  private readonly zone: HTMLElement
  private readonly entrance: HTMLElement
  private readonly stageClear: HTMLElement
  private readonly windHint: HTMLElement
  private readonly resultZone: HTMLElement
  private readonly resultStyle: HTMLElement
  private readonly legacy: HTMLElement
  private readonly reached: HTMLElement
  private readonly hint: HTMLElement
  private readonly feedback: HTMLElement
  private readonly grade: HTMLElement
  private readonly combo: HTMLElement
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

  constructor(root: HTMLElement, handle: (action: Action) => void, setVolume?: (kind: Volume, value: number) => void) {
    this.root = root
    root.innerHTML = `
      <div class="viewport">
        <div class="stage">
          <canvas class="scene" aria-label="DROP 게임 영역"></canvas>
          <section class="overlay home" id="home">
            <div class="home-top">
              <div class="home-records"><div class="record"><span class="record-label">BEST</span><output id="home-best">0</output></div>
                <small id="home-reached" hidden></small><small id="home-legacy" hidden></small><small id="home-previous" hidden></small>
              </div>
              ${icon('settings', '설정', '<span class="settings-mark" aria-hidden="true"></span>')}
            </div>
            <div class="wordmark">
              <h1>DROP</h1>
              <p>One Tap. One Block.</p>

            </div>
            <div class="home-actions">
              <div class="guide-notice" id="guide-notice" hidden>
                <span id="guide-notice-text"></span>
                ${key('guide', 'utility', '가이드 시작')}${icon('dismiss-guide', '안내 숨기기', '×')}
              </div>
              ${key('journey', 'primary journey', '<span>JOURNEY</span><small>하늘을 향한 여정</small>', 'journey')}
              ${key('continue', 'secondary', '이어서 플레이', 'continue-game')}
              <div class="other-modes">${key('play', 'secondary', 'CLASSIC')}
                ${key('daily', 'secondary daily', '<i aria-hidden="true"></i> DAILY')}</div>
              <nav class="archives" aria-label="여정 기록">
                ${key('stages', 'utility', '스테이지')}${key('collection', 'utility', '풍경')}${key('gallery', 'utility', '탑 갤러리')}${key('guide', 'utility', '가이드')}
              </nav>
            </div>
          </section>
          <section class="overlay hud" id="hud" aria-label="플레이" hidden>
            <div class="hud-world"><span id="mode" class="hud-caption">BEST</span><output id="hud-best" class="hud-best">0</output><span id="hud-zone" class="hud-zone"></span></div>
            <div class="hud-score"><output id="score" aria-label="현재 점수">0</output></div>
            <div class="hud-timing">
              <div id="aim-timer" class="aim-timer" role="progressbar" aria-label="조준 시간" hidden>
                <div class="aim-track"><div class="aim-light"></div></div>
                <span id="timer-bonus" class="timer-bonus" hidden>+1s</span>
              </div>
            </div>
            <div id="stage-dots" class="stage-dots" role="img" hidden>${dots}</div>
            ${icon('pause', '일시정지', '<span class="pause-mark" aria-hidden="true"></span>', 'hud-pause')}
            <p class="sr-only" id="wind-label"></p>
            <section class="choice" id="choice" aria-labelledby="choice-title" hidden>
              <h2 id="choice-title">다음 블록을 고르세요</h2>
              <div class="choice-options">
                ${key('small', 'secondary', '<i></i><strong>안정적인 블록</strong><small>이번 착지가 쉬워요</small>')}
                ${key('large', 'secondary', '<i></i><strong>도전적인 블록</strong><small>다음 발판이 넓어져요</small>')}
              </div>
            </section>
            <div id="feedback" class="feedback" role="status" hidden>
              <span id="landing-grade"></span><span id="landing-combo" hidden></span>
            </div>
            <div class="hud-notices">
              <div id="stage-clear" class="stage-award" role="status" hidden>
                <span>풍경</span><strong id="clear-postcard"></strong><span id="clear-stars"></span>
              </div>
              <div id="entrance" class="entrance" role="status" hidden></div>
              <p class="wind-hint" id="wind-hint" hidden>블록 주변에 흐르는 바람을 살펴보세요.</p>
              <p id="hint" class="hint" hidden>좌우로 움직이고, 탭해서 떨어뜨리세요.</p>
            </div>
          </section>
          <section class="overlay result" id="result" aria-labelledby="result-score" hidden>
            <div class="result-title">
              <span class="result-eyebrow" id="result-label">완성된 탑</span>
              <h2 id="result-score">0</h2>
              <p class="result-best" id="best-line">최고 기록 <strong id="result-best">0</strong></p>
              ${key('inspect', 'utility inspect', '탑 확대', 'inspect')}
              <label class="tower-range" id="result-range-row" hidden>탑의 위치 <input id="result-range" type="range" min="0" max="100" value="61" aria-label="확대된 탑의 높이"></label>
            </div>
            <div class="result-actions">
              <p id="result-zone" class="result-zone"></p>
              <p id="result-award" class="result-award" hidden></p>
              <dl class="stats">
                <div><dt>높이</dt><dd id="result-height">0</dd></div>
                <div><dt>Perfect</dt><dd id="result-perfect">0</dd></div>
                <div><dt>최대 연속</dt><dd id="result-streak">0</dd></div>
                <div><dt>스타일</dt><dd id="result-style">0</dd></div>
              </dl>
              <span class="share-status" role="status" id="share-status" hidden></span>
              ${key('restart', 'primary', '다시 플레이', 'result-restart')}
              <div class="result-links">${key('save-tower', 'secondary', '탑 저장', 'save-tower')}${key('share', 'secondary', '공유')}${key('home', 'secondary', '홈으로')}</div>
            </div>
          </section>
          <section class="modal" id="paused" role="dialog" aria-modal="true" aria-labelledby="paused-title" hidden>
            <div class="card">
              <h2 id="paused-title">일시정지</h2>
              ${key('resume', 'primary', '계속하기')}
              ${key('restart', 'secondary', '다시 시작', 'pause-restart')}
              ${key('home', 'utility', '홈으로')}
            </div>
          </section>
          <section class="modal" id="settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" hidden>
            <div class="card settings-card">
              <h2 id="settings-title">설정</h2>
              ${key('music', 'secondary toggle-row', '<span>배경음악</span><span></span>', 'music')}
              ${slider('musicVolume', '음악 음량', DEFAULT_MUSIC_VOLUME)}
              ${key('sound', 'secondary toggle-row', '<span>효과음</span><span></span>', 'sound')}
              ${slider('effectsVolume', '효과음 음량', DEFAULT_EFFECTS_VOLUME)}
              <div class="settings-toggles">
                ${key('motion', 'secondary toggle-row', '<span>모션 감소</span><span></span>', 'motion')}
                ${key('vibration', 'secondary toggle-row', '<span>진동</span><span></span>', 'vibration')}
              </div>
              ${key('guide', 'secondary', '인터랙티브 가이드')}
              ${key('help', 'secondary', '환경과 블록 도움말')}
              ${key('export', 'utility', '플레이 데이터 JSON 내보내기')}
              ${key('close', 'utility', '닫기')}
              <footer class="build-info" aria-label="앱 버전과 빌드"><span>DROP v${APP_VERSION}</span><code>${BUILD_ID}</code></footer>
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
    this.timer = get('aim-timer')
    this.bonus = get('timer-bonus')
    this.settings = get('settings')
    this.hint = get('hint')
    this.zone = get('hud-zone')
    this.entrance = get('entrance')
    this.stageClear = get('stage-clear')
    this.windHint = get('wind-hint')
    this.resultZone = get('result-zone')
    this.resultStyle = get('result-style')
    this.legacy = get('home-legacy')
    this.reached = get('home-reached')
    this.feedback = get('feedback')
    this.grade = get('landing-grade')
    this.combo = get('landing-combo')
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
    root.addEventListener('input', event => {
      const input = event.target
      if (input instanceof HTMLInputElement && (input.dataset.volume === 'musicVolume' || input.dataset.volume === 'effectsVolume')) {
        setVolume?.(input.dataset.volume, input.valueAsNumber)
      }
    })
  }

  get configuring() { return this.settingsOpen }

  configure(open: boolean) {
    this.settingsOpen = open
    this.settings.hidden = !open
  }

  guideNotice(open: boolean, returning: boolean) {
    this.get('guide-notice').hidden = !open
    this.text('guide-notice-text', returning ? '인터랙티브 가이드가 생겼어요.' : '블록을 먼저 연습해 볼까요?')
  }

  toast(message: string) {
    this.shareStatus.textContent = message
    this.shareStatus.hidden = false
    clearTimeout(this.shareTimer)
    this.shareTimer = setTimeout(() => { this.shareStatus.hidden = true }, 2400)
  }

  private get<T extends HTMLElement = HTMLElement>(id: string) { return this.root.querySelector<T>(`#${id}`)! }
  private text(id: string, value: string) { this.get(id).textContent = value }

  update(game: Game, best: number, homeBest: number, tutorial: boolean, settings: Settings, canContinue: boolean, archive?: Archive,
    journey?: JourneyUi, libraryOpen = false) {
    const wind = windSignal(game.active?.flight)
    const zone = WORLDS[game.isJourney ? game.stage : game.zone]
    const signature = [game.phase, game.score, game.session.mode, game.perfect, game.maxStreak, game.style,
      best, homeBest, tutorial, settings.sound, settings.vibration, settings.musicVolume, settings.effectsVolume, canContinue, this.settingsOpen, game.nearRecord,
      wind?.direction, wind?.strength, archive?.zone, archive?.best, archive?.previous, archive?.hasCheckpoint, libraryOpen, journey?.resumable,
      journey?.motion, journey?.music, journey?.inspecting, game.lastStageClear?.at,
      game.choices?.small.width, game.choices?.large.width].join(',')
    if (this.signature !== signature) {
      this.signature = signature
      this.home.hidden = game.phase !== 'HOME'
      this.result.hidden = game.phase !== 'RESULT'
      this.hud.hidden = !this.home.hidden || !this.result.hidden
      this.paused.hidden = game.phase !== 'PAUSED'
      this.settings.hidden = !this.settingsOpen
      this.hint.textContent = game.aimTimer ? '좌우로 움직이고, 빛이 사라지기 전에 탭하세요.' : '좌우로 움직이고, 탭해서 떨어뜨리세요.'
      this.get('journey').querySelector('small')!.textContent = journey?.resumable ? '여정 이어가기' : '하늘을 향한 여정'
      const progress = this.get('stage-dots')
      progress.hidden = !game.isJourney
      if (game.isJourney) {
        progress.setAttribute('aria-label', `스테이지 ${game.stage + 1} · ${game.stageProgress}/8`)
        Array.from(progress.children).forEach((dot, index) => dot.classList.toggle('filled', index < game.stageProgress))
      }
      this.get('choice').hidden = game.phase !== 'CHOOSING'
      if (game.choices) for (const kind of ['small', 'large'] as const) {
        const block = game.choices[kind]
        const sample = this.get('choice').querySelector<HTMLElement>(`[data-action="${kind}"] i`)!
        const colors = material(block.n, block.flight?.weight)
        sample.style.width = `${100 * block.width / game.choices.large.width}%`
        sample.style.setProperty('--material', colors.face)
        sample.style.setProperty('--lip', colors.lip)
        sample.style.setProperty('--side', colors.dark)
      }
      if (game.lastStageClear) {
        const { stage, stars } = game.lastStageClear
        this.text('clear-postcard', WORLDS[stage].postcard)
        this.text('clear-stars', stageStars(stars))
        this.get('clear-stars').setAttribute('aria-label', `별 ${stars}개`)
      }
      this.resumeGame.hidden = !canContinue
      this.bestHome.textContent = String(homeBest)
      this.bestHud.textContent = this.bestResult.textContent = String(best)
      this.score.textContent = this.resultScore.textContent = String(game.score)
      this.resultHeight.textContent = String(game.height)
      this.resultPerfect.textContent = String(game.perfect)
      this.resultStreak.textContent = String(game.maxStreak)
      this.mode.textContent = game.isJourney ? `JOURNEY ${game.stage + 1}/6` : modeLabel(game.session.mode)
      this.bestHud.hidden = game.isJourney
      this.get('best-line').hidden = game.isJourney
      this.get('inspect').hidden = game.score === 0
      this.get('save-tower').hidden = game.score === 0
      this.text('inspect', journey?.inspecting ? '전체 탑' : '탑 확대')
      this.get('result-range-row').hidden = !journey?.inspecting
      const completed = game.isJourney && game.score === STAGE_SIZE * WORLDS.length
      this.resultZone.hidden = completed
      const resultAward = this.get('result-award')
      resultAward.hidden = !completed || !game.lastStageClear?.final
      if (completed && game.lastStageClear) resultAward.textContent = `${WORLDS[game.lastStageClear.stage].postcard} · ${stageStars(game.lastStageClear.stars)}`
      this.text('result-label', completed ? '여정 완료' : '완성된 탑')
      this.text('result-restart', game.isJourney ? completed ? '마지막 스테이지 다시 플레이' : '이 스테이지 재도전' : '다시 플레이')
      this.text('pause-restart', game.isJourney ? '이 스테이지 재도전' : '다시 시작')
      this.zone.textContent = zone.label
      this.score.classList.toggle('record-near', game.nearRecord)
      this.resultStyle.textContent = game.style.toLocaleString('ko-KR')
      const next = ZONES[game.zone + 1]
      this.resultZone.textContent = game.isJourney ? `${zone.label} · 스테이지 ${game.stage + 1}`
        : next ? `${zone.name} · ${WORLDS[game.zone + 1].name}까지 ${next.start - 1 - game.score}개` : `${zone.name} 도달`
      this.legacy.hidden = !archive || (!archive.best && !archive.hasCheckpoint)
      if (archive) this.legacy.textContent = archive.best ? `v1 BEST ${archive.best}` : 'v1 진행 기록 보관됨'
      const previous = this.get('home-previous')
      previous.hidden = !archive?.previous
      if (archive?.previous) previous.textContent = `이전 BEST ${archive.previous}`
      this.reached.hidden = !archive?.zone
      if (archive?.zone) this.reached.textContent = `최고 도달 · ${ZONES[archive.zone].name}`
      this.text('wind-label', wind ? `${wind.direction < 0 ? '왼쪽' : '오른쪽'}으로 부는 ${['약한', '보통', '강한'][wind.strength - 1]} 바람` : '')
      this.toggle(this.get<HTMLButtonElement>('music'), journey?.music ?? true)
      this.toggle(this.get<HTMLButtonElement>('motion'), journey?.motion ?? false)
      this.toggle(this.sound, settings.sound)
      this.toggle(this.vibration, settings.vibration)
      for (const [id, volume] of [['musicVolume', settings.musicVolume ?? DEFAULT_MUSIC_VOLUME],
        ['effectsVolume', settings.effectsVolume ?? DEFAULT_EFFECTS_VOLUME]] as const) {
        this.get<HTMLInputElement>(id).value = String(volume)
        this.text(`${id}-value`, `${volume}%`)
      }
      const overlay = this.settingsOpen ? this.settings : game.phase === 'PAUSED' ? this.paused : undefined
      this.home.inert = this.hud.inert = this.result.inert = Boolean(overlay) || libraryOpen
      this.settings.inert = libraryOpen
      if (this.visible !== overlay) {
        overlay?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
        this.visible = overlay
      }
    }

    this.updateTimer(game)
    const land = game.landing
    const elapsed = land ? game.time - land.at : Infinity
    const award = game.lastStageClear
    const awardElapsed = award ? game.time - award.at : Infinity
    const showAward = !this.hud.hidden && awardElapsed < 1500
    this.stageClear.hidden = !showAward
    if (showAward) this.stageClear.style.opacity = String(clamp((1500 - awardElapsed) / 260, 0, 1))
    const arrival = !this.hud.hidden && !game.isJourney && !!land?.zoneUp && elapsed < 1700
    this.entrance.hidden = !arrival
    if (arrival) {
      const text = `${zone.name} 진입`
      if (this.entrance.textContent !== text) this.entrance.textContent = text
      this.entrance.style.opacity = String(clamp((1700 - elapsed) / 220, 0, 1))
    }
    const showHelp = !showAward && !arrival && game.scenePhase === 'AIMING'
    this.hint.hidden = !showHelp || !tutorial || game.score > 0
    this.windHint.hidden = !showHelp || !journey?.windHint || !wind || !this.hint.hidden
    const show = !this.hud.hidden && Boolean(land) && elapsed < 620 && (land?.grade === 'FAIL' || land?.block.n !== 1)
    this.feedback.hidden = !show
    if (land && show) {
      const combo = game.rules.version === 1 ? 'PERFECT' : 'COMBO'
      const caption = land.newRecord ? 'NEW BEST' : land.near ? 'CLOSE CALL'
        : land.outside ? '화면 밖으로 벗어났어요' : land.grade === 'FAIL' ? 'MISSED' : land.grade
      if (this.grade.textContent !== caption) this.grade.textContent = caption
      this.combo.hidden = land.grade !== 'PERFECT' || land.streak < 3
      const streak = this.combo.hidden ? '' : `${combo} ×${land.streak}`
      if (this.combo.textContent !== streak) this.combo.textContent = streak
      this.feedback.className = `feedback ${land.newRecord ? 'new-record' : land.near ? 'near' : land.grade.toLowerCase()}`
      this.feedback.style.opacity = String(clamp((620 - elapsed) / 190, 0, 1))
      this.feedback.style.transform = journey?.motion ? 'none' : `translateY(${(-elapsed / 82).toFixed(2)}px)`
    }
  }

  private updateTimer(game: Game) {
    const timer = game.aimTimer
    const spent = game.scenePhase === 'FALLING' && game.lastDropTiming?.automatic && game.phaseTime < 190
    this.timer.hidden = !timer && !spent
    if (!timer) {
      this.bonus.hidden = true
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
    this.bonus.hidden = !timer.bonus || game.time - game.aimStartedAt > 610
    const seconds = Math.ceil(timer.remaining / 1000)
    if (bandChanged || this.timerSeconds !== seconds || this.timerMax !== timer.limit) {
      this.timerSeconds = seconds
      this.timerMax = timer.limit
      this.timer.setAttribute('aria-valuemax', String(timer.limit))
      this.timer.setAttribute('aria-valuenow', String(Math.round(timer.remaining)))
      this.timer.setAttribute('aria-valuetext', timer.grace ? '조준 준비' : `${seconds}초 남음`)
    }
  }

  private toggle(button: HTMLButtonElement, enabled: boolean) {
    button.setAttribute('aria-pressed', String(enabled))
    button.lastElementChild!.textContent = enabled ? 'ON' : 'OFF'
  }
}

const modeLabel = (mode: Mode) => mode === 'daily' ? 'DAILY BEST' : 'BEST'
