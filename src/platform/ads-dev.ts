import { initialAdState, type Ads } from './ads'

// Used by browser automation with Android build mode and excluded from production.
export function testAds(): Ads | undefined {
  if (!new URLSearchParams(location.search).has('testAds')) return
  return {
    current: { ...initialAdState, privacyRequired: true },
    watch: () => {},
    screen: screen => window.dispatchEvent(new CustomEvent('drop:test-ad-screen', { detail: screen })),
    privacy: () => window.dispatchEvent(new Event('drop:test-ad-privacy')),
  }
}
