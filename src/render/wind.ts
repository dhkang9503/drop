import type { Flight } from '../engine/rules'

export function windSignal(flight?: Flight) {
  const wind = flight?.wind ?? 0
  if (!wind) return
  const magnitude = Math.abs(wind)
  const strength = magnitude < 12 ? 1 : magnitude < 20 ? 2 : 3
  return {
    direction: wind < 0 ? -1 : 1, strength,
    speed: 24 + magnitude * 2.8,
    length: 8 + strength * 5,
    count: 5 + strength * 5,
    duration: strength === 1 ? .2 : strength === 2 ? .3 : .45,
  }
}

export function windPalette(world: number) {
  // Wind occupies the sky near the active block, including the bright cloud and sunset fields.
  return world < 3
    ? { face: '#fff1e5', edge: '#343050', haze: '#ffd8b7', alpha: .83 }
    : { face: '#f5eeff', edge: '#141a36', haze: world === 3 ? '#bbf5e4' : '#d3bcff', alpha: .96 }
}
