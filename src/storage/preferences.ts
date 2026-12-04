import { DEFAULT_EFFECTS_VOLUME, DEFAULT_MUSIC_VOLUME, type Settings } from '../audio/sound'
import { object, PREFERENCES_KEY, read } from './records'

type Driver = Pick<Storage, 'getItem' | 'setItem'>
export type Preferences = Settings & { music: boolean; reducedMotion?: boolean; language?: string; firstPlay: boolean; windTutorial: boolean }

export class PreferenceStore {
  readonly values: Preferences = { sound: true, vibration: true, music: true, musicVolume: DEFAULT_MUSIC_VOLUME,
    effectsVolume: DEFAULT_EFFECTS_VOLUME, firstPlay: true, windTutorial: true }

  constructor(private readonly driver?: Driver) {
    const current = read(driver, PREFERENCES_KEY)
    const v4 = read(driver, 'drop.profile.v4.standard')
    const profile = v4 ?? read(driver, 'drop.profile.v2') ?? read(driver, 'drop.profile')
    const journey = read(driver, 'drop.journey.v4.standard') ?? read(driver, 'drop.journey.v3')
    const audio = current ?? (object(profile?.settings) ? profile.settings : undefined)
    for (const key of ['sound', 'vibration'] as const) {
      const value = audio?.[key]
      if (typeof value === 'boolean') this.values[key] = value
    }
    if (audio?.sound === undefined && typeof audio?.muted === 'boolean') this.values.sound = !audio.muted
    for (const key of ['musicVolume', 'effectsVolume'] as const) {
      const value = audio?.[key]
      if (typeof value === 'number' && Number.isFinite(value)) this.values[key] = Math.min(100, Math.max(0, Math.round(value)))
    }
    const music = current?.music ?? journey?.music
    if (typeof music === 'boolean') this.values.music = music
    const motion = current?.reducedMotion ?? journey?.reducedMotion
    if (typeof motion === 'boolean') this.values.reducedMotion = motion
    const firstPlay = current?.firstPlay ?? current?.tutorial ?? profile?.tutorial
    if (typeof firstPlay === 'boolean') this.values.firstPlay = firstPlay
    else if (typeof profile?.plays === 'number') this.values.firstPlay = profile.plays === 0
    if (typeof current?.windTutorial === 'boolean') this.values.windTutorial = current.windTutorial
    const language = audio?.language ?? profile?.language ?? journey?.language
    if (typeof language === 'string') this.values.language = language
    if (!current && profile) this.save()
  }

  save() {
    try { this.driver?.setItem(PREFERENCES_KEY, JSON.stringify(this.values)) }
    catch { /* Preferences still apply to this session. */ }
  }
}
