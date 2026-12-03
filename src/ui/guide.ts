import type { Feedback } from '../audio/sound'
import type { Game } from '../engine/game'
import { LESSONS, OPTIONS, preparePractice } from '../engine/practice'
import { PointerInput } from '../input/pointer'
import { Scene } from '../render/scene'
import { windSignal } from '../render/wind'

const NOTICE_KEY = 'drop.guide.notice.v1'

export class Guide {
  private readonly panel = document.createElement('section')
  private readonly scene: Scene
  private readonly input: PointerInput
  private game?: Game
  private world = 0
  private lesson = 0
  private option = 0
  private last = 0
  private drawn = ''
  private placed = false
  private focusBack?: HTMLElement
  notice = true

  constructor(private readonly stage: HTMLElement, private readonly feedback: Feedback, private readonly driver?: Storage) {
    try { this.notice = driver?.getItem(NOTICE_KEY) !== 'seen' } catch { /* Storage is optional. */ }
    this.panel.className = 'guide-panel'
    this.panel.setAttribute('role', 'dialog')
    this.panel.setAttribute('aria-modal', 'true')
    this.panel.setAttribute('aria-labelledby', 'guide-title')
    this.panel.hidden = true
    this.panel.innerHTML = `
      <canvas class="guide-scene" aria-label="가이드 블록 연습 영역"></canvas>
      <header class="guide-header">
        <div class="guide-navline"><span id="guide-progress"></span><button type="button" data-guide="close" class="utility">가이드 닫기</button></div>
        <h2 id="guide-title" tabindex="-1"></h2><p id="guide-copy"></p>
        <div id="guide-clock" class="guide-clock" hidden><span aria-hidden="true"><i></i></span><small>6초 + PERFECT 1초</small></div>
      </header>
      <div class="guide-bottom">
        <output id="guide-result" aria-live="polite"></output>
        <div class="guide-options" id="guide-options" role="group" aria-label="비교할 블록"></div>
        <button type="button" class="utility guide-retry" data-guide="retry">다시 연습</button>
        <nav aria-label="가이드 페이지">
          <button type="button" class="secondary" data-guide="prev">이전</button>
          <button type="button" class="primary" data-guide="next">다음</button>
        </nav>
      </div>`
    const canvas = this.panel.querySelector('canvas')!
    this.scene = new Scene(canvas)
    this.input = new PointerInput(canvas, {
      canAim: () => this.openNow && !this.placed && this.game?.phase === 'AIMING',
      scale: () => this.scene.scale,
      touch: () => this.feedback.unlock(),
      move: dx => this.game?.aimBy(dx),
      drop: () => this.game?.drop(),
    })
    this.panel.addEventListener('click', event => {
      const control = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-guide]')
      if (!control) return
      this.feedback.unlock()
      const action = control.dataset.guide
      if (action === 'close' || (action === 'next' && this.lesson === LESSONS.length - 1)) this.close()
      else if (action === 'next') this.enter(this.lesson + 1)
      else if (action === 'prev') this.enter(this.lesson - 1)
      else if (action === 'retry') this.enter(this.lesson, this.option, false)
      else if (action === 'option') this.enter(this.lesson, Number(control.value), false)
    })
    this.panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); this.close() }
    })
  }

  get openNow() { return !this.panel.hidden }
  get musicWorld() { return this.world }

  dismissNotice() {
    if (!this.notice) return
    this.notice = false
    try { this.driver?.setItem(NOTICE_KEY, 'seen') } catch { /* Storage is optional. */ }
  }

  open() {
    this.dismissNotice()
    this.focusBack = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    this.stage.append(this.panel)
    this.panel.hidden = false
    this.feedback.unlock()
    this.enter(0)
  }

  close() {
    this.input.reset()
    this.game = undefined
    this.panel.hidden = true
    this.panel.remove()
    this.feedback.quietWind()
    requestAnimationFrame(() => {
      const target = this.focusBack
      if (target?.getClientRects().length) target.focus({ preventScroll: true })
      else this.stage.querySelector<HTMLElement>('.archives [data-action="guide"]')?.focus({ preventScroll: true })
    })
  }

  draw(now: number, scale: number, reduceMotion: boolean) {
    const game = this.game
    if (!game || !this.openNow) return
    const elapsed = document.hidden ? 0 : Math.max(0, now - this.last)
    this.last = now
    game.tick(elapsed)
    if (!this.placed && game.phase === 'AIMING' && !document.hidden) this.feedback.showBlock(game.active)
    if (this.scene.scale !== scale) { this.scene.resize(scale); this.drawn = '' }
    this.scene.reduceMotion = reduceMotion
    const animated = !reduceMotion && (Boolean(game.active?.flight?.wind) || this.world === 3)
    const drawn = [game.phase, game.score, game.active?.x, game.active?.bottom,
      game.landing && game.time - game.landing.at < 680 ? game.time : '',
      animated ? Math.floor(game.time / 32) : '', reduceMotion].join(',')
    if (drawn === this.drawn) return
    this.scene.draw(game, false, this.world)
    this.drawn = drawn
  }

  private enter(lesson: number, option = 0, focusTitle = true) {
    if (!LESSONS[lesson]) return
    this.input.reset()
    this.feedback.quietWind()
    this.lesson = lesson
    this.option = option
    const { game, world } = preparePractice(lesson, option)
    this.game = game
    this.world = world
    this.placed = false
    this.last = performance.now()
    this.drawn = ''
    this.get('guide-progress').textContent = `가이드 ${lesson + 1} / ${LESSONS.length}`
    this.get('guide-title').textContent = LESSONS[lesson].title
    this.get('guide-copy').textContent = LESSONS[lesson].copy
    this.get('guide-clock').hidden = lesson !== 2
    this.get('guide-clock').classList.remove('bonus')
    this.panel.dataset.lesson = String(lesson + 1)
    const result = this.get('guide-result')
    result.textContent = this.readyHint(lesson, game)
    this.renderOptions(lesson, option)
    this.button('prev').disabled = lesson === 0
    this.button('next').textContent = lesson === LESSONS.length - 1 ? '마치기' : '다음'
    game.onLanding = land => {
      this.placed = true
      this.feedback.play(land.grade, land.streak, { weight: land.block.flight?.weight }, true)
      if (land.grade === 'FAIL') result.textContent = '다시 연습할 수 있어요.'
      else if (land.grade === 'PERFECT') result.textContent = lesson === 2 ? 'PERFECT · 다음 조준에 +1s' : 'PERFECT'
      else result.textContent = '착지했어요.'
      this.get('guide-clock').classList.toggle('bonus', land.grade === 'PERFECT')
    }
    if (focusTitle) this.get('guide-title').focus({ preventScroll: true })
    else this.panel.querySelector<HTMLButtonElement>('button[data-guide="option"][aria-pressed="true"]')?.focus({ preventScroll: true })
    this.feedback.showBlock(game.active)
  }

  private readyHint(lesson: number, game: Game) {
    if (lesson === 4) {
      const wind = windSignal(game.active?.flight)
      if (wind) return `${wind.direction < 0 ? '← 왼쪽' : '오른쪽 →'} · ${['약한', '보통', '강한'][wind.strength - 1]} 바람`
    }
    if (lesson === 5 || lesson === 6) return `낙하 ${(game.fallDuration / 1000).toFixed(2)}초`
    return '화면을 탭해서 떨어뜨리세요.'
  }

  private renderOptions(lesson: number, option: number) {
    const menu = this.get('guide-options')
    menu.replaceChildren(...(OPTIONS[lesson] ?? []).map((label, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'secondary'
      button.dataset.guide = 'option'
      button.value = String(index)
      button.setAttribute('aria-pressed', String(index === option))
      button.textContent = label
      return button
    }))
    menu.hidden = menu.childElementCount === 0
  }

  private get(id: string) { return this.panel.querySelector<HTMLElement>(`#${id}`)! }
  private button(action: string) { return this.panel.querySelector<HTMLButtonElement>(`button[data-guide="${action}"]`)! }
}
