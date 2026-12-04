import type { Game } from '../engine/game'

export type MonetizationState = {
  adFree: boolean
  price: string | null
  busy: boolean
  pending: boolean
  message: string
  privacyRequired: boolean
  mock: boolean
  bannerLoaded?: boolean
}

export const initialMonetization: MonetizationState = {
  adFree: false, price: null, busy: false, pending: false, message: '', privacyRequired: false, mock: false,
}

export type AdScreen = { showBanner: boolean; canPresentConsent: boolean; canPurchase: boolean }

export type Monetization = {
  current: MonetizationState
  watch: (changed: (state: MonetizationState) => void, adOpened: () => void) => void
  screen: (screen: AdScreen) => void
  buy: () => void
  restore: () => void
  privacy: () => void
}

export function adScreen(phase: Game['phase'], reserved: boolean, adFree: boolean, dialog: boolean, settings: boolean): AdScreen {
  return {
    showBanner: phase !== 'HOME' && reserved && !adFree && !dialog,
    canPresentConsent: phase === 'HOME' && !dialog && !adFree,
    canPurchase: phase === 'HOME' && settings,
  }
}
