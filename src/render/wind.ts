import type { Flight } from '../engine/rules'

export function windSignal(flight?: Flight) {
  const wind = flight?.wind ?? 0
  if (!wind) return
  const magnitude = Math.abs(wind)
  const strength = magnitude < 12 ? 1 : magnitude < 20 ? 2 : 3
  return { direction: wind < 0 ? -1 : 1, strength, speed: 21 + magnitude * 2 }
}
