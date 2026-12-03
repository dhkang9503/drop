export const MUSIC_BPM = 68
export const CROSSFADE_SECONDS = 1.5
const BEAT = 60 / MUSIC_BPM
const BAR = 4 * BEAT

// An eight-bar phrase in D minor. The same melody and harmonic rhythm carry into every world.
const CHORDS = [
  [50, 57, 60, 64, 65], [46, 53, 57, 60, 65], [53, 60, 65, 67, 69], [48, 55, 60, 64, 67],
  [50, 57, 60, 64, 65], [46, 53, 57, 60, 62], [55, 62, 65, 69, 70], [45, 52, 58, 61, 64],
] as const
const MELODY = [
  [[0, 69, 1.35], [1.5, 72, .8], [2.5, 74, 1.3]], [[.25, 72, 1.5], [2, 69, .95], [3.25, 65, .85]],
  [[.5, 67, .9], [1.75, 69, 1.2], [3.25, 72, .85]], [[0, 71, 1.2], [1.75, 67, 2.0]],
  [[.25, 69, 1.2], [1.75, 72, .8], [2.75, 76, 1.2]], [[0, 74, 1.3], [1.5, 72, 1.0], [2.75, 69, 1.05]],
  [[.25, 67, .9], [1.5, 70, 1.2], [3, 69, .9]], [[.25, 64, 1.1], [1.75, 61, .8], [2.75, 64, 1.05]],
] as const
const TEXTURE = [
  { keys: .15, pad: .032, bass: .069, resonance: .1, air: 0 },
  { keys: .13, pad: .058, bass: .061, resonance: .25, air: .008 },
  { keys: .12, pad: .07, bass: .048, resonance: .32, air: .018 },
  { keys: .10, pad: .093, bass: .047, resonance: .43, air: .029 },
  { keys: .084, pad: .11, bass: .066, resonance: .18, air: .011 },
  { keys: .11, pad: .10, bass: .052, resonance: .36, air: .027 },
] as const
const MIN = .0001
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

function note(context: BaseAudioContext, output: AudioNode, midi: number, at: number, duration: number,
  gain: number, attack: number, color: number, pan: number) {
  if (gain <= MIN) return
  const envelope = context.createGain()
  const end = at + duration
  envelope.gain.setValueAtTime(MIN, at)
  envelope.gain.exponentialRampToValueAtTime(gain, at + Math.min(attack, duration * .45))
  if (attack < .05) envelope.gain.exponentialRampToValueAtTime(gain * .36, at + duration * .38)
  envelope.gain.exponentialRampToValueAtTime(MIN, end)
  const position = typeof context.createStereoPanner === 'function' ? context.createStereoPanner() : undefined
  if (position) {
    position.pan.value = pan
    envelope.connect(position).connect(output)
  } else envelope.connect(output)
  for (const [ratio, level] of [[1, 1], [2.002, color * .25], [3.01, color * .075]]) {
    if (level < .002) continue
    const oscillator = context.createOscillator()
    const partial = context.createGain()
    oscillator.frequency.value = hz(midi) * ratio
    partial.gain.value = level
    oscillator.connect(partial).connect(envelope)
    oscillator.onended = () => {
      oscillator.disconnect()
      partial.disconnect()
      if (ratio === 1) { envelope.disconnect(); position?.disconnect() }
    }
    oscillator.start(at)
    oscillator.stop(end)
  }
}

export function scheduleBar(context: BaseAudioContext, output: AudioNode, zone: number, bar: number,
  at: number, earliest = 0) {
  const part = TEXTURE[zone] ?? TEXTURE[0]
  const phrase = bar % CHORDS.length
  const [bass, fifth, seventh, color, high] = CHORDS[phrase]
  const keys = (beat: number, midi: number, length: number, gain: number, pan: number) => {
    const time = at + beat * BEAT
    if (time >= earliest) note(context, output, midi, time, length * BEAT, gain, .012, part.resonance, pan)
  }
  keys(0, zone >= 4 ? bass - 12 : bass, 3.2, part.bass, -.19)
  keys(.75, fifth, 1.58, part.keys * .43, -.14)
  keys(2.25, seventh, 1.43, part.keys * .32, .14)
  keys(3.35, (phrase % 2 ? color : high), .88, part.keys * .28, .065)
  for (const [beat, midi, length] of MELODY[phrase]) keys(beat, midi, length + .25, part.keys, .22)
  if (phrase % 2 === 0) keys(2.82, high + 12, .98, part.air, .52)

  const start = Math.max(at, earliest)
  const remaining = BAR * 1.3 + at - start
  if (remaining > .36) {
    for (const [i, midi] of [zone >= 4 ? fifth - 12 : fifth, seventh, color, high].entries())
      note(context, output, midi, start, remaining, part.pad / (1.7 + i * .42), .69, .06, (i - 1.5) * .28)
  }
}

type Layer = { zone: number; gain: GainNode; bar: number; until?: number }

export class Score {
  private origin?: number
  private active?: Layer
  private readonly retiring = new Set<Layer>()

  constructor(private readonly context: BaseAudioContext, private readonly output: AudioNode) {}

  change(zone: number | undefined, at: number) {
    if (this.active?.zone === zone) return
    if (this.active) {
      const previous = this.active
      const gain = previous.gain.gain
      if (typeof gain.cancelAndHoldAtTime === 'function') gain.cancelAndHoldAtTime(at)
      else { gain.cancelScheduledValues(at); gain.setValueAtTime(gain.value, at) }
      gain.linearRampToValueAtTime(0, at + CROSSFADE_SECONDS)
      previous.until = at + CROSSFADE_SECONDS
      this.retiring.add(previous)
      this.active = undefined
    }
    if (zone === undefined) return
    this.origin ??= at
    const gain = this.context.createGain()
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(1, at + CROSSFADE_SECONDS)
    gain.connect(this.output)
    this.active = { zone, gain, bar: Math.floor(Math.max(0, at - this.origin) / BAR) }
  }

  fill(at: number, through = at + .15) {
    for (const layer of this.retiring) {
      if (at >= layer.until!) {
        if (this.context.currentTime >= layer.until!) layer.gain.disconnect()
        this.retiring.delete(layer)
      }
      else this.schedule(layer, at, Math.min(through, layer.until!))
    }
    if (this.active) this.schedule(this.active, at, through)
  }

  stop(at: number) {
    this.change(undefined, at)
  }

  private schedule(layer: Layer, now: number, through: number) {
    const origin = this.origin!
    layer.bar = Math.max(layer.bar, Math.floor(Math.max(0, now - origin) / BAR))
    while (origin + layer.bar * BAR <= through) {
      const at = origin + layer.bar * BAR
      scheduleBar(this.context, layer.gain, layer.zone, layer.bar, at, now)
      layer.bar++
    }
  }
}
