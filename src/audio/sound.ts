import { comboMilestone, type Block, type Flight, type Grade, type Weight } from '../engine/rules'
import { Score } from './music'
import { scheduleWind } from './wind-audio'

export type Settings = { sound: boolean; vibration: boolean; musicVolume?: number; effectsVolume?: number }
export const DEFAULT_MUSIC_VOLUME = 35
export const DEFAULT_EFFECTS_VOLUME = 80
const MUSIC_TRIM = 1.7
type Accent = { newRecord?: boolean; zoneUp?: boolean; nearRecord?: boolean; weight?: Weight; stars?: number }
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
      const root = 337 * 2 ** (Math.min(streak, 20) / 23)
      const milestone = comboMilestone(streak)
      return [
        { from: 220, to: 100, gain: .27, delay: 0, duration: .14 },
        ...[1, 1.5, 2, ...(streak >= 20 && milestone ? [2.5, 3, 4] : milestone ? [2.5, 3] : [])].map((ratio, i) => ({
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

export function scheduleLanding(context: BaseAudioContext, grade: Grade, streak: number, time: number, accent: Accent = {},
  output = context.destination as AudioNode) {
  const tones = landingTones(grade, streak)
  if (grade !== 'FAIL' && accent.nearRecord) tones.push({ from: 137, to: 122, gain: .065, delay: .045, duration: .22 })
  if (grade !== 'FAIL' && accent.weight === 'heavy') {
    tones[0].from *= .72
    tones[0].to *= .7
    tones[0].duration *= 1.35
  } else if (grade !== 'FAIL' && accent.weight === 'light') {
    tones.push({ from: 1046, to: 1008, gain: .035, delay: .015, duration: .29 })
  }
  if (accent.stars) {
    const notes = [392, 523, 659, 784, 1046].slice(0, accent.stars + 2)
    notes.forEach((note, i) => tones.push({ from: note, to: note * .998, gain: .062, delay: .08 + i * .068, duration: .43 }))
  } else if (accent.zoneUp || accent.newRecord) {
    const notes = accent.newRecord ? [392, 523, 659, 784] : [349, 523, 698]
    notes.forEach((note, i) => tones.push({ from: note, to: note * .99, gain: .085, delay: .045 + i * .044, duration: .23 }))
  }
  scheduleTones(context, tones, time, output)
}

function scheduleTones(context: BaseAudioContext, tones: Tone[], time: number, output: AudioNode) {
  for (const tone of tones) {
    const now = time + tone.delay
    const oscillator = context.createOscillator()
    const envelope = context.createGain()
    oscillator.frequency.setValueAtTime(tone.from, now)
    oscillator.frequency.exponentialRampToValueAtTime(tone.to, now + tone.duration)
    envelope.gain.setValueAtTime(.0001, now)
    envelope.gain.exponentialRampToValueAtTime(tone.gain, now + .008)
    envelope.gain.exponentialRampToValueAtTime(.0001, now + tone.duration)
    oscillator.connect(envelope).connect(output)
    oscillator.start(now)
    oscillator.stop(now + tone.duration)
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect() }
  }
}

export function scheduleWarning(context: BaseAudioContext, band: 1 | 2, at: number, output = context.destination as AudioNode) {
  const note = band === 2 ? 587 : 440
  scheduleTones(context, [{ from: note, to: note * .94, gain: band === 2 ? .13 : .08, delay: 0, duration: .095 }], at, output)
}

export class SoundMix {
  readonly score: Score
  private readonly musicLevel: GainNode
  private readonly effectsLevel: GainNode
  private readonly musicDuck: GainNode
  private readonly windDuck: GainNode
  private duckPriority = 0
  private duckUntil = 0
  private stopWind?: () => void
  private music = -1
  private effects = -1

  constructor(private readonly context: BaseAudioContext) {
    const limit = context.createDynamicsCompressor()
    limit.threshold.value = -7
    limit.knee.value = 9
    limit.ratio.value = 8
    limit.attack.value = .003
    limit.release.value = .16
    const master = context.createGain()
    master.gain.value = .88
    limit.connect(master).connect(context.destination)
    this.musicLevel = context.createGain()
    this.effectsLevel = context.createGain()
    this.musicDuck = context.createGain()
    this.windDuck = context.createGain()
    this.musicDuck.connect(this.musicLevel).connect(limit)
    this.windDuck.connect(this.effectsLevel).connect(limit)
    this.score = new Score(context, this.musicDuck)
    this.levels(DEFAULT_MUSIC_VOLUME, DEFAULT_EFFECTS_VOLUME, context.currentTime)
  }

  levels(music: number, effects: number, at: number) {
    if (this.music !== music) {
      const level = music / 100 * MUSIC_TRIM
      if (this.music < 0) this.musicLevel.gain.setValueAtTime(level, at)
      else this.musicLevel.gain.setTargetAtTime(level, at, .025)
      this.music = music
    }
    if (this.effects !== effects) {
      if (this.effects < 0) this.effectsLevel.gain.setValueAtTime(effects / 100, at)
      else this.effectsLevel.gain.setTargetAtTime(effects / 100, at, .015)
      this.effects = effects
    }
  }

  land(grade: Grade, streak: number, at: number, accent?: Accent) {
    this.duck(at, 1)
    scheduleLanding(this.context, grade, streak, at, accent, this.effectsLevel)
  }

  warn(band: 1 | 2, at: number) {
    this.duck(at, 2)
    scheduleWarning(this.context, band, at, this.effectsLevel)
  }

  wind(flight: Flight, at: number, live = false) {
    if (live) this.stopAirflow()
    const stop = scheduleWind(this.context, this.windDuck, flight, at)
    if (live) this.stopWind = stop
  }

  stopAirflow() {
    this.stopWind?.()
    this.stopWind = undefined
  }

  private duck(at: number, priority: number) {
    if (at < this.duckUntil && priority < this.duckPriority) return
    const strong = priority === 2
    this.duckPriority = priority
    this.duckUntil = at + (strong ? .36 : .29)
    for (const [param, gain] of [[this.musicDuck.gain, strong ? .37 : .66], [this.windDuck.gain, strong ? .18 : .48]] as const) {
      param.cancelScheduledValues(at)
      param.setTargetAtTime(gain, at, .009)
      param.setTargetAtTime(1, this.duckUntil, .075)
    }
  }
}

export class Feedback {
  private context?: AudioContext
  private mix?: SoundMix
  private shown?: Block
  constructor(readonly settings: Settings, private readonly musicEnabled = () => false,
    private readonly landingHaptic: (grade: Grade) => void = (grade: Grade) => navigator.vibrate?.(grade === 'FAIL' ? 29 : grade === 'PERFECT' ? 19 : 9),
    private readonly stopHaptics: () => void = () => navigator.vibrate?.(0)) {}

  unlock() {
    if (!this.settings.sound && !this.musicEnabled()) return
    try {
      const Safari = window as typeof window & { webkitAudioContext?: typeof AudioContext }
      const Context = window.AudioContext || Safari.webkitAudioContext
      if (Context) {
        this.context ??= new Context()
        this.mix ??= new SoundMix(this.context)
      }
      if (this.context?.state === 'suspended') void this.context.resume().catch(() => undefined)
    } catch { /* Audio is optional on this browser. */ }
  }

  play(grade: Grade, streak: number, accent?: Accent) {
    if (this.settings.sound && this.context?.state === 'running') this.mix?.land(grade, streak, this.context.currentTime, accent)
    if (this.settings.vibration) this.landingHaptic(grade)
  }

  warn(band: 1 | 2) {
    if (this.settings.sound && this.context?.state === 'running') this.mix?.warn(band, this.context.currentTime)
  }

  showBlock(block?: Block) {
    if (!block || block === this.shown) return
    if (block.flight?.wind && this.settings.sound && this.context?.state !== 'running') return
    this.shown = block
    if (block.flight?.wind && this.settings.sound && this.context?.state === 'running') {
      this.mix?.wind(block.flight, this.context.currentTime, true)
    }
  }

  atmosphere(zone?: number) {
    const context = this.context
    if (!context || !this.mix || context.state !== 'running') return
    const now = context.currentTime
    const music = this.musicEnabled() ? this.settings.musicVolume ?? DEFAULT_MUSIC_VOLUME : 0
    const effects = this.settings.sound ? this.settings.effectsVolume ?? DEFAULT_EFFECTS_VOLUME : 0
    this.mix.levels(music, effects, now)
    this.mix.score.change(music > 0 ? zone : undefined, now)
    this.mix.score.fill(now)
  }

  pause() {
    this.mix?.stopAirflow()
    if (this.context?.state === 'running') {
      this.mix?.score.stop(this.context.currentTime)
      void this.context.suspend().catch(() => undefined)
    }
    if (this.settings.vibration) this.stopHaptics()
  }
}
