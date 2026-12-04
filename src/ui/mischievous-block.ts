import { WIDTH } from '../engine/rules'

export const CAMEO_POLICIES = {
  web: { enabled: true, chance: 1, cooldownGames: 0, allowNewBest: true },
  app: { enabled: false, chance: .05, cooldownGames: 10, allowNewBest: false },
} as const

type CameoPolicy = { chance: number; cooldownGames: number; allowNewBest: boolean }

export function createCameoRoll(policy: CameoPolicy, random = Math.random) {
  let remaining = 0
  return (failed: boolean, newBest: boolean) => {
    if (remaining > 0) {
      remaining--
      return false
    }
    if (!failed || (newBest && !policy.allowNewBest) || random() >= policy.chance) return false
    remaining = policy.cooldownGames
    return true
  }
}

const artwork = `
<svg viewBox="0 0 72 54" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="cameo-face" x2="0" y2="1">
      <stop stop-color="#efb6ac"/>
      <stop offset="1" stop-color="#ce8d9f"/>
    </linearGradient>
    <linearGradient id="cameo-top" x2="1" y2="1">
      <stop stop-color="#ffdfb8"/>
      <stop offset="1" stop-color="#efb0a5"/>
    </linearGradient>
  </defs>
  <g stroke="#4c354c" stroke-width="1.4" stroke-linejoin="round">
    <path fill="#9d6587" d="M58 15 68 5V38Q68 41 65 43L57 50Z"/>
    <path fill="url(#cameo-face)" d="M5 15H58V46Q58 50 54 50H9Q5 50 5 46Z"/>
    <path fill="url(#cameo-top)" d="M5 15 14 6Q16 4 20 4H65Q70 4 67 8L58 17H9Q3 17 5 15Z"/>
  </g>
  <path d="M10 19H55" stroke="#ffdebf" stroke-opacity=".62" stroke-linecap="round"/>
  <g class="mischievous-block-face">
    <path d="M18 25Q21 22 26 24M35 23Q40 19 44 22" fill="none" stroke="#684158" stroke-width="1.6" stroke-linecap="round"/>
    <g class="mischievous-block-eyes">
      <path d="M17 30Q21 27 28 29Q27 34 22 34Q18 34 17 30ZM34 29Q39 26 46 28Q44 33 39 33Q35 33 34 29Z" fill="#fff0dc" stroke="#50334a" stroke-width="1.15"/>
      <path d="M23 29Q25 28 27 29L27 32Q25 34 23 32ZM40 28Q42 27 44 28L43 31Q41 33 40 31Z" fill="#50334a"/>
    </g>
    <path d="M28 39Q34 41 42 36Q39 43 34 43Q30 43 28 39Z" fill="#5b354f" stroke="#5b354f" stroke-linejoin="round"/>
    <path d="M42 36Q44 36 45 38" fill="none" stroke="#76435a" stroke-width="1.3" stroke-linecap="round"/>
  </g>
</svg>`

const duration = 1450

export class MischievousBlock {
  private element?: HTMLElement
  private readonly roll: ReturnType<typeof createCameoRoll>

  constructor(private readonly stage: HTMLElement, policy: CameoPolicy) {
    this.roll = createCameoRoll(policy)
  }

  roundEnd(failedX: number | undefined, newBest: boolean, reducedMotion: boolean) {
    if (!this.roll(failedX !== undefined, newBest) || failedX === undefined) return
    this.clear()
    const right = failedX < WIDTH / 2
    const element = document.createElement('div')
    element.className = 'mischievous-block'
    element.dataset.edge = right ? 'right' : 'left'
    element.setAttribute('aria-hidden', 'true')
    element.innerHTML = artwork
    this.stage.prepend(element)

    const direction = right ? 1 : -1
    const pose = (x: number, y: number, angle: number) =>
      `translate(${direction * x}px, ${y}px) rotate(${direction * angle}deg)`
    const hidden = pose(74, 8, 8)
    const frames = reducedMotion
      ? [{ opacity: 0 }, { opacity: 1, offset: .15 }, { opacity: 1, offset: .78 }, { opacity: 0 }]
      : [
        { transform: hidden, easing: 'cubic-bezier(.16,.85,.32,1)' },
        { transform: pose(3, 0, -6), offset: .22, easing: 'ease-in-out' },
        { transform: pose(7, 1, -3), offset: .44, easing: 'ease-in-out' },
        { transform: pose(4, -3, -5), offset: .54, easing: 'ease-in-out' },
        { transform: pose(8, 0, -3), offset: .64 },
        { transform: pose(8, 0, -3), offset: .83, easing: 'ease-in' },
        { transform: hidden },
      ]
    const animation = element.animate(frames, { duration, fill: 'both' })
    if (!reducedMotion) {
      element.querySelector('.mischievous-block-eyes')!.animate([
        { transform: 'scaleY(1)', offset: .41 },
        { transform: 'scaleY(.16)', offset: .46 },
        { transform: 'scaleY(1)', offset: .5 },
      ], { duration })
    }
    this.element = element
    void animation.finished.then(() => {
      if (this.element === element) this.clear()
    }, () => {})
  }

  clear() {
    this.element?.getAnimations({ subtree: true }).forEach(animation => animation.cancel())
    this.element?.remove()
    this.element = undefined
  }
}
