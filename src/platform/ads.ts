import type { Game } from '../engine/game'

export type AdState = { privacyRequired: boolean; bannerLoaded: boolean }
export const initialAdState: AdState = { privacyRequired: false, bannerLoaded: false }

export type AdScreen = { showBanner: boolean; canPresentConsent: boolean }
export type Ads = {
  current: AdState
  watch: (changed: (state: AdState) => void, adOpened: () => void) => void
  screen: (screen: AdScreen) => void
  privacy: () => void
}

export function adScreen(phase: Game['phase'], dialog: boolean): AdScreen {
  return {
    showBanner: phase !== 'HOME' && !dialog,
    canPresentConsent: phase === 'HOME' && !dialog,
  }
}
