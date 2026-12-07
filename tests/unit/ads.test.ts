import { expect, it } from 'vitest'
import { adScreen } from '../../src/platform/ads'

it('uses one ad state across the active tower, pause, result and immediate retry', () => {
  for (const phase of ['AIMING', 'PAUSED', 'FALLING', 'RESULT', 'AIMING'] as const) {
    expect(adScreen(phase, false)).toEqual({ showBanner: true, canPresentConsent: false })
  }
})

it('allows required consent on unobstructed home and hides the banner behind dialogs', () => {
  expect(adScreen('HOME', false)).toEqual({ showBanner: false, canPresentConsent: true })
  for (const phase of ['HOME', 'AIMING', 'RESULT'] as const) {
    expect(adScreen(phase, true)).toEqual({ showBanner: false, canPresentConsent: false })
  }
})
