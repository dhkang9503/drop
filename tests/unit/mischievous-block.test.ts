import { expect, it, vi } from 'vitest'
import { CAMEO_POLICIES, createCameoRoll } from '../../src/ui/mischievous-block'

it('shows every web failure, including personal bests', () => {
  const show = createCameoRoll(CAMEO_POLICIES.web, () => .99999)
  expect(show(false, false)).toBe(false)
  expect(show(true, true)).toBe(true)
  expect(show(true, false)).toBe(true)
})

it('uses an independent five percent roll and ten-round cooldown for the app policy', () => {
  const roll = vi.fn(() => .05).mockReturnValueOnce(.04999)
  const show = createCameoRoll(CAMEO_POLICIES.app, roll)
  expect(show(true, true)).toBe(false)
  expect(roll).not.toHaveBeenCalled()
  expect(show(true, false)).toBe(true)
  expect(show(false, false)).toBe(false)
  for (let round = 0; round < 9; round++) expect(show(true, false)).toBe(false)
  expect(roll).toHaveBeenCalledTimes(1)
  expect(show(true, false)).toBe(false)
  expect(roll).toHaveBeenCalledTimes(2)
})
