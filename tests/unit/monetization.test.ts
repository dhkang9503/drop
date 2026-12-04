import { expect, it } from 'vitest'
import { adScreen } from '../../src/platform/monetization'

it('uses one ad state across the active tower, pause, result and immediate retry', () => {
  const play = adScreen('AIMING', true, false, false, false)
  for (const phase of ['PAUSED', 'FALLING', 'RESULT', 'AIMING'] as const) {
    expect(adScreen(phase, true, false, false, false)).toEqual(play)
  }
  expect(play).toEqual({ showBanner: true, canPresentConsent: false, canPurchase: false })
})

it('admits the consent form on home and store actions only in settings', () => {
  expect(adScreen('HOME', false, false, false, false)).toEqual({
    showBanner: false, canPresentConsent: true, canPurchase: false,
  })
  expect(adScreen('HOME', false, false, true, true)).toEqual({
    showBanner: false, canPresentConsent: false, canPurchase: true,
  })
  expect(adScreen('RESULT', true, false, true, false).showBanner).toBe(false)
  expect(adScreen('AIMING', true, true, false, false).showBanner).toBe(false)
  expect(adScreen('HOME', false, true, false, false).canPresentConsent).toBe(false)
})
