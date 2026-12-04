import { recordMix, type SoundCue } from '../../src/audio/recording'
import { Playback, type Replay } from '../../src/replay/replay'
import { Scene, responsiveScene } from '../../src/render/scene'
import { View } from '../../src/ui/view'
import '../../src/ui/style.css'
import './promo.css'

export type Capture = {
  start: (replay: Replay, title: string) => void;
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
const settings = { sound: false, vibration: false, music: false, firstPlay: false, windTutorial: false }

const capture: Capture = {
  start(replay, title) {
    playback = new Playback(replay)
    badge.querySelector('strong')!.textContent = title
  },
  frame(ms, outro) {
    playback.advance(ms)
    const game = playback.game
    scene.draw(game)
    view.update(game, game.session.best ?? 0, settings, false)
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
