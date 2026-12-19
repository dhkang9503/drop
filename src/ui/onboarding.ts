import { messages as m } from './messages'
import type { Game } from '../engine/game'
import { WIDTH } from '../engine/rules'
import { aimingCenterY } from '../render/scene'

export class Onboarding {
  private readonly arrows: HTMLElement
  private readonly finger: HTMLElement
  private readonly message: HTMLElement
  private readonly timerTip: HTMLElement
  private movedAt?: number
  private windBlock?: number

  constructor(hud: HTMLElement) {
    this.arrows = document.createElement('div')
    this.arrows.id = 'aim-arrows'
    this.arrows.innerHTML = '<i></i><i></i>'
    this.arrows.setAttribute('aria-hidden', 'true')
    this.finger = document.createElement('div')
    this.finger.id = 'aim-finger'
    this.finger.innerHTML = '<i></i>'
    this.finger.setAttribute('aria-hidden', 'true')
    this.message = document.createElement('p')
    this.message.id = 'aim-instruction'
    this.message.setAttribute('role', 'status')
    this.timerTip = document.createElement('p')
    this.timerTip.id = 'aim-timer-tip'
    this.timerTip.textContent = m.aimCountdown
    const tips = document.createElement('div')
    tips.className = 'aim-tips'
    for (const cue of [this.arrows, this.finger, this.message, this.timerTip]) cue.hidden = true
    tips.append(this.timerTip, this.message)
    hud.append(this.arrows, this.finger, tips)
  }

  start() {
    this.movedAt = undefined
    this.windBlock = undefined
  }

  move(at: number) { this.movedAt ??= at }

  update(game: Game, windTutorial: boolean, consumeWindTutorial: () => void) {
    const block = game.phase === 'AIMING' ? game.active : undefined
    if (block?.flight?.wind && windTutorial) {
      this.windBlock = block.n
      consumeWindTutorial()
    }
    const gesture = block?.n === 1
    const moved = this.movedAt !== undefined
    const leaving = gesture && this.movedAt !== undefined && game.time - this.movedAt < 160
    const announceWind = Boolean(block?.flight?.wind && this.windBlock === block.n && game.phaseTime < 1750)
    this.arrows.toggleAttribute('hidden', !(gesture && (!moved || leaving)))
    this.arrows.toggleAttribute('data-leaving', leaving)
    this.finger.toggleAttribute('hidden', !(gesture && moved))
    this.timerTip.hidden = !gesture || !game.aimTimer
    const message = gesture ? moved ? m.drop : m.swipe
      : announceWind ? m.wind : ''
    this.message.toggleAttribute('hidden', !message)
    if (this.message.textContent !== message) this.message.textContent = message
    if (gesture && block) {
      const half = block.width / 2 + 19
      this.arrows.style.setProperty('--arrow-left', `${block.x - half}px`)
      this.arrows.style.setProperty('--arrow-right', `${block.x + half}px`)
      this.arrows.style.top = `${aimingCenterY(block)}px`
      this.finger.style.left = `${Math.min(WIDTH - 24, Math.max(24, block.x))}px`
      this.finger.style.top = `${aimingCenterY(block) + block.height / 2 + 27}px`
    }
    return announceWind
  }
}
