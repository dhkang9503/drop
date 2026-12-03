import type { Grade } from '../engine/rules'

export type Settings = { sound: boolean; vibration: boolean }
type Tone = { from: number; to: number; gain: number; delay: number; duration: number }

export function landingTones(grade: Grade, streak: number): Tone[] {
  switch (grade) {
    case 'OK': return [
      { from: 170, to: 82, gain: .31, delay: 0, duration: .13 },
      { from: 465, to: 326, gain: .08, delay: .002, duration: .085 },
    ]
    case 'GREAT': return [
      { from: 201, to: 109, gain: .28, delay: 0, duration: .15 },
      { from: 630, to: 506, gain: .115, delay: .004, duration: .14 },
    ]
    case 'PERFECT': {
      const root = 348 * 2 ** (Math.min(streak, 10) / 14)
      const milestone = [3, 5, 10].includes(streak)
      return [
        { from: 220, to: 100, gain: .27, delay: 0, duration: .14 },
        ...[1, 1.5, 2, ...(milestone ? [2.5, 3] : [])].map((ratio, i) => ({
          from: root * ratio, to: root * ratio * .996, gain: .125 / (1 + i * .27),
          delay: .01 + i * .018, duration: .26 + i * .045,
        })),
      ]
    }
    case 'FAIL': return [
      { from: 144, to: 50, gain: .24, delay: 0, duration: .31 },
      { from: 104, to: 57, gain: .1, delay: .09, duration: .28 },
    ]
  }
}

export function scheduleLanding(context: BaseAudioContext, grade: Grade, streak: number, time: number) {
  for (const tone of landingTones(grade, streak)) {
    const now = time + tone.delay
    const oscillator = context.createOscillator()
    const envelope = context.createGain()
    oscillator.frequency.setValueAtTime(tone.from, now)
    oscillator.frequency.exponentialRampToValueAtTime(tone.to, now + tone.duration)
    envelope.gain.setValueAtTime(.0001, now)
    envelope.gain.exponentialRampToValueAtTime(tone.gain, now + .008)
    envelope.gain.exponentialRampToValueAtTime(.0001, now + tone.duration)
    oscillator.connect(envelope).connect(context.destination)
    oscillator.start(now)
    oscillator.stop(now + tone.duration)
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect() }
  }
}

export class Feedback {
  private context?: AudioContext
  constructor(readonly settings: Settings) {}

  unlock() {
    if (!this.settings.sound) return
    try {
      const Safari = window as typeof window & { webkitAudioContext?: typeof AudioContext }
      const Context = window.AudioContext || Safari.webkitAudioContext
      if (Context) this.context ??= new Context()
      if (this.context?.state === 'suspended') void this.context.resume().catch(() => undefined)
    } catch { /* Audio is optional on this browser. */ }
  }

  play(grade: Grade, streak: number) {
    if (this.settings.sound && this.context?.state === 'running') {
      scheduleLanding(this.context, grade, streak, this.context.currentTime)
    }
    if (this.settings.vibration && typeof navigator.vibrate === 'function') {
      navigator.vibrate(grade === 'FAIL' ? 29 : grade === 'PERFECT' ? 19 : 9)
    }
  }

  pause() {
    if (this.context?.state === 'running') void this.context.suspend().catch(() => undefined)
    if (this.settings.vibration) navigator.vibrate?.(0)
  }
}
