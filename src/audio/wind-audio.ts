import type { Flight } from '../engine/rules'
import { windSignal } from '../render/wind'

const buffers = new WeakMap<BaseAudioContext, AudioBuffer>()

function airflow(context: BaseAudioContext) {
  const cached = buffers.get(context)
  if (cached) return cached
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * .47), context.sampleRate)
  const samples = buffer.getChannelData(0)
  let random = 456789
  let smooth = 0
  for (let i = 0; i < samples.length; i++) {
    random = (Math.imul(1664525, random) + 1013904223) >>> 0
    const air = (random / 0x100000000) * 2 - 1
    smooth = .89 * smooth + .11 * air
    const t = i / context.sampleRate
    samples[i] = (smooth * 1.9 + air * .13) * (.76 + .18 * Math.sin(t * 81) + .06 * Math.sin(t * 33))
  }
  buffers.set(context, buffer)
  return buffer
}

export function scheduleWind(context: BaseAudioContext, output: AudioNode, flight: Flight, at: number) {
  const signal = windSignal(flight)
  if (!signal) return
  const { duration, direction, strength } = signal
  const end = at + duration
  const air = context.createBufferSource()
  const filter = context.createBiquadFilter()
  const envelope = context.createGain()
  const panner = typeof context.createStereoPanner === 'function' ? context.createStereoPanner() : undefined
  air.buffer = airflow(context)
  filter.type = 'bandpass'
  filter.Q.value = .69
  filter.frequency.setValueAtTime(530 + strength * 90, at)
  filter.frequency.exponentialRampToValueAtTime(1530 + strength * 170, at + duration * .43)
  filter.frequency.exponentialRampToValueAtTime(420 + strength * 55, end)
  envelope.gain.setValueAtTime(0, at)
  envelope.gain.linearRampToValueAtTime(.38 + strength * .09, at + duration * .27)
  envelope.gain.linearRampToValueAtTime(.19, at + duration * .64)
  envelope.gain.linearRampToValueAtTime(0, end)
  air.connect(filter).connect(envelope)
  if (panner) {
    panner.pan.value = direction * (.30 + strength * .13)
    envelope.connect(panner).connect(output)
  } else envelope.connect(output)
  air.start(at)
  air.stop(end)
  air.onended = () => { air.disconnect(); filter.disconnect(); envelope.disconnect(); panner?.disconnect() }
  return () => {
    const now = context.currentTime
    if (now >= end) return
    envelope.gain.cancelScheduledValues(now)
    envelope.gain.setTargetAtTime(0, now, .006)
    air.stop(Math.min(end, now + .025))
  }
}
