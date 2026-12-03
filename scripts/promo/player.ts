import { scheduleLanding, scheduleWarning } from '../../src/audio/sound'
import { Library } from '../../src/ui/library'
import { JourneyStore } from '../../src/storage/journey'
import type { Grade, Weight } from '../../src/engine/rules'
import { Playback, type Replay } from '../../src/replay/replay'
import { smooth } from '../../src/render/palette'
import { Scene, responsiveScene } from '../../src/render/scene'
import { View } from '../../src/ui/view'
import '../../src/ui/style.css'
import './promo.css'

type SoundCue = { time: number; grade: Grade; streak: number; zoneUp?: boolean; newRecord?: boolean; weight?: Weight; stars?: number } | { time: number; warning: 1 | 2 }
export type Capture = {
  start: (replay: Replay, title: string) => void;
  gallery: () => void;
  frame: (ms: number, outro: number) => void;
  audio: (cues: SoundCue[], seconds: number) => Promise<string>;
}

const view = new View(document.querySelector('#app')!, () => undefined)
const scene = new Scene(view.canvas)
responsiveScene(scene, view.stage)
const badge = document.createElement('div')
badge.className = 'promo-badge'
badge.innerHTML = '<span>Autoplay replay</span><strong></strong>'
view.stage.append(badge)
const end = document.createElement('div')
end.className = 'promo-outro'
end.hidden = true
end.innerHTML = '<div class="promo-mark"><i></i><i></i><i></i></div><b>DROP</b><span>Web prototype</span>'
view.stage.append(end)
let playback: Playback
const archive = new JourneyStore()
const library = new Library(view.stage, archive, () => undefined)
const settings = { sound: false, vibration: false }

const capture: Capture = {
  start(replay, title) {
    playback = new Playback(replay)
    badge.querySelector('strong')!.textContent = title
  },
  gallery() {
    archive.saveTower(playback.game)
    library.open('gallery')
    view.stage.querySelector<HTMLButtonElement>('[data-library="tower-0"]')?.click()
  },
  frame(ms, outro) {
    playback.advance(ms)
    const game = playback.game
    scene.draw(game)
    // Compose reveals on the replay clock so frame capture doesn't reset a CSS animation.
    const revealed = smooth(game.phaseTime / 270)
    view.stage.style.setProperty('--promo-reveal', String(revealed))
    view.stage.style.setProperty('--promo-reveal-shift', `${(1 - revealed) * 9}px`)
    view.update(game, Math.max(game.score, game.session.best ?? 0), game.score, false, settings, false)
    end.hidden = outro <= 0
    end.style.opacity = String(Math.min(1, outro * 6))
    badge.hidden = outro > 0
  },
  async audio(cues, seconds) {
    const sampleRate = 48000
    const frames = Math.ceil(sampleRate * seconds)
    const audio = new OfflineAudioContext(1, frames, sampleRate)
    for (const cue of cues) {
      if ('warning' in cue) scheduleWarning(audio, cue.warning, cue.time)
      else scheduleLanding(audio, cue.grade, cue.streak, cue.time, cue)
    }
    const mix = (await audio.startRendering()).getChannelData(0)
    const bytes = new Uint8Array(44 + frames * 2)
    const header = new DataView(bytes.buffer)
    const ascii = (at: number, value: string) => Array.from(value).forEach((v, i) => { bytes[at + i] = v.charCodeAt(0) })
    ascii(0, 'RIFF'); header.setUint32(4, bytes.length - 8, true); ascii(8, 'WAVE')
    ascii(12, 'fmt '); header.setUint32(16, 16, true); header.setUint16(20, 1, true); header.setUint16(22, 1, true)
    header.setUint32(24, sampleRate, true); header.setUint32(28, sampleRate * 2, true)
    header.setUint16(32, 2, true); header.setUint16(34, 16, true)
    ascii(36, 'data'); header.setUint32(40, frames * 2, true)
    for (let i = 0; i < frames; i++) header.setInt16(44 + i * 2, Math.tanh(mix[i] * 1.15) * 32767, true)
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.onerror = reject
      reader.readAsDataURL(new Blob([bytes], { type: 'audio/wav' }))
    })
  },
}
Object.assign(window, { capture })
