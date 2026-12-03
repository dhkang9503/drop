import { recordMix, type SoundCue } from '../../src/audio/recording'
import { Library } from '../../src/ui/library'
import { JourneyStore } from '../../src/storage/journey'
import { Playback, type Replay } from '../../src/replay/replay'
import { smooth } from '../../src/render/palette'
import { Scene, responsiveScene } from '../../src/render/scene'
import { View } from '../../src/ui/view'
import '../../src/ui/style.css'
import './promo.css'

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
    const recording = await recordMix(cues, seconds)
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.onerror = reject
      reader.readAsDataURL(recording)
    })
  },
}
Object.assign(window, { capture })
