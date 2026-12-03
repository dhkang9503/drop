import type { Flight, Grade, Weight } from '../engine/rules'
import { SoundMix } from './sound'

export type SoundCue = { time: number; grade: Grade; streak: number; zoneUp?: boolean; newRecord?: boolean; weight?: Weight; stars?: number } |
  { time: number; warning: 1 | 2 } | { time: number; zone: number } | { time: number; wind: Flight }

export async function recordMix(cues: readonly SoundCue[], seconds: number) {
  const rate = 48000
  const frames = Math.ceil(rate * seconds)
  const audio = new OfflineAudioContext(2, frames, rate)
  const mix = new SoundMix(audio)
  let cursor = 0
  for (const cue of [...cues].sort((a, b) => a.time - b.time)) {
    const at = Math.max(0, cue.time)
    if (at > seconds) break
    mix.score.fill(cursor, at)
    cursor = at
    if ('warning' in cue) mix.warn(cue.warning, at)
    else if ('zone' in cue) mix.score.change(cue.zone, at)
    else if ('wind' in cue) mix.wind(cue.wind, at)
    else mix.land(cue.grade, cue.streak, at, cue)
  }
  mix.score.fill(cursor, seconds)
  const recording = await audio.startRendering()
  const left = recording.getChannelData(0)
  const right = recording.getChannelData(1)
  const bytes = new Uint8Array(44 + frames * 4)
  const header = new DataView(bytes.buffer)
  const ascii = (at: number, value: string) => Array.from(value).forEach((letter, index) => { bytes[at + index] = letter.charCodeAt(0) })
  ascii(0, 'RIFF'); header.setUint32(4, bytes.length - 8, true); ascii(8, 'WAVE')
  ascii(12, 'fmt '); header.setUint32(16, 16, true); header.setUint16(20, 1, true); header.setUint16(22, 2, true)
  header.setUint32(24, rate, true); header.setUint32(28, rate * 4, true); header.setUint16(32, 4, true); header.setUint16(34, 16, true)
  ascii(36, 'data'); header.setUint32(40, frames * 4, true)
  for (let i = 0; i < frames; i++) {
    const tail = Math.min(1, (frames - i) / (rate * .55))
    header.setInt16(44 + i * 4, Math.max(-1, Math.min(1, left[i] * tail)) * 32767, true)
    header.setInt16(46 + i * 4, Math.max(-1, Math.min(1, right[i] * tail)) * 32767, true)
  }
  return new Blob([bytes], { type: 'audio/wav' })
}
