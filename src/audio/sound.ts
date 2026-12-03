import { comboMilestone, type Flight, type Grade, type Weight } from '../engine/rules'

export type Settings = { sound: boolean; vibration: boolean }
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

export function scheduleLanding(context: BaseAudioContext, grade: Grade, streak: number, time: number, accent: Accent = {}) {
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
  scheduleTones(context, tones, time)
}

function scheduleTones(context: BaseAudioContext, tones: Tone[], time: number) {
  for (const tone of tones) {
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

export function scheduleWarning(context: BaseAudioContext, band: 1 | 2, at: number) {
  const note = band === 2 ? 587 : 440
  scheduleTones(context, [{ from: note, to: note * .94, gain: band === 2 ? .085 : .048, delay: 0, duration: .095 }], at)
}

export class Feedback {
  private context?: AudioContext
  private noise?: AudioBuffer
  private ambience?: { gain: GainNode; sources: AudioScheduledSourceNode[]; zone: number }
  constructor(readonly settings: Settings, private readonly musicEnabled = () => false) {}

  unlock() {
    if (!this.settings.sound && !this.musicEnabled()) return
    try {
      const Safari = window as typeof window & { webkitAudioContext?: typeof AudioContext }
      const Context = window.AudioContext || Safari.webkitAudioContext
      if (Context) this.context ??= new Context()
      if (this.context?.state === 'suspended') void this.context.resume().catch(() => undefined)
    } catch { /* Audio is optional on this browser. */ }
  }

  play(grade: Grade, streak: number, accent?: Accent) {
    if (this.settings.sound && this.context?.state === 'running') {
      scheduleLanding(this.context, grade, streak, this.context.currentTime, accent)
    }
    if (this.settings.vibration && typeof navigator.vibrate === 'function') {
      navigator.vibrate(grade === 'FAIL' ? 29 : grade === 'PERFECT' ? 19 : 9)
    }
  }

  warn(band: 1 | 2) {
    if (this.settings.sound && this.context?.state === 'running') {
      scheduleWarning(this.context, band, this.context.currentTime)
    }
  }

  wind(flight: Flight) {
    if (this.settings.sound && this.context?.state === 'running') {
      const from = flight.inertial ? 116 : 174
      scheduleTones(this.context, [{ from, to: flight.inertial ? 129 : 92, gain: .04 + Math.abs(flight.wind) * .001,
        delay: 0, duration: flight.duration / 1000 }], this.context.currentTime)
    }
  }

  atmosphere(zone?: number) {
    const context = this.context
    if (!context) return
    const next = this.musicEnabled() ? zone : undefined
    if (this.ambience?.zone === next) return
    const now = context.currentTime
    const previous = this.ambience
    this.ambience = undefined
    if (previous) {
      previous.gain.gain.setTargetAtTime(.0001, now, .16)
      for (const source of previous.sources) source.stop(now + .92)
    }
    if (next === undefined) return
    const gain = context.createGain()
    gain.gain.value = .0001
    gain.gain.setTargetAtTime(.12, now, .28)
    gain.connect(context.destination)
    const sources: AudioScheduledSourceNode[] = []
    if (next <= 2) {
      if (!this.noise) {
        this.noise = context.createBuffer(1, Math.floor(context.sampleRate * 3.1), context.sampleRate)
        const samples = this.noise.getChannelData(0)
        for (let i = 1; i < samples.length; i++) samples[i] = (samples[i - 1] + .024 * (Math.random() * 2 - 1)) / 1.024
      }
      const air = context.createBufferSource()
      air.buffer = this.noise
      air.loop = true
      const filter = context.createBiquadFilter()
      filter.type = next === 2 ? 'bandpass' : 'lowpass'
      filter.frequency.value = [270, 168, 510][next]
      air.connect(filter).connect(gain)
      sources.push(air)
      air.onended = () => { air.disconnect(); filter.disconnect() }
    }
    const chords = [[294, 441], [96, 144], [196, 294], [147, 220, 330], [65.4, 98, 131], [130.8, 196, 293.7]]
    for (const [i, tone] of chords[next].entries()) {
      const oscillator = context.createOscillator()
      const voice = context.createGain()
      oscillator.frequency.value = tone
      oscillator.detune.value = i * 1.1
      voice.gain.value = (next < 3 ? .033 : .1) / (i + 1)
      oscillator.connect(voice).connect(gain)
      oscillator.onended = () => { oscillator.disconnect(); voice.disconnect() }
      sources.push(oscillator)
    }
    sources.at(-1)!.addEventListener('ended', () => gain.disconnect())
    for (const source of sources) source.start()
    this.ambience = { gain, sources, zone: next }
  }

  pause() {
    this.atmosphere()
    if (this.context?.state === 'running') void this.context.suspend().catch(() => undefined)
    if (this.settings.vibration) navigator.vibrate?.(0)
  }
}
