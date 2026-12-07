import type { Grade } from '../engine/rules'
import type { RecordDriver } from '../storage/records'
import { copyShareLink, downloadResult, shareResult } from '../ui/share'
import type { Ads } from './ads'

export type Platform = {
  storage?: RecordDriver
  locks?: Pick<LockManager, 'request'>
  ads?: Ads
  native?: {
    requestAudio: () => void
    releaseAudio: () => void
    watch: (events: { pause: () => void; back: () => boolean; resize: () => void }) => void
    haptic: (grade: Grade) => void
  }
  share: (file: File, score: number, scenery: string) => Promise<'shared' | 'cancelled' | 'fallback'>
  saveImage: (file: File) => boolean | Promise<boolean>
  copyLink: () => Promise<void>
}

export function browserPlatform(): Platform {
  let storage: Storage | undefined
  try { storage = window.localStorage } catch { /* Play can continue without storage. */ }
  return {
    storage,
    locks: navigator.locks,
    share: shareResult,
    saveImage: file => { downloadResult(file); return true },
    copyLink: copyShareLink,
  }
}
