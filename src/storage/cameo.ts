import type { RecordDriver } from './records'

export const CAMEO_KEY = 'drop.cameo.v1'
export const CAMEO_POLICY = { chance: .05, cooldownGames: 10 } as const

export function createCameoRoll(storage?: Pick<RecordDriver, 'getItem' | 'setItem'>,
  chance: number = CAMEO_POLICY.chance, random = () => Math.random()) {
  let remaining = 0
  return (newBest: boolean) => {
    try {
      if (storage) {
        const saved = Number(storage.getItem(CAMEO_KEY))
        remaining = Number.isSafeInteger(saved) && saved >= 0 && saved <= CAMEO_POLICY.cooldownGames ? saved : 0
      }
    } catch { storage = undefined }

    // Count completed failures, including new records, toward cooldown.
    const show = remaining === 0 && !newBest && random() < chance
    if (show || remaining > 0) {
      remaining = show ? CAMEO_POLICY.cooldownGames : remaining - 1
      try { storage?.setItem(CAMEO_KEY, String(remaining)) }
      catch { storage = undefined }
    }
    return show
  }
}
