import { App } from '@capacitor/app'
import { Clipboard } from '@capacitor/clipboard'
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'
import { Preferences } from '@capacitor/preferences'
import { Share } from '@capacitor/share'
import { SHARE_URL } from '../share-link'
import { blockUnit } from '../ui/messages'
import { NativeStorage } from './native-storage'
import type { Platform } from './platform'
import { initialMonetization, type AdScreen, type Monetization, type MonetizationState } from './monetization'

type Insets = { top: number; bottom: number }
const device = registerPlugin<{
  getInsets: () => Promise<Insets>
  requestAudio: () => Promise<void>
  releaseAudio: () => Promise<void>
  savePng: (file: { path: string; name: string }) => Promise<{ saved: boolean }>
  addListener: {
    (name: 'safeAreaChanged', listener: (insets: Insets) => void): Promise<PluginListenerHandle>
    (name: 'audioInterrupted', listener: () => void): Promise<PluginListenerHandle>
    (name: 'screenOff', listener: () => void): Promise<PluginListenerHandle>
  }
}>('DropDevice')
const shop = registerPlugin<{
  getState: () => Promise<MonetizationState>
  setScreen: (screen: AdScreen) => Promise<void>
  buy: () => Promise<void>
  restore: () => Promise<void>
  privacy: () => Promise<void>
  addListener: {
    (name: 'stateChanged', listener: (state: MonetizationState) => void): Promise<PluginListenerHandle>
    (name: 'adOpened', listener: () => void): Promise<PluginListenerHandle>
  }
}>('DropMonetization')

const CACHE = 'drop-share'
const EXPIRY_MS = 24 * 60 * 60 * 1000
const handle = (task: Promise<unknown>) => { void task.catch(() => undefined) }
const removeShareFolder = (path: string) =>
  Filesystem.rmdir({ path, directory: Directory.Cache, recursive: true }).catch(() => undefined)

async function pruneShareCache() {
  try {
    const { files } = await Filesystem.readdir({ path: CACHE, directory: Directory.Cache })
    const cutoff = Date.now() - EXPIRY_MS
    for (const { name, type } of files) {
      const created = Number(name.split('-')[0])
      if (type === 'directory' && /^\d+-[a-f0-9-]+$/.test(name) && created < cutoff) {
        await removeShareFolder(`${CACHE}/${name}`)
      }
    }
  } catch { /* The cache directory may not exist yet. */ }
}

async function cachePng(file: File) {
  handle(pruneShareCache())
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  const folder = `${CACHE}/${Date.now()}-${crypto.randomUUID()}`
  const path = `${folder}/${file.name}`
  try {
    const { uri } = await Filesystem.writeFile({ path, data, directory: Directory.Cache, recursive: true })
    return { folder, path, uri }
  } catch (error) {
    await removeShareFolder(folder)
    throw error
  }
}

function applyInsets(insets: Insets) {
  const style = document.documentElement.style
  style.setProperty('--native-safe-top', `${insets.top}px`)
  style.setProperty('--native-safe-bottom', `${insets.bottom}px`)
}

export async function androidPlatform(): Promise<Platform> {
  document.documentElement.dataset.platform = 'android'
  const key = 'drop.snapshot.v1'
  const [saved, insets, monetizationState] = await Promise.all([
    Preferences.get({ key }).catch(() => undefined),
    device.getInsets().catch(() => undefined),
    shop.getState().catch(() => initialMonetization),
  ])
  let storage: NativeStorage | undefined
  if (saved) {
    try { storage = new NativeStorage(saved.value, value => Preferences.set({ key, value })) }
    catch { /* Leave the persisted snapshot intact if it cannot be read. */ }
  }
  if (insets) applyInsets(insets)
  handle(pruneShareCache())

  const monetization: Monetization = {
    current: monetizationState,
    watch: (changed, opened) => {
      handle(shop.addListener('stateChanged', state => { monetization.current = state; changed(state) }))
      handle(shop.addListener('adOpened', opened))
    },
    screen: screen => handle(shop.setScreen(screen)),
    buy: () => handle(shop.buy()),
    restore: () => handle(shop.restore()),
    privacy: () => handle(shop.privacy()),
  }
  let activeMonetization = monetization
  if (import.meta.env.DEV) {
    const { testMonetization } = await import('./monetization-dev')
    activeMonetization = testMonetization() ?? monetization
  }

  return {
    storage,
    monetization: activeMonetization,
    native: {
      requestAudio: () => handle(device.requestAudio()),
      releaseAudio: () => handle(device.releaseAudio()),
      watch: events => {
        const pause = () => {
          events.pause()
          if (storage) handle(storage.flush())
        }
        // A quick Home-and-return or interruption can pause the Activity without stopping it.
        handle(App.addListener('pause', pause))
        handle(App.addListener('appStateChange', ({ isActive }) => { if (!isActive) pause() }))
        handle(device.addListener('screenOff', pause))
        handle(App.addListener('backButton', () => { if (!events.back()) handle(App.minimizeApp()) }))
        handle(device.addListener('audioInterrupted', pause))
        handle(device.addListener('safeAreaChanged', next => { applyInsets(next); events.resize() }))
      },
      haptic: grade => {
        if (grade === 'PERFECT') handle(Haptics.notification({ type: NotificationType.Success }))
        else if (grade === 'FAIL') handle(Haptics.vibrate({ duration: 25 }))
        else handle(Haptics.impact({ style: grade === 'GREAT' ? ImpactStyle.Medium : ImpactStyle.Light }))
      },
    },
    share: async (file, score, scenery) => {
      let folder: string | undefined
      try {
        const cached = await cachePng(file)
        folder = cached.folder
        await Share.share({
          title: 'DROP', dialogTitle: 'Share your DROP tower',
          text: `${score} ${blockUnit(score).toLowerCase()} · ${scenery}\n${SHARE_URL}`, files: [cached.uri],
        })
        return 'shared'
      } catch (error) {
        if (folder) await removeShareFolder(folder)
        // Capacitor Android reports a dismissed chooser as a rejected call.
        if (error instanceof Error && /cancel|abort/.test(error.message.toLowerCase())) return 'cancelled'
        return 'fallback'
      }
    },
    saveImage: async file => {
      const { folder, path } = await cachePng(file)
      try { return (await device.savePng({ path, name: file.name })).saved }
      finally { await removeShareFolder(folder) }
    },
    copyLink: () => Clipboard.write({ string: SHARE_URL }),
  }
}
