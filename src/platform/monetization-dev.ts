import { initialMonetization, type Monetization, type MonetizationState } from './monetization'

// Used by browser automation with the Android build mode and excluded from production builds.
export function testMonetization(): Monetization | undefined {
  const mode = new URLSearchParams(location.search).get('mockBilling')
  if (!['success', 'pending', 'cancelled', 'failed', 'refund', 'offline'].includes(mode ?? '')) return
  const key = 'drop.billing.dev'
  const messages = { pending: 'Payment pending.', cancelled: 'Purchase cancelled.', failed: 'Purchase failed.' }
  let listener: (state: MonetizationState) => void = () => {}
  const model: Monetization = {
    current: { ...initialMonetization, mock: true, price: mode === 'offline' ? null : 'Test purchase',
      adFree: localStorage.getItem(key) === 'owned', privacyRequired: true },
    watch: changed => { listener = changed },
    screen: screen => window.dispatchEvent(new CustomEvent('drop:test-ad-screen', { detail: screen })),
    buy: () => {
      if (mode === 'success') update(true, 'Ads removed.')
      else if (mode === 'pending' || mode === 'cancelled' || mode === 'failed') {
        update(model.current.adFree, messages[mode], mode === 'pending')
      }
    },
    restore: () => {
      if (mode === 'offline') update(model.current.adFree, 'Play Store unavailable.')
      else if (mode === 'refund') update(false, 'No purchases to restore.')
      else if (mode === 'pending') update(false, 'Payment pending.', true)
      else update(true, 'Purchase restored.')
    },
    privacy: () => update(model.current.adFree, 'Privacy options closed.'),
  }
  function update(adFree: boolean, message: string, pending = false) {
    localStorage.setItem(key, adFree ? 'owned' : 'free')
    model.current = { ...model.current, adFree, message, pending }
    listener(model.current)
  }
  return model
}
